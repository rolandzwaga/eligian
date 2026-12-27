import { execFile } from 'node:child_process';
import * as path from 'node:path';

const CLI = path.resolve(import.meta.dirname, '../../bin/cli.js');

/** Whether `eligian smoke --determinism` finds a position that depends on the way to it. */
export const runSmoke = (file: string): Promise<boolean> =>
  new Promise((resolve, reject) => {
    execFile(
      process.execPath,
      [CLI, 'smoke', file, '--determinism', '--format', 'ndjson'],
      (_error, stdout, stderr) => {
        if (!stdout.includes('"type":"summary"')) reject(new Error(stderr || stdout));
        else resolve(stdout.includes('position-nondeterministic'));
      }
    );
  });
