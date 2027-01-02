/**
 * Translation Key Extractor
 *
 * Extracts translation keys from ILocalesConfiguration in dot-notation format.
 * Walks the nested locale structure to find all keys and their translations.
 *
 * Feature 045: User Story 1 - Import and Use Locale Data
 *
 * @module locales/translation-key-extractor
 */

import { isLocaleReference } from '@eligian/shared-utils';
import type { ILocalesConfiguration, TLocaleData } from 'eligius';
import type { LabelGroupMetadata } from './label-registry.js';

/**
 * Extract all translation keys from a locale configuration.
 *
 * Walks the nested locale structure and extracts keys in dot-notation format.
 * Returns metadata compatible with LabelRegistryService.
 *
 * @param locales - ILocalesConfiguration to extract keys from
 * @returns Array of LabelGroupMetadata for registry population
 *
 * @example
 * ```typescript
 * const locales = {
 *   "en-US": { nav: { home: "Home", about: "About" } },
 *   "nl-NL": { nav: { home: "Thuis", about: "Over" } }
 * };
 *
 * const keys = extractTranslationKeys(locales);
 * // Returns:
 * // [
 * //   { id: 'nav.home', translationCount: 2, languageCodes: ['en-US', 'nl-NL'] },
 * //   { id: 'nav.about', translationCount: 2, languageCodes: ['en-US', 'nl-NL'] }
 * // ]
 * ```
 */
export function extractTranslationKeys(locales: ILocalesConfiguration): LabelGroupMetadata[] {
  // Collect all keys from all locales
  const keyMap = new Map<string, Map<string, string>>();

  for (const [localeCode, localeEntry] of Object.entries(locales)) {
    // The data of a `$ref` is in another file: `readLocaleKeys` puts it in place first
    if (isLocaleReference(localeEntry)) {
      continue;
    }

    // Skip malformed entries (strings, numbers, arrays, null): walking them would yield bogus
    // keys ('0', '1', ...) or throw
    if (!isPlainObject(localeEntry)) {
      continue;
    }

    // Walk the nested structure and collect keys
    const keys = extractKeysFromLocaleData(localeEntry as TLocaleData, '');

    for (const [key, text] of keys) {
      const texts = keyMap.get(key) ?? new Map<string, string>();
      keyMap.set(key, texts.set(localeCode, text));
    }
  }

  // Convert to LabelGroupMetadata array
  const result: LabelGroupMetadata[] = [];

  for (const [key, texts] of keyMap) {
    const placeholders = [...texts].map(([code, text]) => [code, placeholdersIn(text)] as const);
    result.push({
      id: key,
      translationCount: texts.size,
      languageCodes: [...texts.keys()].sort(),
      ...(placeholders.some(([, names]) => names.length > 0) && {
        placeholders: Object.fromEntries(placeholders),
      }),
    });
  }

  // Sort by key for consistent ordering
  return result.sort((a, b) => a.id.localeCompare(b.id));
}

/** `{{position}} of {{ duration }}` → `position`, `duration` */
const placeholdersIn = (text: string): readonly string[] => [
  ...new Set([...text.matchAll(/\{\{(.*?)\}\}/g)].map(([, name]) => name.trim())),
];

/** Eligius splits a key at its dots and looks for nested names, so it never finds such a name. */
const hasDot = (name: string): boolean => name.includes('.');

/** The names with a dot in them, each once and with the names it is nested in. */
export function findDottedNames(locales: ILocalesConfiguration): string[] {
  const below = (data: unknown, prefix: string): string[] =>
    isPlainObject(data)
      ? Object.entries(data).flatMap(([name, value]) =>
          hasDot(name) ? [`${prefix}${name}`] : below(value, `${prefix}${name}.`)
        )
      : [];
  return [
    ...new Set(
      Object.values(locales).flatMap(entry => (isLocaleReference(entry) ? [] : below(entry, '')))
    ),
  ];
}

/**
 * Whether a value is a non-null, non-array object (the only valid shape of locale data).
 */
function isPlainObject(value: unknown): value is Record<string, unknown> {
  return typeof value === 'object' && value !== null && !Array.isArray(value);
}

/**
 * Recursively extract keys from nested locale data.
 *
 * @param data - Nested locale data
 * @param prefix - Current key prefix (dot-notation path)
 * @returns The full dot-notation keys, each with its text
 */
function extractKeysFromLocaleData(
  data: TLocaleData,
  prefix: string
): (readonly [key: string, text: string])[] {
  const keys: (readonly [string, string])[] = [];

  for (const [key, value] of Object.entries(data)) {
    if (hasDot(key)) continue;
    const fullKey = prefix ? `${prefix}.${key}` : key;

    if (typeof value === 'string') {
      // Leaf node - this is a translation
      keys.push([fullKey, value]);
    } else if (isPlainObject(value)) {
      // Nested object - recurse
      keys.push(...extractKeysFromLocaleData(value as TLocaleData, fullKey));
    }
  }

  return keys;
}
