/** The stand-ins of src/node answer as Node does, for the same files. */
import * as nodeCrypto from 'node:crypto';
import * as nodeFs from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { afterAll, describe, expect, it } from 'vitest';
import { createHash } from '../node/crypto.js';
import { removeFile, setFile } from '../node/files.js';
import * as fs from '../node/fs.js';
import * as fsPromises from '../node/fs-promises.js';
import { fileURLToPath } from '../node/url.js';

const root = nodeFs.mkdtempSync(join(tmpdir(), 'eligian-playground-'));
const FILES = { 'main.eligian': 'héllo', 'css/a.css': 'a {}', 'css/deep/b.css': 'b {}' };

for (const [name, text] of Object.entries(FILES)) {
  nodeFs.mkdirSync(join(root, name, '..'), { recursive: true });
  nodeFs.writeFileSync(join(root, name), text);
  setFile(`/p/${name}`, text);
}
afterAll(() => nodeFs.rmSync(root, { recursive: true, force: true }));

const codeOf = (run: () => unknown) => {
  try {
    return run();
  } catch (error) {
    return (error as { code?: string }).code;
  }
};

describe('the files in memory', () => {
  it.each(['main.eligian', 'css', 'css/deep', 'cs', 'none.css'])(
    'has %s as the disk does',
    name => {
      const [here, there] = [`/p/${name}`, join(root, name)];
      expect(fs.existsSync(here)).toBe(nodeFs.existsSync(there));
      const kinds = (stats?: { isFile(): boolean; isDirectory(): boolean }) =>
        stats && [stats.isFile(), stats.isDirectory()];
      expect(codeOf(() => kinds(fs.statSync(here)))).toEqual(
        codeOf(() => kinds(nodeFs.statSync(there)))
      );
      expect(fs.statSync(here, { throwIfNoEntry: false }) === undefined).toBe(
        nodeFs.statSync(there, { throwIfNoEntry: false }) === undefined
      );
    }
  );

  it('reads text and bytes, and fails with the code of Node', async () => {
    expect(fs.readFileSync('/p/main.eligian', 'utf-8')).toBe(FILES['main.eligian']);
    expect(fs.statSync('/p/main.eligian')?.size).toBe(6);
    expect(await fsPromises.readFile('/p/css/a.css', 'utf8')).toBe('a {}');
    expect(codeOf(() => fs.readFileSync('/p/none'))).toBe('ENOENT');
    await expect(fsPromises.access('/p/none')).rejects.toMatchObject({ code: 'ENOENT' });
    await expect(fsPromises.writeFile('/p/none')).rejects.toMatchObject({ code: 'EROFS' });
  });

  it('lists a directory', () => {
    expect(fs.readdirSync('/p')).toEqual(nodeFs.readdirSync(root).sort());
    const entries = fs.readdirSync('/p/css', { withFileTypes: true }) as nodeFs.Dirent[];
    expect(entries.map(entry => [entry.name, entry.isDirectory()])).toEqual([
      ['a.css', false],
      ['deep', true],
    ]);
    expect(codeOf(() => fs.readdirSync('/none'))).toBe('ENOENT');
  });

  it('reads a part of an open file', () => {
    const file = fs.openSync('/p/css/a.css');
    const bytes = Buffer.alloc(2);
    expect(fs.fstatSync(file).size).toBe(4);
    expect(fs.readSync(file, bytes, 0, 2, 2)).toBe(2);
    expect(bytes.toString()).toBe('{}');
    fs.closeSync(file);
    expect(codeOf(() => fs.fstatSync(file))).toBe('EBADF');
  });

  it('gives a changed file a new time, and forgets a removed one', () => {
    setFile('/q/a.css', '1');
    const before = fs.statSync('/q/a.css')!.mtimeMs;
    setFile('/q/a.css', '2');
    expect(fs.statSync('/q/a.css')!.mtimeMs).toBeGreaterThan(before);
    removeFile('/q/a.css');
    expect(fs.existsSync('/q')).toBe(false);
  });
});

it('hashes and reads addresses as Node does', () => {
  const [here, there] = [createHash('sha256'), nodeCrypto.createHash('sha256')];
  here.update('/p/ä.css');
  there.update('/p/ä.css');
  expect(here.digest('hex')).toBe(there.digest('hex'));
  expect(fileURLToPath('file:///p/my%20file.css')).toBe('/p/my file.css');
});
