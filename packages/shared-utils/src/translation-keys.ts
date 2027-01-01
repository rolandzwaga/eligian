/**
 * Reading and writing the texts of one locale by a dotted translation key: `nav.home` is `home` in
 * `nav` of `{ "nav": { "home": "Home" } }`. The quick fixes and the locale editor use these.
 *
 * Nothing is changed in place. A name that is on every object (`toString`) is a key like any
 * other, but `__proto__`, `prototype` and `constructor` are never a part of one.
 *
 * Imported as `@eligian/shared-utils/translation-keys`: keep this module free of Node, for the
 * webview of the locale editor.
 */

/** The texts of a locale: a text, or a group of them, per name. */
export type LocaleTexts = { readonly [name: string]: unknown };

const UNSAFE_NAMES: ReadonlySet<string> = new Set(['__proto__', 'prototype', 'constructor']);

/** Whether `name` can be the name of a property without reaching a prototype. */
export const isSafeName = (name: string): boolean => name !== '' && !UNSAFE_NAMES.has(name);

/** The first part of `key` that is a reserved name (`__proto__`, …). */
export const findUnsafeKeySegment = (key: string): string | undefined =>
  key.split('.').find(segment => UNSAFE_NAMES.has(segment));

/** Whether every part of `key` is there and none is a reserved name. */
export const isSafeTranslationKey = (key: string): boolean => key.split('.').every(isSafeName);

/** What the locale editor accepts for one part of a key that is typed there. */
export const isTranslationKeySegment = (segment: string): boolean =>
  /^[a-zA-Z0-9_-]+$/.test(segment);

/** Whether `value` is a group of texts: an object, and not a list or null. */
export const isTextGroup = (value: unknown): value is LocaleTexts =>
  typeof value === 'object' && value !== null && !Array.isArray(value);

const own = (data: LocaleTexts, name: string): unknown =>
  Object.getOwnPropertyDescriptor(data, name)?.value;

/** The text or the group at `key`; undefined when there is none. */
export function getTranslation(data: LocaleTexts, key: string): unknown {
  return key
    .split('.')
    .reduce<unknown>(
      (current, name) =>
        isTextGroup(current) && isSafeName(name) ? own(current, name) : undefined,
      data
    );
}

/** The part of `key` that is a text already, so that nothing can be put under it. */
export function findBlockingKey(data: LocaleTexts, key: string): string | undefined {
  const names = key.split('.');
  return names
    .slice(0, -1)
    .map((_, i) => names.slice(0, i + 1).join('.'))
    .find(group => {
      const value = getTranslation(data, group);
      return value !== undefined && value !== null && !isTextGroup(value);
    });
}

/**
 * `data` with `value` at `key`, and the groups on the way to it. `data` itself when the key is not
 * safe, or when a part of it is a text, which would be lost.
 */
export function withTranslation<T extends LocaleTexts>(data: T, key: string, value: unknown): T {
  if (!isSafeTranslationKey(key) || findBlockingKey(data, key) !== undefined) return data;
  const put = (group: LocaleTexts, [name, ...rest]: string[]): LocaleTexts => {
    if (rest.length === 0) return { ...group, [name]: value };
    const next = own(group, name);
    return { ...group, [name]: put(isTextGroup(next) ? next : {}, rest) };
  };
  return put(data, key.split('.')) as T;
}

/** `data` without what is at `key`, and without the groups that this leaves empty. */
export function withoutTranslation<T extends LocaleTexts>(data: T, key: string): T {
  if (getTranslation(data, key) === undefined) return data;
  const drop = (group: LocaleTexts, [name, ...rest]: string[]): LocaleTexts => {
    const { [name]: value, ...others } = group;
    if (rest.length === 0) return others;
    const left = drop(value as LocaleTexts, rest);
    return Object.keys(left).length === 0 ? others : { ...group, [name]: left };
  };
  return drop(data, key.split('.')) as T;
}
