// Builds what `librepool start` runs into dist/app: the server as one file, and
// the dashboard it serves. Runs before `npm pack` and `npm publish` (prepack).
import { execSync } from 'node:child_process';
import fs from 'node:fs';
import { fileURLToPath } from 'node:url';
import { build } from 'esbuild';

const root = fileURLToPath(new URL('../..', import.meta.url));
const app = fileURLToPath(new URL('../dist/app', import.meta.url));

fs.rmSync(app, { recursive: true, force: true });
// Child output goes to stderr, so `npm pack` prints only the tarball name.
execSync('npm run build -w client', { cwd: root, stdio: ['ignore', 2, 2] });
fs.cpSync(`${root}/client/dist`, `${app}/web`, { recursive: true });
await build({
  entryPoints: [`${root}/server/src/index.ts`],
  bundle: true,
  platform: 'node',
  format: 'esm',
  target: 'node22',
  outfile: `${app}/server.mjs`,
  // Native code: installed by npm next to the bundle instead.
  external: ['better-sqlite3', 'sharp'],
  // Some inlined CommonJS dependencies call `require` at runtime.
  banner: {
    js: "import { createRequire as __createRequire } from 'node:module'; const require = __createRequire(import.meta.url);",
  },
  logLevel: 'warning',
});
