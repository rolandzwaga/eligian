/**
 * Reads a locales file together with the files its `$ref` entries name, for everything that
 * needs to know which translation keys a presentation has (validators, completion, hover, the
 * language server and `eligian_project`).
 *
 * Like Eligius' LocaleLoader: a file named by a `$ref` holds the data of the entry itself, may
 * have a `$ref` of its own, which is relative to that file, and may not include itself.
 */

import { readFileSync } from 'node:fs';
import * as path from 'node:path';
import { isLocaleReference, parseJsonFile } from '@eligian/shared-utils';
import type { ILocalesConfiguration } from 'eligius';
import type { LabelGroupMetadata } from '../type-system-typir/utils/label-registry.js';
import { extractTranslationKeys, findDottedNames } from './translation-key-extractor.js';

/** The translation keys of a locales file. */
export interface LocaleKeys {
  readonly keys: LabelGroupMetadata[];
  /**
   * False when a referenced file could not be read here (a web address, a file that is only
   * there at runtime): a key that is not in `keys` may exist all the same.
   */
  readonly complete: boolean;
  /** The names with a dot in them, with where they are: no key finds them. */
  readonly dottedNames: readonly string[];
  /** Absolute paths of the files that `$ref` entries name, also of those that are missing. */
  readonly referencedFiles: readonly string[];
}

/** What a file that cannot be used has: no keys. */
export const NO_LOCALE_KEYS: LocaleKeys = {
  keys: [],
  complete: true,
  dottedNames: [],
  referencedFiles: [],
};

const isObject = (value: unknown): value is Record<string, unknown> =>
  typeof value === 'object' && value !== null && !Array.isArray(value);

/** A web address or a path from the root of the site; both exist only in the browser. */
const isOnlyInBrowser = (ref: string): boolean => /^([a-z][a-z0-9+.-]*:|\/)/i.test(ref);

/**
 * The keys in `content`, the text of the locales file at `filePath`, and in the files it refers
 * to. Throws when `content` is not JSON; a problem in a referenced file only makes the result
 * incomplete.
 */
export function readLocaleKeys(
  content: string,
  filePath: string,
  readFile: (filePath: string) => string = file => readFileSync(file, 'utf-8')
): LocaleKeys {
  const referencedFiles = new Set<string>();
  let complete = true;

  /** `value` with its references replaced by their data; one that cannot be read is left out. */
  const resolve = (value: unknown, from: string, ancestors: readonly string[]): unknown => {
    if (isLocaleReference(value)) {
      const data = load(value.$ref, from, ancestors);
      if (data === undefined) complete = false;
      return data;
    }
    if (!isObject(value)) return value;
    return Object.fromEntries(
      Object.entries(value).map(([key, item]) => [key, resolve(item, from, ancestors)])
    );
  };

  const load = (ref: string, from: string, ancestors: readonly string[]): unknown => {
    if (isOnlyInBrowser(ref)) return undefined;
    const file = path.resolve(path.dirname(from), ref);
    if (ancestors.includes(file)) return undefined;
    referencedFiles.add(file);
    try {
      const data: unknown = parseJsonFile(readFile(file));
      return isObject(data) ? resolve(data, file, [...ancestors, file]) : undefined;
    } catch {
      return undefined;
    }
  };

  const main = path.resolve(filePath);
  const locales = resolve(parseJsonFile(content), main, [main]);
  const configuration = isObject(locales) ? (locales as ILocalesConfiguration) : {};
  return {
    keys: extractTranslationKeys(configuration),
    complete,
    dottedNames: findDottedNames(configuration),
    referencedFiles: [...referencedFiles],
  };
}
