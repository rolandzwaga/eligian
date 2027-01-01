/** The tree of translation keys that the locale editor shows of a configuration. */

import { isLocaleReference } from '@eligian/shared-utils';
import { isTextGroup, type LocaleTexts } from '@eligian/shared-utils/translation-keys';
import type { ILocalesConfiguration } from 'eligius';
import type { KeyTreeNode } from './types.js';

type TextsOfLocale = readonly [locale: string, texts: LocaleTexts];

/** Whether a locale, or a part of one, has its texts here and not in another file (`$ref`). */
export const hasOwnTexts = (value: unknown): value is LocaleTexts =>
  isTextGroup(value) && !isLocaleReference(value);

const localesWithTexts = (config: ILocalesConfiguration): TextsOfLocale[] =>
  Object.entries(config).flatMap(([locale, texts]) =>
    hasOwnTexts(texts) ? [[locale, texts] as const] : []
  );

/** The locales that have their texts in this file. */
export const extractLocales = (config: ILocalesConfiguration): string[] =>
  localesWithTexts(config).map(([locale]) => locale);

/** The keys of all locales together. A text that is `null` is one that is still to be written. */
export const buildKeyTree = (config: ILocalesConfiguration): KeyTreeNode[] =>
  nodesOf(localesWithTexts(config), '');

function nodesOf(locales: readonly TextsOfLocale[], prefix: string): KeyTreeNode[] {
  const names = [...new Set(locales.flatMap(([, texts]) => Object.keys(texts)))];
  return names
    .sort((a, b) => a.localeCompare(b))
    .flatMap((name): KeyTreeNode[] => {
      const fullKey = `${prefix}${name}`;
      const values = locales
        .filter(([, texts]) => Object.keys(texts).includes(name))
        .map(([locale, texts]) => [locale, texts[name]] as const);
      const children = nodesOf(
        values.filter((value): value is TextsOfLocale => hasOwnTexts(value[1])),
        `${fullKey}.`
      );
      if (children.length > 0) return [{ name, fullKey, isLeaf: false, children }];
      if (!values.some(([, value]) => typeof value === 'string' || value === null)) return [];
      const translations = Object.fromEntries(
        values.filter((value): value is [string, string] => typeof value[1] === 'string')
      );
      return [{ name, fullKey, isLeaf: true, children: [], translations }];
    });
}
