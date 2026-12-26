/**
 * How `eligian_inspect` finds the `eligian dev` of a program, and proves that it may use it: a file
 * in the user's state directory with the port and a secret. Outside the project, so that it is never
 * committed and a project cannot bring one along.
 */
import { createHash, randomBytes, timingSafeEqual } from 'node:crypto';
import * as fs from 'node:fs/promises';
import type * as http from 'node:http';
import * as path from 'node:path';
import { stateDirectory } from '../state-directory.js';

export interface DevServerRecord {
  readonly port: number;
  readonly secret: string;
}

/** One file per program, whatever way its path is written. */
async function recordFile(entry: string): Promise<string> {
  const real = await fs.realpath(entry).catch(() => path.resolve(entry));
  const key = process.platform === 'win32' ? real.toLowerCase() : real;
  const name = createHash('sha256').update(key).digest('hex').slice(0, 32);
  return path.join(stateDirectory(), 'dev-servers', `${name}.json`);
}

/** The dev server that was started last for this program; it can be gone. */
export async function readDevServerRecord(entry: string): Promise<DevServerRecord | undefined> {
  try {
    const { port, secret } = JSON.parse(await fs.readFile(await recordFile(entry), 'utf8'));
    const valid = Number.isInteger(port) && port > 0 && port < 65536 && typeof secret === 'string';
    return valid ? { port, secret } : undefined;
  } catch {
    return undefined;
  }
}

/** Without a state directory the presentation is served all the same: only `eligian_inspect` fails. */
export async function recordDevServer(entry: string, port: number) {
  const secret = randomBytes(32).toString('hex');
  const file = await recordFile(entry);
  try {
    await fs.mkdir(path.dirname(file), { recursive: true, mode: 0o700 });
    // A new file, so that it gets the mode
    await fs.rm(file, { force: true });
    await fs.writeFile(file, JSON.stringify({ port, secret }), { encoding: 'utf8', mode: 0o600 });
  } catch {
    // As above
  }
  const expected = Buffer.from(`Bearer ${secret}`);
  return {
    isSecret: ({ headers }: http.IncomingMessage): boolean => {
      const given = Buffer.from(headers.authorization ?? '');
      return given.length === expected.length && timingSafeEqual(given, expected);
    },
    /** Another server of the same program can have taken the file over. */
    remove: async (): Promise<void> => {
      if ((await readDevServerRecord(entry))?.secret !== secret) return;
      await fs.rm(file, { force: true }).catch(() => {});
    },
  };
}
