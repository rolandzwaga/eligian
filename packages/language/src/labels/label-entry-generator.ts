/**
 * Label Entry Generator (Feature 041 - User Story 1)
 *
 * Generates new translation key entries for ILocalesConfiguration structure.
 * Used by the "Create label entry" quick fix.
 *
 * Updated for Eligius 2.2+ ILocalesConfiguration format (nested object keyed by locale).
 *
 * @module labels/label-entry-generator
 */

import {
  getTranslation,
  isSafeName,
  isSafeTranslationKey,
  withTranslation,
} from '@eligian/shared-utils/translation-keys';
import type { ILocalesConfiguration, TLanguageCode, TLocaleData } from 'eligius';

export { isSafeTranslationKey };

/** `data` with an empty text at `key`, unless there is something already. */
const withEmptyText = (data: TLocaleData, key: string): TLocaleData =>
  (getTranslation(data, key) ?? undefined) === undefined ? withTranslation(data, key, '') : data;

/**
 * Generate a partial ILocalesConfiguration with a new translation key.
 *
 * Creates a locale configuration structure matching the Eligius 2.2+ schema:
 * ```json
 * {
 *   "en-US": { "nav": { "home": "" } },
 *   "nl-NL": { "nav": { "home": "" } }
 * }
 * ```
 *
 * @param translationKey - Dot-notation translation key (e.g., "nav.home")
 * @param languageCodes - Array of language codes to create translations for
 * @returns Partial ILocalesConfiguration with the new key added to each locale
 *
 * @example
 * ```typescript
 * const entry = generateLocaleEntry('nav.home', ['en-US', 'nl-NL']);
 * // Result:
 * // {
 * //   "en-US": { "nav": { "home": "" } },
 * //   "nl-NL": { "nav": { "home": "" } }
 * // }
 * ```
 */
export function generateLocaleEntry(
  translationKey: string,
  languageCodes: string[]
): ILocalesConfiguration {
  const result: ILocalesConfiguration = {};

  for (const localeCode of languageCodes) {
    if (!isSafeName(localeCode)) continue;
    result[localeCode as TLanguageCode] = withEmptyText({}, translationKey);
  }

  return result;
}

/**
 * Result of {@link mergeLocaleEntryWithSkipped}.
 */
export interface MergeLocaleEntryResult {
  /** New configuration with the key merged in (the input is never mutated) */
  readonly config: ILocalesConfiguration;
  /**
   * Locale codes that were left untouched because their entry is a `{ "$ref": "..." }`
   * pointer. The key must be added to the referenced file instead.
   */
  readonly skipped: string[];
  /**
   * True when the translation key is not a safe key path (empty segment, `__proto__`,
   * `constructor` or `prototype`). Nothing is written in that case.
   */
  readonly invalidKey: boolean;
  /**
   * Language codes that were ignored because they cannot be used as an object key
   * (`__proto__`, `constructor`, `prototype` or empty).
   */
  readonly invalidLanguageCodes: string[];
}

/**
 * Whether a locale entry is a `{ "$ref": "..." }` pointer to an external file.
 */
function isLocaleRef(localeData: unknown): boolean {
  return typeof localeData === 'object' && localeData !== null && '$ref' in localeData;
}

/**
 * Merge a new translation key into an existing ILocalesConfiguration.
 *
 * Deeply merges the new key into each locale, preserving existing translations.
 * If a locale doesn't exist, it creates it with the new key. Locales whose entry is a
 * `$ref` pointer are left exactly as they are (the reference is never overwritten) and
 * reported in `skipped`.
 *
 * @param existing - Existing locale configuration (not mutated)
 * @param translationKey - Dot-notation translation key to add
 * @param languageCodes - Language codes to add the key to
 * Language codes that are not safe object keys (`__proto__`, `constructor`, `prototype`) are
 * ignored and reported in `invalidLanguageCodes`.
 *
 * @returns The merged configuration plus the locale codes skipped because they are `$ref`s
 */
export function mergeLocaleEntryWithSkipped(
  existing: ILocalesConfiguration,
  translationKey: string,
  languageCodes: string[]
): MergeLocaleEntryResult {
  // Deep clone the existing configuration
  const result: ILocalesConfiguration = JSON.parse(JSON.stringify(existing));
  const skipped: string[] = [];
  const invalidLanguageCodes: string[] = [];

  if (!isSafeTranslationKey(translationKey)) {
    return { config: result, skipped, invalidKey: true, invalidLanguageCodes };
  }

  for (const localeCode of languageCodes) {
    if (!isSafeName(localeCode)) {
      invalidLanguageCodes.push(localeCode);
      continue;
    }
    const code = localeCode as TLanguageCode;
    // Own properties only: an inherited member is never a locale entry
    const localeData = Object.keys(result).includes(code) ? result[code] : undefined;

    if (isLocaleRef(localeData)) {
      // Can't merge into a reference; keep the pointer intact.
      skipped.push(localeCode);
      continue;
    }

    result[code] = withEmptyText(
      localeData && typeof localeData === 'object' ? (localeData as TLocaleData) : {},
      translationKey
    );
  }

  return { config: result, skipped, invalidKey: false, invalidLanguageCodes };
}

/**
 * Merge a new translation key into an existing ILocalesConfiguration.
 *
 * Same as {@link mergeLocaleEntryWithSkipped} but returns only the configuration.
 * `$ref` locale entries are preserved unchanged; use {@link mergeLocaleEntryWithSkipped}
 * to learn which locales were skipped.
 *
 * @param existing - Existing locale configuration (not mutated)
 * @param translationKey - Dot-notation translation key to add
 * @param languageCodes - Language codes to add the key to
 * @returns New ILocalesConfiguration with the key merged in
 *
 * @example
 * ```typescript
 * const existing = {
 *   "en-US": { "nav": { "home": "Home" } }
 * };
 * const result = mergeLocaleEntry(existing, 'nav.about', ['en-US', 'nl-NL']);
 * // Result:
 * // {
 * //   "en-US": { "nav": { "home": "Home", "about": "" } },
 * //   "nl-NL": { "nav": { "about": "" } }
 * // }
 * ```
 */
export function mergeLocaleEntry(
  existing: ILocalesConfiguration,
  translationKey: string,
  languageCodes: string[]
): ILocalesConfiguration {
  return mergeLocaleEntryWithSkipped(existing, translationKey, languageCodes).config;
}
