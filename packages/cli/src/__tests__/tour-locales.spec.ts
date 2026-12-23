/**
 * The texts of the tour (examples/eligian-tour): locales.json has the same keys in every language
 * of the `languages` block, each key is shown by a `LabelController` of tour.eligian (or read by
 * host.js), and the English that stands in layout.html before the engine runs is the English of
 * locales.json. A narration line or a callout chip without a label would stay empty.
 */
import * as fs from 'node:fs';
import * as path from 'node:path';
import { JSDOM } from 'jsdom';
import { describe, expect, it } from 'vitest';

const TOUR = path.resolve(__dirname, '..', '..', '..', '..', 'examples', 'eligian-tour');
const read = (file: string) => fs.readFileSync(path.join(TOUR, file), 'utf8');

type Texts = { [key: string]: string | Texts };

/** The texts of one language under their dot-notation keys */
function flatten(texts: Texts, prefix = ''): Map<string, string> {
  const flat = new Map<string, string>();
  for (const [key, value] of Object.entries(texts)) {
    if (typeof value === 'string') flat.set(prefix + key, value);
    else for (const [inner, text] of flatten(value, `${prefix}${key}.`)) flat.set(inner, text);
  }
  return flat;
}

const program = read('tour.eligian');
const languages = new Map(
  Object.entries(JSON.parse(read('locales.json')) as Record<string, Texts>).map(
    ([code, texts]) => [code, flatten(texts)] as const
  )
);
const english = languages.get('en-US') ?? new Map<string, string>();
const document = new JSDOM(read('layout.html')).window.document;

/** Every `with "<selector>" { addController("LabelController", "<key>"[, "<attribute>"]) }` */
const labels = [
  ...program.matchAll(
    /with "([^"]+)" \{ addController\("LabelController", "([^"]+)"(?:, "([^"]+)")?\) \}/g
  ),
].map(([, selector, key, attribute]) => ({ selector, key, attribute }));

describe('the texts of the tour', () => {
  it('are there in every language of the languages block', () => {
    const block = program.match(/^languages \{([\s\S]*?)^\}/m)?.[1] ?? '';
    const codes = [...block.matchAll(/"([a-z]{2}-[A-Z]{2})"/g)].map(match => match[1]);
    expect([...languages.keys()].sort()).toEqual([...codes].sort());
    for (const [code, texts] of languages) {
      expect([...texts.keys()].sort(), code).toEqual([...english.keys()].sort());
      expect(
        [...texts].filter(([, text]) => text.trim() === '').map(([key]) => key),
        code
      ).toEqual([]);
    }
  });

  it('are all shown', () => {
    const elsewhere = program + read('host.js');
    const shown = new Set(labels.map(({ key }) => key));
    const unused = [...english.keys()].filter(key => !shown.has(key) && !elsewhere.includes(key));
    expect(unused).toEqual([]);
  });

  it('are the English of layout.html, where that has a text', () => {
    expect(labels.length).toBeGreaterThan(0);
    for (const { selector, key, attribute } of labels) {
      const elements = [...document.querySelectorAll(selector)];
      expect(elements.length, selector).toBeGreaterThan(0);
      for (const element of elements) {
        const text = attribute ? element.getAttribute(attribute) : element.textContent;
        if (text) expect(text, selector).toBe(english.get(key));
      }
    }
  });

  it('fill every narration line and every callout chip', () => {
    const labelled = new Set(labels.map(({ selector }) => selector));
    const empty = [...document.querySelectorAll('.say, .callout')]
      .map(element => `#${element.id}`)
      .filter(selector => !labelled.has(selector));
    expect(empty).toEqual([]);
  });
});

describe('the mock editor of chapter 7', () => {
  it('shows lines of tour.eligian at their real numbers', () => {
    const source = program.replace(/\r\n/g, '\n').split('\n');
    const shown = [...document.querySelectorAll('#c6-fx-editor .ide-line')].map(line => {
      const number = line.querySelector('.ide-gutter')?.textContent ?? '';
      return { number, text: (line.textContent ?? '').slice(number.length) };
    });
    expect(shown.length).toBeGreaterThan(0);
    for (const { number, text } of shown) expect(text, number).toBe(source[Number(number) - 1]);

    const reference = [...document.querySelectorAll('#c6-fx-nav .ide-palette-item')].find(item =>
      item.textContent?.includes('spotlight(')
    );
    const [, number, call] = reference?.textContent?.match(/(\d+)\s+(spotlight\(.*\))/) ?? [];
    expect(source[Number(number) - 1]?.trim()).toBe(call);
  });
});
