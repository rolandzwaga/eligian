/**
 * Where Eligian keeps what belongs to the user and not to a project: the key of the briefs, the
 * last update check, the running dev servers.
 */
import * as os from 'node:os';
import * as path from 'node:path';

function setting(env: NodeJS.ProcessEnv, name: string): string | undefined {
  const value = env[name];
  return value === undefined || value === '' ? undefined : value;
}

/**
 * The state directory (spec 059 FR-023): `ELIGIAN_STATE_DIR` when set, else the platform default.
 */
export function stateDirectory(
  env: NodeJS.ProcessEnv = process.env,
  platform: NodeJS.Platform = process.platform,
  home: string = os.homedir()
): string {
  const explicit = setting(env, 'ELIGIAN_STATE_DIR');
  if (explicit !== undefined) {
    return explicit;
  }
  if (platform === 'win32') {
    const local = setting(env, 'LOCALAPPDATA') ?? path.win32.join(home, 'AppData', 'Local');
    return path.win32.join(local, 'eligian');
  }
  if (platform === 'darwin') {
    return path.posix.join(home, 'Library', 'Application Support', 'eligian');
  }
  const state = setting(env, 'XDG_STATE_HOME') ?? path.posix.join(home, '.local', 'state');
  return path.posix.join(state, 'eligian');
}
