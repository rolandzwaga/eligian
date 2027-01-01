import { execFile } from 'node:child_process';
import { builtCli } from './fresh-bundle.js';

/** Whether `eligian smoke --determinism` finds a position that depends on the way to it. */
export const runSmoke = (file: string): Promise<boolean> =>
  new Promise((resolve, reject) => {
    execFile(
      process.execPath,
      [builtCli(), 'smoke', file, '--determinism', '--format', 'ndjson'],
      (_error, stdout, stderr) => {
        if (!stdout.includes('"type":"summary"')) reject(new Error(stderr || stdout));
        else resolve(stdout.includes('position-nondeterministic'));
      }
    );
  });
