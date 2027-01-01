/**
 * The names for the class and selector checks: the layout is read once per validation and again
 * for the next one, and one string can have several classes (audit 2027-01-01, batch 17).
 */
import * as fs from 'node:fs';
import * as os from 'node:os';
import * as path from 'node:path';
import { Effect } from 'effect';
import { afterEach, beforeEach, describe, expect, test, vi } from 'vitest';
import { checkFiles } from '../../compiler/pipeline/check.js';

const read = vi.hoisted(() => ({ files: [] as string[] }));
vi.mock('node:fs', async importOriginal => {
  const original = await importOriginal<typeof import('node:fs')>();
  const readFileSync = ((file: fs.PathOrFileDescriptor, ...rest: never[]) => {
    read.files.push(String(file));
    return original.readFileSync(file, ...rest);
  }) as typeof original.readFileSync;
  return { ...original, readFileSync, default: { ...original, readFileSync } };
});

describe('names for the class and selector checks', () => {
  let dir: string;
  const write = (name: string, text: string) => fs.writeFileSync(path.join(dir, name), text);
  const check = async () => {
    const [result] = await Effect.runPromise(checkFiles([path.join(dir, 'main.eligian')]));
    return result.diagnostics.map(d => [d.severity, d.code, d.message]);
  };

  beforeEach(() => {
    dir = fs.mkdtempSync(path.join(os.tmpdir(), 'eligian-names-'));
    read.files.length = 0;
    write('s.css', '.a {} .b {}');
    write('l.html', '<div id="stage"><p id="one"></p></div>');
  });

  afterEach(() => fs.rmSync(dir, { recursive: true, force: true }));

  const program = (operations: string) =>
    write(
      'main.eligian',
      `styles "./s.css"\nlayout "./l.html"\ntimeline "t" in "#stage" using raf {\n  at 0s..1s [ ${operations} ] [ ]\n}\n`
    );
  const layoutReads = () => read.files.filter(file => file.endsWith('l.html')).length;

  test('more selectors do not read the layout more often', async () => {
    program('selectElement("#one")');
    await check();
    const once = layoutReads();
    read.files.length = 0;
    program('selectElement("#one") '.repeat(20));
    await check();
    expect(layoutReads()).toBe(once);
  });

  test('a layout that changes between two checks is read again', async () => {
    program('selectElement("#one")');
    expect(await check()).toEqual([]);
    write('l.html', '<div id="stage"></div>');
    expect((await check()).map(([, code]) => code)).toEqual(['unknown_css_id_in_selector']);
  });

  test('each class in one string is checked', async () => {
    program('selectElement("#one") addClass("a b") removeClass("a") removeClass("b")');
    expect(await check()).toEqual([]);
    program('selectElement("#one") addClass(" a  c b dd ")');
    expect((await check()).map(([, , message]) => message)).toEqual([
      "Unknown CSS class: 'c'. Did you mean: a, b?",
      "Unknown CSS class: 'dd'. Did you mean: a, b?",
    ]);
  });
});
