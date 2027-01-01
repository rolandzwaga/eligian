/**
 * Writing a file fails as on a read-only file. Not by its permissions: those do not stop root, and
 * in a container the tests run as root.
 */
import { promises } from 'node:fs';
import { syncBuiltinESMExports } from 'node:module';
import { vi } from 'vitest';

/** `writeFile` of `node:fs/promises` refuses `file` while `run` runs. */
export async function whileUnwritable<T>(file: string, run: () => Promise<T>): Promise<T> {
  const { writeFile } = promises;
  const spy = vi.spyOn(promises, 'writeFile').mockImplementation(async (target, ...rest) => {
    if (target !== file) return writeFile(target, ...rest);
    throw Object.assign(new Error(`EACCES: permission denied, open '${file}'`), {
      code: 'EACCES',
      path: file,
    });
  });
  syncBuiltinESMExports();
  try {
    return await run();
  } finally {
    spy.mockRestore();
    syncBuiltinESMExports();
  }
}
