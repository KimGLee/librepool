# Run the catalog server on a Linux server you already have

The catalog server is one Node process. It listens on `127.0.0.1:8080`, and
Nginx adds HTTPS, a rate limit and a request-size cap in front of it. This
page is written for AlmaLinux 9 with Centmin Mod's Nginx; only step 5 is
Centmin-specific. For hosted options see [hosting-options.md](hosting-options.md).

Status: the clone, install, key generation, start-up and checks were run on a
fresh clone with a throwaway key, and so was the update script in step 7. The
systemd unit, the Nginx block and the Centmin commands follow those tools'
documentation and have not been run on a real server yet. Fix this page after
the first deployment.

## Before you start

- Root access, `systemd`, `git` and Nginx.
- Node.js `>=22.18 <25`, installed for all users. `command -v node` must print
  a path like `/usr/bin/node`. A Node under `/root` or `/home` (nvm) cannot be
  used by the service account. If the path differs, change `ExecStart` below.
- Nothing already listening on port 8080: `ss -ltn | grep -w 8080` prints
  nothing. If it does, add `Environment=CATALOG_PORT=<port>` to the unit and
  use the same port in `proxy_pass`.

## 1. Service account and data folder

```sh
useradd --system --home-dir /var/lib/librepool-catalog --shell /sbin/nologin librepool-catalog
install -d -o librepool-catalog -g librepool-catalog -m 0700 /var/lib/librepool-catalog /var/lib/librepool-catalog/keys
```

## 2. Code

Root owns the code, so the service cannot change the files it runs. Do not
edit files in `/opt/librepool`: the update script in step 7 resets them.

```sh
umask 022
git clone --depth 1 https://github.com/librepool/librepool.git /opt/librepool
cd /opt/librepool/catalog && npm ci --omit=dev --ignore-scripts
```

## 3. Signing key

Generate it on this server, as the service account
([key-rotation.md](key-rotation.md) explains why):

```sh
runuser -u librepool-catalog -- node /opt/librepool/catalog/scripts/generate-keypair.ts --out /var/lib/librepool-catalog/keys
```

It prints the public key and its fingerprint. The public key is the only part
that leaves the server, and `cat /var/lib/librepool-catalog/keys/signing-public.pem`
prints it again. The private key stays in
`/var/lib/librepool-catalog/keys/signing-private.pem`.

## 4. Service

Save this as `/etc/systemd/system/librepool-catalog.service`:

```ini
[Unit]
Description=LibrePool catalog server
After=network.target

[Service]
User=librepool-catalog
WorkingDirectory=/opt/librepool/catalog
ExecStart=/usr/bin/node src/index.ts
Environment=CATALOG_SIGNING_KEY_PATH=/var/lib/librepool-catalog/keys/signing-private.pem
Environment=CATALOG_LICENSE_DB_PATH=/var/lib/librepool-catalog/licenses.db
Restart=on-failure
RestartSec=5
UMask=0077
NoNewPrivileges=true
PrivateTmp=true
ProtectSystem=strict
ProtectHome=true
ReadWritePaths=/var/lib/librepool-catalog

[Install]
WantedBy=multi-user.target
```

```sh
systemctl daemon-reload && systemctl enable --now librepool-catalog
journalctl -u librepool-catalog -n 20 --no-pager
curl -fsS http://127.0.0.1:8080/healthz
```

The journal shows the signing public key and `listening on http://127.0.0.1:8080`,
plus an `ExperimentalWarning` about SQLite, which is expected. Stripe and email
are not configured, so checkout and billing answer "not configured" and the
free feed works. The service listens on loopback only; Nginx is the only way in.

## 5. Nginx and HTTPS (Centmin Mod)

1. In DNS, add an `A` record `api` that points to the server, set to
   **DNS only** (grey cloud). Let's Encrypt and Centmin's automatic renewals
   reach the server on port 80, and Centmin's documentation says a proxied
   (orange cloud) record needs its Cloudflare DNS-API validation instead.
2. Create the site the way you created your others, but do not install
   WordPress: `nv -d api.librepool.com -s lelived`. Centmin needs
   `LETSENCRYPT_DETECT='y'` in `/etc/centminmod/custom_config.inc` first. The
   certificate covers `api.librepool.com` only, so no `www.` record is needed.
   `nv` restarts Nginx, which interrupts every site on the server for a moment:
   run it at a quiet time, after backing up `/usr/local/nginx/conf`.
3. Edit `/usr/local/nginx/conf/conf.d/api.librepool.com.ssl.conf`. Keep the
   `listen`, `server_name`, `ssl_*` and log lines. Remove the generated
   `location` blocks and the `include` lines for PHP, static files and
   caching. Add:

   ```nginx
   # top of the file, outside server { }
   limit_req_zone $binary_remote_addr zone=librepool_catalog:10m rate=10r/s;

   # inside server { }
   client_max_body_size 1m;
   limit_req_status 429;
   location / {
       limit_req zone=librepool_catalog burst=40 nodelay;
       proxy_pass http://127.0.0.1:8080;
   }
   ```

4. `nginx -t && systemctl reload nginx`. If `nginx -t` rejects `limit_req_zone`
   where you put it, move that one line into the `http { }` block of
   `/usr/local/nginx/conf/nginx.conf`.

Keep the record DNS-only. If you proxy it through Cloudflare later, set up the
DNS-API validation first, and make Nginx restore the visitor's IP address, or
the limit above counts every visitor as one.

## 6. Check

```sh
curl -fsS https://api.librepool.com/healthz
curl -sD - -o /dev/null https://api.librepool.com/v1/latest
```

The second must show a `200`, an `x-catalog-signature` header,
`cache-control: private, no-store` and `vary: Authorization`. Then do the live
round-trip under "Verification" in [key-rotation.md](key-rotation.md) before
the router pins this key. Pinning needs the owner's go-ahead (rule 3 there).

## 7. Keep it current

The daily catalog updates land in `catalog/data/seed-catalog.json` on `main`.
The server re-reads that file when it changes, so pulling is enough for them.
Any other change under `catalog/` also needs `npm ci` and a restart, and this
script does both. It compares against the last deploy that fully succeeded, so
if `npm ci` or the restart fails, the next run tries again. The server signs
whatever `main` holds, so a signature means "merged to `main`", nothing more.
Save the script as `/usr/local/sbin/librepool-catalog-update` and run `chmod 755`
on it:

```sh
#!/bin/sh
# Fetch the latest catalog. Restart only when something besides the daily seed changed
# since the last deploy that fully succeeded (the first run always deploys).
set -eu
umask 022
repo=/opt/librepool
state="$repo/.git/deployed"
git -C "$repo" fetch --quiet --depth 1 origin main
git -C "$repo" reset --quiet --hard FETCH_HEAD
head=$(git -C "$repo" rev-parse HEAD)
last=$(cat "$state" 2>/dev/null || true)
if [ -z "$last" ] || ! git -C "$repo" diff --quiet "$last" "$head" -- catalog ':!catalog/data/seed-catalog.json' 2>/dev/null; then
  (cd "$repo/catalog" && npm ci --omit=dev --ignore-scripts --silent)
  systemctl restart librepool-catalog
fi
echo "$head" > "$state"
```

Save this as `/etc/cron.d/librepool-catalog` (four runs a day):

```
23 */6 * * * root /usr/local/sbin/librepool-catalog-update >> /var/log/librepool-catalog-update.log 2>&1
```

Run the script once by hand to see that it works. It prints nothing when it
succeeds; errors from the cron runs land in the log above.

## 8. Protect the key

Every released router pins the public half of this key, and the pin cannot be
revoked without an app update. A lost key, or a leaked one, strands every
installed copy until it is updated.

- This server also runs other sites. Only `librepool-catalog` (and root) can
  read the key folder, and nothing else runs as that account, so a hacked
  WordPress site cannot read it. If someone gets root on the server, treat the
  key as leaked and follow "Emergency rotation" in
  [key-rotation.md](key-rotation.md).
- Back up `/var/lib/librepool-catalog/keys` off the server, encrypted. That is a
  deliberate exception to rule 2 in [key-rotation.md](key-rotation.md) ("the
  private key leaves the host never"): it protects against losing the server,
  at the price of one more copy to guard. Skip it if you keep rule 2.
- The license database (`licenses.db`) matters once Stripe is configured; see
  [license-store.md](license-store.md) for backing it up.
