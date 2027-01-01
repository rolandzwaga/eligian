/** `checkFiles` and the translation keys of `$ref` files and of an earlier version (F031, F027). */
import * as fs from 'node:fs';
import * as os from 'node:os';
import * as path from 'node:path';
import { Effect } from 'effect';
import { afterEach, beforeEach, describe, expect, test } from 'vitest';
import { checkFiles } from '../index.js';

let dir: string;
beforeEach(() => {
  dir = fs.mkdtempSync(path.join(os.tmpdir(), 'eligian-locales-'));
  fs.writeFileSync(path.join(dir, 'l.html'), '<div id="stage"><p id="a"></p></div>');
});
afterEach(() => fs.rmSync(dir, { recursive: true, force: true }));

const write = (file: string, data: unknown) =>
  fs.writeFileSync(path.join(dir, file), JSON.stringify(data));

async function codes(locales: string, key = 'title') {
  const file = path.join(dir, 'a.eligian');
  fs.writeFileSync(
    file,
    `languages { * "en-US" "English" "nl-NL" "Nederlands" }
layout "./l.html"
${locales}
timeline "t" in "#stage" using raf {
  at 0s..1s [ selectElement("#a") addController("LabelController", "${key}") ] []
}`
  );
  const results = await Effect.runPromise(checkFiles([file]));
  return results.flatMap(result => result.diagnostics).map(d => d.code);
}

const IMPORT = 'locales "./locales.json"';

describe('translation keys of a $ref locale', () => {
  test('known, and a mistyped one is still an error', async () => {
    write('locales.json', { 'en-US': { $ref: './en.json' }, 'nl-NL': { other: 'Anders' } });
    write('en.json', { title: 'Hi' });
    expect(await codes(IMPORT)).toEqual([]);
    expect(await codes(IMPORT, 'titel')).toEqual(['unknown_label_id']);
  });

  test('a referenced file that cannot be read: nothing about the key', async () => {
    write('locales.json', { 'en-US': { $ref: 'https://example.com/en.json' } });
    expect(await codes(IMPORT)).toEqual([]);
  });
});

test('a byte order mark, also in a referenced file, is no part of the text (F021)', async () => {
  const put = (file: string, data: unknown) =>
    fs.writeFileSync(path.join(dir, file), `\uFEFF${JSON.stringify(data)}`);
  put('locales.json', { 'en-US': { $ref: './en.json' }, 'nl-NL': { title: 'Hoi' } });
  put('en.json', { title: 'Hi' });
  expect(await codes(IMPORT)).toEqual([]);
  expect(await codes(IMPORT, 'titel')).toEqual(['unknown_label_id']);
});

test('a name with a dot is no key (F014)', async () => {
  write('locales.json', { 'en-US': { 'nav.home': 'Home' }, 'nl-NL': { 'nav.home': 'Thuis' } });
  expect((await codes(IMPORT, 'nav.home')).sort()).toEqual([
    'locale-name-with-dot',
    'unknown_label_id',
  ]);
  const nested = { nav: { home: 'Home' } };
  write('locales.json', { 'en-US': nested, 'nl-NL': nested });
  expect(await codes(IMPORT, 'nav.home')).toEqual([]);
});

test('a locales file without keys: the key is what is missing (F034)', async () => {
  write('locales.json', { 'en-US': {} });
  expect(await codes(IMPORT)).toEqual(['unknown_label_id']);
});

test('a removed locales import is noticed by the next check in the same process', async () => {
  write('locales.json', { 'en-US': { title: 'Hi' }, 'nl-NL': { title: 'Hoi' } });
  expect(await codes('')).toEqual(['no_labels_import']);
  expect(await codes(IMPORT)).toEqual([]);
  expect(await codes('')).toEqual(['no_labels_import']);
});

describe('a locales file that cannot be used is one error', () => {
  test.each([
    ['missing', undefined, 'missing_labels_file'],
    ['not JSON', '{ "en-US": ', 'locales-import-error'],
    ['a wrong language code', '{ "xx": { "title": "Hi" } }', 'locales-import-error'],
  ])('%s', async (_what, content, code) => {
    if (content !== undefined) fs.writeFileSync(path.join(dir, 'locales.json'), content);
    expect(await codes(IMPORT)).toEqual([code]);
  });
});

test('several default languages: an error on each marker after the first', async () => {
  const file = path.join(dir, 'b.eligian');
  fs.writeFileSync(
    file,
    `languages {
  * "en-US" "English"
  * "nl-NL" "Nederlands"
}
layout "./l.html"
timeline "t" in "#stage" using raf { at 0s..1s [ selectElement("#a") ] [] }`
  );
  const [{ diagnostics }] = await Effect.runPromise(checkFiles([file]));
  expect(diagnostics.map(d => [d.code, d.line])).toEqual([['multiple_default_markers', 3]]);
});
