/**
 * `eligian check` reads the types of a host module with the TypeScript that comes with the CLI
 * (spec 070, phase 6). Through the built command: main() brings the reader.
 */
import { execFile } from 'node:child_process';
import * as path from 'node:path';
import { fileURLToPath } from 'node:url';
import { promisify } from 'node:util';
import { expect, it } from 'vitest';

const here = path.dirname(fileURLToPath(import.meta.url));
const cli = path.resolve(here, '../../bin/cli.js');

const check = async (...options: string[]): Promise<string> => {
  const { stdout } = await promisify(execFile)(process.execPath, [
    cli,
    'check',
    path.join(here, '__fixtures__', 'host-types', 'main.eligian'),
    '--format',
    'github',
    ...options,
  ]);
  return stdout;
};

it('compares the declarations with the module, and uses its types', async () => {
  const found = await check();
  expect(found).toContain("In the module 'track' does not take 'page', only 'kind'");
  expect(found).toContain("'$operationdata.snet' has no value here");
  expect(found).toContain('Did you mean: sent?');
});

it('--no-types turns it off', async () => {
  expect(await check('--no-types')).not.toContain('host-module-mismatch');
});
