/** Compiles, checks and loads that overlap share one workspace: they wait for each other. */
import { mkdirSync, mkdtempSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import path from 'node:path';
import { Effect } from 'effect';
import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import { checkFiles, compile, withLoadedDocuments } from '../index.js';

const program = (name: string) => `layout "./layout.html"
import { show } from "./lib/lib.eligian"
timeline "${name}" in "#stage" using raf { at 0s..1s show("#stage") }
`;

describe('overlapping compiles', () => {
  let directory: string;
  const file = (name: string) => path.join(directory, name);
  beforeAll(() => {
    directory = mkdtempSync(path.join(tmpdir(), 'eligian-overlap-'));
    mkdirSync(file('lib'));
    writeFileSync(file('layout.html'), '<div id="stage"></div>');
    writeFileSync(
      file('lib/lib.eligian'),
      'library lib\naction show(sel) [ selectElement(sel) ]\n'
    );
    for (const name of ['one', 'two']) writeFileSync(file(`${name}.eligian`), program(name));
  });
  afterAll(() => rmSync(directory, { recursive: true, force: true }));

  const uriOf = async (name: string) => {
    const config = await Effect.runPromise(
      compile(program(name), { sourceUri: file(`${name}.eligian`) })
    );
    return config.timelines[0].uri;
  };

  it('two programs with the same library, in the same tick', async () => {
    expect(await Promise.all(['one', 'two', 'one'].map(uriOf))).toEqual(['one', 'two', 'one']);
  });

  it('a compile, a check and a load', async () => {
    const files = [file('one.eligian'), file('two.eligian')];
    const [uri, checked, loaded, strict] = await Promise.all([
      uriOf('one'),
      Effect.runPromise(checkFiles(files)),
      withLoadedDocuments(files, ({ documents }) => documents.size),
      Effect.runPromise(checkFiles(files, { selectorNotInLayout: 'all' })),
    ]);
    expect(uri).toBe('one');
    expect([...checked, ...strict].flatMap(({ diagnostics }) => diagnostics)).toEqual([]);
    expect(loaded).toBe(3);
  });

  it('a failure lets the next one through', async () => {
    const failed = Effect.runPromise(compile('timeline', {}));
    const next = uriOf('two');
    await expect(failed).rejects.toMatchObject({ _tag: 'ParseError' });
    await expect(
      withLoadedDocuments([file('one.eligian')], () => {
        throw new Error('of the caller');
      })
    ).rejects.toThrow('of the caller');
    expect(await next).toBe('two');
  });
});
