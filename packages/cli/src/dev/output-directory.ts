/**
 * The temporary directory `eligian dev` builds into, one per running server: every build has action
 * ids of its own, so two servers of a program must not write the same bundle.
 *
 * A server removes its directory when it closes. A killed one cannot, so the name holds its process
 * id, and the next server in the same directory removes those whose process is gone. The names also
 * tell a server that another one runs beside it: the two would write the same dev-errors.json.
 */
import { createHash } from 'node:crypto';
import * as fs from 'node:fs/promises';
import * as os from 'node:os';
import * as path from 'node:path';

export interface OutputDirectory {
  readonly path: string;
  /** No other server runs for a program of the same directory */
  readonly alone: boolean;
}

/** What the names start with for the programs of one directory; `<pid>-<random>` follows. */
export function outputDirectoryPrefix(entry: string): string {
  const directory = path.dirname(path.resolve(entry));
  const key = process.platform === 'win32' ? directory.toLowerCase() : directory;
  return `eligian-dev-${createHash('sha1').update(key).digest('hex').slice(0, 12)}-`;
}

export async function createOutputDirectory(entry: string): Promise<OutputDirectory> {
  const prefix = outputDirectoryPrefix(entry);
  // Before looking for others: of two servers that start together, at least one sees the other
  const own = await fs.mkdtemp(path.join(os.tmpdir(), `${prefix}${process.pid}-`));
  const others = (await fs.readdir(os.tmpdir())).flatMap(name => {
    const pid = name.startsWith(prefix) && /^(\d+)-/.exec(name.slice(prefix.length))?.[1];
    if (!pid || name === path.basename(own)) return [];
    return [{ path: path.join(os.tmpdir(), name), running: isRunning(Number(pid)) }];
  });
  const abandoned = others.filter(({ running }) => !running);
  await Promise.all(abandoned.map(other => removeOutputDirectory(other.path)));
  return { path: own, alone: abandoned.length === others.length };
}

/** What cannot be removed (a file that another program holds open) is left for the next start. */
export async function removeOutputDirectory(directory: string): Promise<void> {
  await fs.rm(directory, { recursive: true, force: true, maxRetries: 3 }).catch(() => {});
}

function isRunning(pid: number): boolean {
  try {
    process.kill(pid, 0);
    return true;
  } catch (error) {
    // EPERM: it runs, as another user
    return (error as NodeJS.ErrnoException).code !== 'ESRCH';
  }
}
