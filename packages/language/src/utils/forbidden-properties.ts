import { isPropertyChain } from 'eligius/metadata';

/** Eligius refuses to read or write a property with one of these names */
const FORBIDDEN: ReadonlySet<string> = new Set(['__proto__', 'constructor', 'prototype']);

export const isForbiddenProperty = (name: string): boolean => FORBIDDEN.has(name);

/** The name in `names` that Eligius refuses */
export const forbiddenIn = (names: readonly string[]): string | undefined =>
  names.find(isForbiddenProperty);

/** The same for a text that is a property chain, such as `"$globaldata.a.b"` */
export const forbiddenInText = (text: string): string | undefined =>
  isPropertyChain(text) ? forbiddenIn(text.split('.').slice(1)) : undefined;
