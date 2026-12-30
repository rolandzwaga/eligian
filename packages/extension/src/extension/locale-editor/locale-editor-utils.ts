/**
 * Locale Editor Utilities
 *
 * Pure utility functions for LocaleEditorProvider operations.
 * All functions are immutable - they return new objects rather than mutating.
 */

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
    const parsed = JSON.parse(text);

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

/**
 * Deep clone an ILocalesConfiguration.
 */
function cloneConfig(config: ILocalesConfiguration): ILocalesConfiguration {
  return JSON.parse(JSON.stringify(config));
}

/**
 * Path segments that would reach `Object.prototype` (or a constructor) when used as
 * a plain property name. User-typed keys are split on '.' and walked with bracket
 * access, so these must never be traversed or assigned (prototype pollution).
 */
const UNSAFE_SEGMENTS: ReadonlySet<string> = new Set(['__proto__', 'prototype', 'constructor']);

/**
 * Find the first segment of a dot-notation key that is unsafe to use as a property
 * name (`__proto__`, `prototype`, `constructor`).
 *
 * @returns The offending segment, or undefined when every segment is safe
 */
export function findUnsafeKeySegment(key: string): string | undefined {
  return key.split('.').find(segment => UNSAFE_SEGMENTS.has(segment));
}

/** Own-property test (`Object.hasOwn` is not in this project's lib target). */
function hasOwn(data: object, segment: string): boolean {
  return Object.getOwnPropertyDescriptor(data, segment) !== undefined;
}

/**
 * Own-property lookup that never reaches the prototype chain.
 */
function getOwn(data: object, segment: string): unknown {
  return hasOwn(data, segment) ? (data as Record<string, unknown>)[segment] : undefined;
}

/**
 * Get value at a dot-notation path in locale data.
 */
function getAtPath(data: TLocaleData, path: string[]): string | TLocaleData | undefined {
  let current: TLocaleData | string = data;

  for (const segment of path) {
    if (typeof current === 'string' || typeof current === 'function' || current === undefined) {
      return undefined;
    }
    if (current === null || UNSAFE_SEGMENTS.has(segment)) return undefined;
    const next = getOwn(current, segment) as TLocaleData | string | undefined;
    // Skip function values (parameterized translations)
    if (typeof next === 'function') return undefined;
    current = next as TLocaleData | string;
  }

  return current;
}

/**
 * Find the first intermediate segment of `path` that is already a leaf value
 * (string, function, array or other non-branch value). Setting anything beneath
 * such a segment would destroy the existing translation.
 *
 * @returns Dot-notation path of the blocking leaf, or undefined when the path is free
 */
function findBlockingLeaf(data: TLocaleData, path: string[]): string | undefined {
  let current: TLocaleData = data;

  for (let i = 0; i < path.length - 1; i++) {
    const next = getOwn(current, path[i]);
    if (next === undefined) return undefined; // Rest of the path can be created freely
    if (typeof next !== 'object' || next === null || Array.isArray(next)) {
      return path.slice(0, i + 1).join('.');
    }
    current = next as TLocaleData;
  }

  return undefined;
}

/**
 * Set value at a dot-notation path in locale data.
 * Creates intermediate objects as needed. Never replaces an existing leaf
 * translation with an intermediate object.
 *
 * @returns false (leaving data untouched) when an intermediate segment is an existing leaf
 */
function setAtPath(data: TLocaleData, path: string[], value: string | TLocaleData): boolean {
  if (path.some(segment => UNSAFE_SEGMENTS.has(segment))) {
    return false;
  }
  if (findBlockingLeaf(data, path) !== undefined) {
    return false;
  }

  let current: TLocaleData = data;

  for (let i = 0; i < path.length - 1; i++) {
    const segment = path[i];
    const next = getOwn(current, segment);
    if (typeof next !== 'object' || next === null) {
      current[segment] = {};
    }
    current = current[segment] as TLocaleData;
  }

  current[path[path.length - 1]] = value;
  return true;
}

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
  const path = key.split('.');
  if (path.some(segment => UNSAFE_SEGMENTS.has(segment))) return undefined;
  const locales = config as unknown as IndexableLocales;
  const names = locale === undefined ? Object.keys(locales) : [locale];

  for (const name of names) {
    const entry = locales[name];
    if (typeof entry !== 'object' || entry === null || '$ref' in entry) continue;
    const blocker = findBlockingLeaf(entry as TLocaleData, path);
    if (blocker !== undefined) return blocker;
  }

  return undefined;
}

/**
 * Delete value at a dot-notation path in locale data.
 * Cleans up empty parent objects.
 */
function deleteAtPath(data: TLocaleData, path: string[]): boolean {
  if (path.length === 0 || path.some(segment => UNSAFE_SEGMENTS.has(segment))) return false;

  if (path.length === 1) {
    if (hasOwn(data, path[0])) {
      delete data[path[0]];
      return true;
    }
    return false;
  }

  // Navigate to parent
  const parentPath = path.slice(0, -1);
  const key = path[path.length - 1];
  let current: TLocaleData = data;

  for (const segment of parentPath) {
    const next = getOwn(current, segment);
    if (typeof next !== 'object' || next === null) {
      return false;
    }
    current = next as TLocaleData;
  }

  if (!hasOwn(current, key)) {
    return false;
  }

  delete current[key];

  // Clean up empty parent objects (recursive)
  cleanEmptyParents(data, parentPath);

  return true;
}

/**
 * Recursively clean up empty parent objects.
 */
function cleanEmptyParents(data: TLocaleData, path: string[]): void {
  if (path.length === 0) return;

  let current: TLocaleData = data;
  const parents: { obj: TLocaleData; key: string }[] = [];

  for (const segment of path) {
    if (typeof getOwn(current, segment) !== 'object') return;
    parents.push({ obj: current, key: segment });
    current = current[segment] as TLocaleData;
  }

  // Check from deepest to shallowest
  for (let i = parents.length - 1; i >= 0; i--) {
    const { obj, key } = parents[i];
    const child = obj[key];
    if (typeof child === 'object' && Object.keys(child).length === 0) {
      delete obj[key];
    } else {
      break; // Stop if we hit a non-empty object
    }
  }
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
  const result = cloneConfig(config) as IndexableLocales;
  const path = key.split('.');

  // Refuse keys/locales that would reach Object.prototype (prototype pollution)
  if (UNSAFE_SEGMENTS.has(locale) || findUnsafeKeySegment(key) !== undefined) {
    return result as ILocalesConfiguration;
  }

  // Ensure locale exists
  if (!result[locale] || typeof result[locale] !== 'object' || '$ref' in result[locale]) {
    result[locale] = {};
  }

  // Never destroy an existing leaf translation by nesting a key beneath it
  // (setAtPath refuses and leaves the data untouched in that case).
  setAtPath(result[locale] as TLocaleData, path, value);

  return result as ILocalesConfiguration;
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
  const result = cloneConfig(config) as IndexableLocales;
  const path = key.split('.');

  if (findUnsafeKeySegment(key) !== undefined) {
    return result as ILocalesConfiguration;
  }

  // All-or-nothing: if any locale holds a leaf translation on the way to the new
  // key, adding it would replace that translation, so leave every locale untouched.
  if (findKeyConflict(config, key) !== undefined) {
    return result as ILocalesConfiguration;
  }

  for (const locale of Object.keys(result)) {
    const entry = result[locale];
    if (typeof entry !== 'object' || '$ref' in entry) continue;

    // Check if key already exists
    const existing = getAtPath(entry as TLocaleData, path);
    if (existing === undefined) {
      setAtPath(entry as TLocaleData, path, '');
    }
  }

  return result as ILocalesConfiguration;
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
  const result = cloneConfig(config) as IndexableLocales;
  const path = key.split('.');

  for (const locale of Object.keys(result)) {
    const entry = result[locale];
    if (typeof entry !== 'object' || '$ref' in entry) continue;

    deleteAtPath(entry as TLocaleData, path);
  }

  return result as ILocalesConfiguration;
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
  const result = cloneConfig(config) as IndexableLocales;
  const oldPath = oldKey.split('.');
  const newPath = newKey.split('.');

  if (findUnsafeKeySegment(oldKey) !== undefined || findUnsafeKeySegment(newKey) !== undefined) {
    return result as ILocalesConfiguration;
  }

  // All-or-nothing: moving a value beneath an existing leaf would destroy that
  // translation (and, since the old key is deleted first, the moved one too).
  if (findKeyConflict(config, newKey) !== undefined) {
    return result as ILocalesConfiguration;
  }

  for (const locale of Object.keys(result)) {
    const entry = result[locale];
    if (typeof entry !== 'object' || '$ref' in entry) continue;

    const data = entry as TLocaleData;
    const value = getAtPath(data, oldPath);

    // getAtPath already returns undefined for function (parameterized) values,
    // so any defined value here is either a string leaf or a branch object.
    // Both must be renamed — previously only string leaves were moved, which
    // silently dropped renames of intermediate (branch) keys.
    if (value !== undefined) {
      // Delete old key
      deleteAtPath(data, oldPath);
      // Set at new key (string leaf or nested branch object)
      setAtPath(data, newPath, value);
    }
  }

  return result as ILocalesConfiguration;
}
