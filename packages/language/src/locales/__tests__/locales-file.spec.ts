import * as path from 'node:path';
import { describe, expect, test } from 'vitest';
import { readLocaleKeys } from '../locales-file.js';

const at = (file: string) => path.resolve('/proj', file);

/** Reads `locales.json` of a project with these files. */
function read(files: Record<string, unknown>) {
  const texts = new Map(Object.entries(files).map(([f, data]) => [at(f), JSON.stringify(data)]));
  const readFile = (file: string) => {
    const text = texts.get(file);
    if (text === undefined) throw new Error(`ENOENT: ${file}`);
    return text;
  };
  const { keys, complete, referencedFiles } = readLocaleKeys(
    readFile(at('locales.json')),
    at('locales.json'),
    readFile
  );
  return {
    keys: Object.fromEntries(keys.map(k => [k.id, k.languageCodes])),
    complete,
    referencedFiles,
  };
}

describe('readLocaleKeys', () => {
  test('a locale in another file, next to one in the file itself', () => {
    expect(
      read({
        'locales.json': { 'en-US': { $ref: './loc/en.json' }, 'nl-NL': { title: 'Hoi' } },
        'loc/en.json': { title: 'Hi', nav: { home: 'Home' } },
      })
    ).toEqual({
      keys: { title: ['en-US', 'nl-NL'], 'nav.home': ['en-US'] },
      complete: true,
      referencedFiles: [at('loc/en.json')],
    });
  });

  test('a reference inside a referenced file is relative to that file', () => {
    expect(
      read({
        'locales.json': { 'en-US': { $ref: 'loc/en.json' } },
        'loc/en.json': { nav: { $ref: './nav.json' } },
        'loc/nav.json': { home: 'Home' },
      })
    ).toEqual({
      keys: { 'nav.home': ['en-US'] },
      complete: true,
      referencedFiles: [at('loc/en.json'), at('loc/nav.json')],
    });
  });

  test.each([
    ['a web address', 'https://example.com/en.json', []],
    ['a path from the root of the site', '/en.json', []],
    ['a file that is not there', './gone.json', [at('gone.json')]],
    ['the file itself', './locales.json', []],
  ])('%s makes the keys incomplete', (_what, $ref, referencedFiles) => {
    expect(read({ 'locales.json': { 'en-US': { $ref }, 'nl-NL': { title: 'Hoi' } } })).toEqual({
      keys: { title: ['nl-NL'] },
      complete: false,
      referencedFiles,
    });
  });

  test('the same file from two locales is no cycle', () => {
    expect(
      read({
        'locales.json': { 'en-US': { $ref: './en.json' }, 'en-GB': { $ref: './en.json' } },
        'en.json': { title: 'Hi' },
      })
    ).toMatchObject({ keys: { title: ['en-GB', 'en-US'] }, complete: true });
  });

  test('throws when the locales file itself is not JSON', () => {
    expect(() => readLocaleKeys('{', at('locales.json'))).toThrow();
  });
});
