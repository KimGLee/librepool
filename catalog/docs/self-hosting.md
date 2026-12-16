# Run the catalog server on a Linux server you already have

The catalog server is one Node process. It listens on `127.0.0.1:8080`, and
Nginx adds HTTPS, a rate limit and a request-size cap in front of it. This
page is written for AlmaLinux 9 with Centmin Mod's Nginx; step 5 and the
renewal check in step 6 are Centmin-specific. For hosted options see
[hosting-options.md](hosting-options.md).

Status: steps 1 to 7 were run on a real AlmaLinux 9.9 server with Centmin Mod
on 2026-12-16. Step 8 was not, and the backup commands it points to have not
been run yet. Of the checks under "Verification" in
[key-rotation.md](key-rotation.md), 1, 3 and 4 passed; 2 (needs a license
key) was not run.

## Before you start

- Root access, `systemd`, `git` and Nginx.
- Node.js `>=22.18 <25` that the service account can run. A Node under `/root`
  or `/home` (nvm) cannot be used. `/usr/bin/node --version` shows what the
  system has. If that is in range, use `/usr/bin/node` wherever this page says
  `/opt/node24/bin/node` and leave out the `PATH` lines in steps 2 and 7. If it
  is too old and something else on the server uses it, do not upgrade it;
  install a private copy as below.
- Nothing already listening on port 8080: `ss -ltn | grep -w 8080` prints
  nothing. If it does, add `Environment=CATALOG_PORT=<port>` to the unit and
  use the same port in `proxy_pass`.

### A private Node 24

```sh
(
  set -eu
  cd "$(mktemp -d)"
  base=https://nodejs.org/dist/latest-v24.x
  curl -fsSLO "$base/SHASUMS256.txt.asc"
  curl -fsSLo node-keys.kbx https://github.com/nodejs/release-keys/raw/HEAD/gpg/pubring.kbx
  gpgv --keyring "$PWD/node-keys.kbx" --output SHASUMS256.txt SHASUMS256.txt.asc
  file=$(awk '$2 ~ /^node-v24\.[0-9.]+-linux-x64\.tar\.xz$/ {print $2}' SHASUMS256.txt)
  curl -fsSLO "$base/$file"
  grep -F "  $file" SHASUMS256.txt | sha256sum -c -
  tar -xJf "$file" -C /opt --no-same-owner
  ln -sfn "/opt/${file%.tar.xz}" /opt/node24
)
```

`gpgv` must say `Good signature`; its warning about "not a detached signature"
is expected here. `dnf` does not update this copy. To take a Node security
release, run the block again and restart the service.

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
cd /opt/librepool/catalog && PATH=/opt/node24/bin:$PATH npm ci --omit=dev --ignore-scripts
```

## 3. Signing key

Generate it on this server, as the service account
([key-rotation.md](key-rotation.md) explains why):

```sh
runuser -u librepool-catalog -- /opt/node24/bin/node /opt/librepool/catalog/scripts/generate-keypair.ts --out /var/lib/librepool-catalog/keys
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
ExecStart=/opt/node24/bin/node src/index.ts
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

The journal shows the signing public key and `listening on http://127.0.0.1:8080`.
Some Node versions also print an `ExperimentalWarning` about SQLite, which is
expected. Stripe and email are not configured, so checkout and billing answer
"not configured" and the free feed works. The service listens on loopback only;
Nginx is the only way in.

## 5. Nginx and HTTPS (Centmin Mod)

1. In DNS, add an `A` record `api` that points to the server, set to
   **DNS only** (grey cloud). Let's Encrypt and Centmin's automatic renewals
   reach the server on port 80, and Centmin's documentation says a proxied
   (orange cloud) record needs its Cloudflare DNS-API validation instead.
   No `www.api` record is needed: the certificate covers `api` only.
2. Create the site the way you created your others, but do not install
   WordPress: `nv -d api.librepool.com -s lelived`. Centmin needs
   `LETSENCRYPT_DETECT='y'` in `/etc/centminmod/custom_config.inc` first.
   Without `-u` it creates no FTP account. It restarts Nginx, which briefly
   interrupts every site on the server, so back up `/usr/local/nginx/conf`
   first and run it at a quiet time.
3. Edit `/usr/local/nginx/conf/conf.d/api.librepool.com.ssl.conf`. It holds two
   `server` blocks: port 80, which redirects to HTTPS, and port 443. Keep the
   `listen`, `server_name`, `return`, `ssl_*`, header, `root` and log lines.
   Remove the generated `location` block and these `include` lines, in both
   blocks: `staticfiles.conf`, `503include-main.conf`, `php.conf`,
   `pre-staticfiles-local-api.librepool.com.conf`,
   `pre-staticfiles-global.conf` and `drop.conf`. Add:

   ```nginx
   # top of the file, outside server { }
   limit_req_zone $binary_remote_addr zone=librepool_catalog:10m rate=10r/s;

   # inside the port 443 server { }
   client_max_body_size 1m;
   limit_req_status 429;
   # Certificate renewal. Port 80 redirects here, so this path must not be proxied.
   location ^~ /.well-known/acme-challenge/ {
       root /home/nginx/domains/api.librepool.com/public;
   }
   location / {
       limit_req zone=librepool_catalog burst=40 nodelay;
       proxy_pass http://127.0.0.1:8080;
   }
   ```

   Do not leave out the `.well-known` location. Without it, renewal requests can
   end up at the catalog server and fail, and the daily renewal job discards its
   output, so the first sign may be an expired certificate.

4. `nginx -t && systemctl reload nginx`. Warnings that `listen ... http2` is
   deprecated are harmless. If `nginx -t` rejects `limit_req_zone` where you put
   it, move that one line into the `http { }` block of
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
`cache-control: private, no-store` and `vary: Authorization` (Nginx adds its own
`vary: Accept-Encoding` line too).

Then check that the certificate can renew, with a trial run against Let's
Encrypt's staging server. It leaves the real certificate alone and must report
`Cert success`:

```sh
t=$(mktemp -d) && mkdir "$t/config" "$t/certs"
/root/.acme.sh/acme.sh --issue --staging -d api.librepool.com \
  -w /home/nginx/domains/api.librepool.com/public \
  --config-home "$t/config" --cert-home "$t/certs"
```

Then do the live round-trip under "Verification" in
[key-rotation.md](key-rotation.md). To use your own server with a router, set
`CATALOG_BASE_URL` and `CATALOG_PUBKEY` on that router. Changing the key built
into the project's releases needs the owner's go-ahead (rule 3 there).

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
# Use the service's Node, not whatever cron would find.
PATH=/opt/node24/bin:$PATH
export PATH
repo=/opt/librepool
state="$repo/.git/deployed"
git -C "$repo" fetch --quiet --depth 1 origin main
git -C "$repo" reset --quiet --hard FETCH_HEAD
head=$(git -C "$repo" rev-parse HEAD)
last=$(cat "$state" 2>/dev/null || true)
if [ -z "$last" ] || ! git -C "$repo" diff --quiet "$last" "$head" -- catalog ':!catalog/data/seed-catalog.json' 2>/dev/null; then
  # A failed npm ci can leave node_modules broken even if main later reverts the commit.
  # Forget the last deploy until this one succeeds, so the next run starts again.
  rm -f "$state"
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
- Make the one encrypted off-server copy that rule 2 in
  [key-rotation.md](key-rotation.md) allows. Do it yourself, in your own
  terminal: gpg asks for a passphrase, and that passphrase must never be given
  to an agent or typed into a chat. The commands, the passphrase rules and the
  restore are under "Backing up the key" there. This server's key file is
  `/var/lib/librepool-catalog/keys/signing-private.pem`.
- The license database (`licenses.db`) matters once Stripe is configured; see
  [license-store.md](license-store.md) for backing it up.
