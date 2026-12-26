/**
 * The temporary directory `eligian dev` builds into, one per running server: every build has action
 * ids of its own, so two servers of a program must not write the same bundle.
 *
 * A server removes its directory when it closes. A killed one cannot, so the name holds its process
 * id, and the next server of the same program removes the directories whose process is gone.
 */
import { createHash } from 'node:crypto';
import * as fs from 'node:fs/promises';
import * as os from 'node:os';
import * as path from 'node:path';

/** What the directory names of a program start with; `<pid>-<random>` follows. */
export function outputDirectoryPrefix(entry: string): string {
  const program = createHash('sha1').update(path.resolve(entry)).digest('hex').slice(0, 12);
  return `eligian-dev-${program}-`;
}

export async function createOutputDirectory(entry: string): Promise<string> {
  const prefix = outputDirectoryPrefix(entry);
  await removeAbandoned(prefix);
  return fs.mkdtemp(path.join(os.tmpdir(), `${prefix}${process.pid}-`));
}

/** What cannot be removed (a file that another program holds open) is left for the next start. */
export async function removeOutputDirectory(directory: string): Promise<void> {
  await fs.rm(directory, { recursive: true, force: true, maxRetries: 3 }).catch(() => {});
}

async function removeAbandoned(prefix: string): Promise<void> {
  const names = await fs.readdir(os.tmpdir()).catch(() => []);
  const abandoned = names.filter(name => {
    const pid = name.startsWith(prefix) && /^(\d+)-/.exec(name.slice(prefix.length))?.[1];
    return pid && !isRunning(Number(pid));
  });
  await Promise.all(abandoned.map(name => removeOutputDirectory(path.join(os.tmpdir(), name))));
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
