/**
 * Locale Editor Utilities
 *
 * Pure utility functions for LocaleEditorProvider operations.
 * All functions are immutable - they return new objects rather than mutating.
 */

import { parseJsonFile } from '@eligian/shared-utils';
import {
  findBlockingKey,
  findUnsafeKeySegment,
  getTranslation,
  isSafeName,
  isSafeTranslationKey,
  withoutTranslation,
  withTranslation,
} from '@eligian/shared-utils/translation-keys';
import type { ILocalesConfiguration, TLocaleData, TLocaleEntry } from 'eligius';
import { buildKeyTree, extractLocales } from './key-tree-builder.js';
import type { KeyTreeNode, SerializableKeyTreeNode, TLanguageCode } from './types.js';

/**
 * Type helper to safely index ILocalesConfiguration with string keys.
 * ILocalesConfiguration uses TLanguageCode (template literal) as keys,
 * but we often need to iterate with plain strings.
 */
type IndexableLocales = Record<string, TLocaleEntry>;

/**
 * Result of parsing ILocalesConfiguration from JSON.
 */
interface ParseResult {
  success: boolean;
  config?: ILocalesConfiguration;
  error?: string;
}

/**
 * Parse JSON text into ILocalesConfiguration.
 * Validates that the JSON is a valid locale configuration object.
 *
 * @param text - Raw JSON text
 * @returns Parse result with config or error
 */
export function parseLocalesConfiguration(text: string): ParseResult {
  try {
    const parsed = parseJsonFile(text);

    if (Array.isArray(parsed)) {
      return {
        success: false,
        error:
          'This is a list of label groups, an old format that is no longer supported. A locales file is an object with an entry per locale: { "en-US": { "title": "Hello" } }',
      };
    }

    // Must be an object (not null or a primitive)
    if (typeof parsed !== 'object' || parsed === null) {
      return {
        success: false,
        error: 'Locale configuration must be an object',
      };
    }

    return {
      success: true,
      config: parsed as ILocalesConfiguration,
    };
  } catch (error) {
    return {
      success: false,
      error: `Invalid JSON: ${error instanceof Error ? error.message : 'Unknown error'}`,
    };
  }
}

/**
 * Convert KeyTreeNode[] to SerializableKeyTreeNode[] for webview messaging.
 * Converts Map to Record for JSON serialization.
 *
 * @param tree - KeyTreeNode array with Map translations
 * @returns SerializableKeyTreeNode array with Record translations
 */
export function keyTreeToSerializable(tree: KeyTreeNode[]): SerializableKeyTreeNode[] {
  return tree.map(node => ({
    name: node.name,
    fullKey: node.fullKey,
    isLeaf: node.isLeaf,
    children: keyTreeToSerializable(node.children),
    translations: node.translations ? Object.fromEntries(node.translations) : undefined,
  }));
}

/**
 * What the webview shows of a configuration: its locales and its key tree.
 */
export function editorContent(config: ILocalesConfiguration): {
  locales: string[];
  keyTree: SerializableKeyTreeNode[];
} {
  return {
    locales: extractLocales(config),
    keyTree: keyTreeToSerializable(buildKeyTree(config)),
  };
}

/**
 * Convert SerializableKeyTreeNode[] back to KeyTreeNode[].
 * Converts Record to Map for internal use.
 *
 * @param serializable - SerializableKeyTreeNode array with Record translations
 * @returns KeyTreeNode array with Map translations
 */
export function serializableToKeyTree(serializable: SerializableKeyTreeNode[]): KeyTreeNode[] {
  return serializable.map(node => ({
    name: node.name,
    fullKey: node.fullKey,
    isLeaf: node.isLeaf,
    children: serializableToKeyTree(node.children),
    translations: node.translations
      ? new Map(Object.entries(node.translations) as [TLanguageCode, string][])
      : undefined,
  }));
}

export { findUnsafeKeySegment };

/** Whether a locale has its texts here, and not in another file (`$ref`). */
const hasOwnTexts = (entry: TLocaleEntry | undefined): entry is TLocaleData =>
  typeof entry === 'object' && entry !== null && !('$ref' in entry);

/** `config` with `change` made to every locale that has its texts here. */
const mapLocales = (
  config: ILocalesConfiguration,
  change: (texts: TLocaleData) => TLocaleData
): ILocalesConfiguration =>
  Object.fromEntries(
    Object.entries(config as IndexableLocales).map(([locale, entry]) => [
      locale,
      hasOwnTexts(entry) ? change(entry) : entry,
    ])
  );

/**
 * Detect whether adding or updating `key` would require turning an existing
 * leaf translation into an intermediate object (e.g. adding `nav.home.title`
 * while `nav.home` is a translation string).
 *
 * @param config - Configuration to inspect
 * @param key - Dot-notation translation key
 * @param locale - Restrict the check to one locale (defaults to all locales)
 * @returns Dot-notation path of the existing leaf that blocks the key, if any
 */
export function findKeyConflict(
  config: ILocalesConfiguration,
  key: string,
  locale?: string
): string | undefined {
  if (findUnsafeKeySegment(key) !== undefined) return undefined;
  const locales = config as unknown as IndexableLocales;
  const names = locale === undefined ? Object.keys(locales) : [locale];

  for (const name of names) {
    const entry = locales[name];
    const blocker = hasOwnTexts(entry) ? findBlockingKey(entry, key) : undefined;
    if (blocker !== undefined) return blocker;
  }

  return undefined;
}

/**
 * Update a translation value in the configuration.
 * Creates the locale and path if they don't exist.
 *
 * @param config - Original configuration
 * @param key - Dot-notation translation key
 * @param locale - Locale code
 * @param value - New translation value
 * @returns New configuration with updated value
 */
export function updateTranslationInConfig(
  config: ILocalesConfiguration,
  key: string,
  locale: string,
  value: string
): ILocalesConfiguration {
  if (!isSafeName(locale)) return config;
  const entry = (config as IndexableLocales)[locale];
  // A text that is in the way is never replaced by a group: withTranslation leaves it as it is
  return {
    ...config,
    [locale]: withTranslation(hasOwnTexts(entry) ? entry : {}, key, value),
  };
}

/**
 * Add a new key to all locales with empty string value.
 * Does not overwrite existing keys.
 *
 * @param config - Original configuration
 * @param key - Dot-notation translation key to add
 * @returns New configuration with added key
 */
export function addKeyToConfig(config: ILocalesConfiguration, key: string): ILocalesConfiguration {
  // All-or-nothing: a locale with a text on the way to the new key would not get it
  if (findKeyConflict(config, key) !== undefined) return config;
  return mapLocales(config, texts =>
    getTranslation(texts, key) === undefined ? withTranslation(texts, key, '') : texts
  );
}

/**
 * Delete a key from all locales.
 * Cleans up empty parent objects.
 *
 * @param config - Original configuration
 * @param key - Dot-notation translation key to delete
 * @returns New configuration with key deleted
 */
export function deleteKeyFromConfig(
  config: ILocalesConfiguration,
  key: string
): ILocalesConfiguration {
  return mapLocales(config, texts => withoutTranslation(texts, key));
}

/**
 * Rename a key in all locales, preserving translation values.
 *
 * @param config - Original configuration
 * @param oldKey - Original dot-notation key
 * @param newKey - New dot-notation key
 * @returns New configuration with key renamed
 */
export function renameKeyInConfig(
  config: ILocalesConfiguration,
  oldKey: string,
  newKey: string
): ILocalesConfiguration {
  // All-or-nothing: a value cannot move under a text, nor to a name that cannot be written
  if (!isSafeTranslationKey(newKey) || findKeyConflict(config, newKey) !== undefined) return config;
  return mapLocales(config, texts => {
    // A text, or a group with all that is in it
    const value = getTranslation(texts, oldKey);
    return value === undefined
      ? texts
      : withTranslation(withoutTranslation(texts, oldKey), newKey, value);
  });
}
