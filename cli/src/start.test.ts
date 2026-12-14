import path from 'node:path';
import { describe, expect, it } from 'vitest';
import { startEnvironment, startServer } from './start.js';

const home = path.join(path.sep, 'home', 'someone');

describe('librepool start', () => {
  it('keeps its data in ~/.librepool and listens on this machine only', () => {
    const env: NodeJS.ProcessEnv = { HOST: '', NODE_ENV: 'development' };

    startEnvironment(env, '/pkg/web', '9.9.9', home);

    expect(env).toEqual({
      LIBREPOOL_DB_PATH: path.join(home, '.librepool', 'librepool.db'),
      LIBREPOOL_DB_DIR_HARDENING: '1',
      HOST: '127.0.0.1',
      CLIENT_DIST: '/pkg/web',
      LIBREPOOL_VERSION: '9.9.9',
      LIBREPOOL_UPDATE_CHECK: 'off',
      NODE_ENV: '',
      DOTENV_CONFIG_QUIET: 'true',
    });
  });

  it('keeps what the user set, and leaves their database folder permissions alone', () => {
    const env: NodeJS.ProcessEnv = { HOST: '0.0.0.0', LIBREPOOL_DB_PATH: '/srv/pool.db', LIBREPOOL_UPDATE_CHECK: 'on' };

    startEnvironment(env, '/pkg/web', '9.9.9', home);

    expect(env).toMatchObject({ HOST: '0.0.0.0', LIBREPOOL_DB_PATH: '/srv/pool.db', LIBREPOOL_UPDATE_CHECK: 'on' });
    expect(env).not.toHaveProperty('LIBREPOOL_DB_DIR_HARDENING');
  });

  it('asks for Node 22, which the database driver needs', async () => {
    await expect(startServer('20.19.0')).rejects.toThrow('Node.js 22');
  });
});
