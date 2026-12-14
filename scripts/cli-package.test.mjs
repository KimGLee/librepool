// The CLI as a user gets it: packed, installed into an empty folder, and run.
// `npm test -w cli` runs from source, so only this notices a file missing from
// the tarball or a server import that the bundled server cannot resolve.
import assert from 'node:assert/strict';
import { execSync, spawn, spawnSync } from 'node:child_process';
import { once } from 'node:events';
import fs from 'node:fs';
import net from 'node:net';
import os from 'node:os';
import path from 'node:path';
import { test } from 'node:test';
import { fileURLToPath } from 'node:url';

const cliDir = fileURLToPath(new URL('../cli', import.meta.url));

async function freePort() {
  const server = net.createServer().listen(0, '127.0.0.1');
  await once(server, 'listening');
  const { port } = server.address();
  server.close();
  return port;
}

test('the packed CLI installs and serves the API and dashboard', { timeout: 600_000 }, async (t) => {
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'librepool-cli-'));
  t.after(() => fs.rmSync(dir, { recursive: true, force: true }));
  execSync(`npm pack --silent --pack-destination "${dir}"`, { cwd: cliDir, stdio: ['ignore', 'ignore', 'inherit'] });
  const tarball = fs.readdirSync(dir).find(name => name.endsWith('.tgz'));
  assert.ok(tarball, 'npm pack wrote no tarball');
  fs.writeFileSync(path.join(dir, 'package.json'), '{}');
  execSync(`npm install --no-audit --no-fund "./${tarball}"`, { cwd: dir, stdio: 'inherit' });
  const cli = path.join(dir, 'node_modules', 'librepool', 'dist', 'index.js');

  // The setup commands, which need none of the server.
  execSync('npx --no-install librepool --help', { cwd: dir, stdio: 'ignore' });
  execSync('npx --no-install librepool list', { cwd: dir, stdio: 'ignore' });

  const home = path.join(dir, 'home');
  // A folder that is already there, readable by others: `start` must close it.
  const data = path.join(home, '.librepool');
  fs.mkdirSync(data, { recursive: true });
  fs.chmodSync(data, 0o755);
  const port = await freePort();
  // A developer's shell: NODE_ENV=development alone stops the server on a new database.
  const env = (userHome) => ({
    PATH: process.env.PATH, SystemRoot: process.env.SystemRoot,
    HOME: userHome, USERPROFILE: userHome, PORT: String(port), NODE_ENV: 'development',
  });
  const server = spawn(process.execPath, [cli, 'start'], { env: env(home), stdio: ['ignore', 'pipe', 'pipe'] });
  t.after(() => server.kill('SIGKILL'));
  let output = '';
  server.stdout.on('data', chunk => { output += chunk; });
  server.stderr.on('data', chunk => { output += chunk; });
  const closed = once(server, 'close');

  const base = `http://127.0.0.1:${port}`;
  const deadline = Date.now() + 60_000;
  while (!await fetch(`${base}/api/ping`).then(res => res.ok, () => false)) {
    assert.equal(server.exitCode, null, `librepool start exited:\n${output}`);
    assert.ok(Date.now() < deadline, `no answer from ${base}:\n${output}`);
    await new Promise(resolve => setTimeout(resolve, 250));
  }

  const page = await (await fetch(`${base}/`)).text();
  assert.match(page, /<div id="root"/);
  const script = page.match(/src="(\/assets\/[^"]+\.js)"/)?.[1];
  assert.ok(script, 'the dashboard names no script');
  assert.equal((await fetch(`${base}${script}`)).status, 200);

  assert.ok(fs.existsSync(path.join(data, 'librepool.db')), 'no database in ~/.librepool');
  if (process.platform !== 'win32') {
    assert.equal(fs.statSync(data).mode & 0o777, 0o700);
    assert.equal(fs.statSync(path.join(data, '.encryption-key')).mode & 0o777, 0o600);
  }

  // A start that fails must say so in its exit code.
  const second = spawnSync(process.execPath, [cli, 'start'], { env: env(path.join(dir, 'other')), timeout: 60_000, encoding: 'utf8' });
  assert.equal(second.status, 1, `a start on a taken port: ${second.stdout}${second.stderr}`);

  server.kill('SIGINT');
  const [code] = await closed;
  // The server exits 1 if it has to force its way out. Windows cannot send SIGINT.
  if (process.platform !== 'win32') assert.equal(code, 0, `did not stop cleanly:\n${output}`);
  assert.ok(output.includes(`Server running on ${base}`), `not listening on loopback:\n${output}`);
  assert.doesNotMatch(output, /injected env/);
});
