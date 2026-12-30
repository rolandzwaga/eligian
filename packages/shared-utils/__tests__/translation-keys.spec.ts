import { describe, expect, it } from 'vitest';
import {
  findBlockingKey,
  getTranslation,
  isSafeTranslationKey,
  withoutTranslation,
  withTranslation,
} from '../src/translation-keys.js';

const texts = { nav: { home: 'Home', menu: { open: 'Open' } }, title: 'Hi', none: null };

describe('translation keys', () => {
  it('reads a text and a group, and nothing that is inherited or under a text', () => {
    expect(getTranslation(texts, 'nav.menu.open')).toBe('Open');
    expect(getTranslation(texts, 'nav.menu')).toEqual({ open: 'Open' });
    for (const key of ['nav.x', 'title.length', 'toString', 'nav.constructor', '']) {
      expect(getTranslation(texts, key)).toBeUndefined();
    }
  });

  it('writes a text with the groups it needs, and keeps the order and the original', () => {
    const before = JSON.stringify(texts);
    expect(withTranslation(texts, 'nav.home', 'Thuis').nav.home).toBe('Thuis');
    expect(JSON.stringify(withTranslation(texts, 'nav.home', 'Home'))).toBe(before);
    expect(withTranslation({}, 'a.b.c', 'x')).toEqual({ a: { b: { c: 'x' } } });
    expect(withTranslation(texts, 'none.a', 'x').none).toEqual({ a: 'x' });
    expect(withTranslation({}, 'toString.a', 'x')).toEqual({ toString: { a: 'x' } });
    expect(JSON.stringify(texts)).toBe(before);
  });

  it('puts nothing under a text', () => {
    expect(findBlockingKey(texts, 'nav.home.title')).toBe('nav.home');
    expect(findBlockingKey(texts, 'nav.about')).toBeUndefined();
    expect(withTranslation(texts, 'nav.home.title', 'x')).toBe(texts);
  });

  it('refuses reserved names and empty parts', () => {
    for (const key of ['', 'a..b', '.a', 'a.', '__proto__.x', 'a.constructor', 'prototype']) {
      expect(isSafeTranslationKey(key)).toBe(false);
      expect(withTranslation(texts, key, 'x')).toBe(texts);
    }
    expect(({} as { x?: string }).x).toBeUndefined();
  });

  it('removes a text or a group, and the groups that are empty then', () => {
    expect(withoutTranslation(texts, 'nav.menu.open').nav).toEqual({ home: 'Home' });
    expect(withoutTranslation({ a: { b: { c: 'x' } }, d: 'y' }, 'a.b.c')).toEqual({ d: 'y' });
    expect(withoutTranslation(texts, 'nav')).not.toHaveProperty('nav');
    expect(withoutTranslation(texts, 'nope.x')).toBe(texts);
  });
});
