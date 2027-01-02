/**
 * The elements that a selector can match while a program plays (spec 071): those of the layout, and
 * what the program itself puts in the page. Of the second only the texts are known: a name that is
 * in one of them, whole or in part, can be on an element that does not exist yet.
 */
import selectorParser, { type Node } from 'postcss-selector-parser';
import { subjectNodes } from '../css/selector-parser.js';
import { mentionOf, SET_BY_ELIGIUS } from '../utils/mentions.js';
import { type Element, type Markup, matches } from './markup.js';

/** What the program says, apart from its selectors: its strings, and the files that it reaches */
export type Texts = () => readonly string[];

export interface PageElements {
  readonly layout: Markup;
  /**
   * The elements that the selector matches, and maybe more; undefined when it can match something
   * that is not in the layout, or nothing that is.
   */
  elementsOf(selector: string): readonly Element[] | undefined;
  /** Whether the program itself can put an element with this id, class or attribute in the page */
  canCreate(name: string): boolean;
}

/** What a part of a selector asks for that an element of the layout has from the start */
const NAMES: ReadonlySet<string> = new Set(['tag', 'id', 'class']);

const textOf = (nodes: readonly Node[]): string => nodes.map(String).join('').trim();

export function pageElements(layout: Markup, texts: Texts): PageElements {
  let read: readonly string[] | undefined;
  const known = new Map<string, boolean>();
  const canCreate = (name: string): boolean => {
    const before = known.get(name);
    if (before !== undefined) return before;
    read ??= texts();
    const mention = mentionOf(name);
    const found = SET_BY_ELIGIUS.has(name) || read.some(text => mention.test(text));
    known.set(name, found);
    return found;
  };

  /** One selector of a list, by the element that it ends at */
  const matched = (subject: readonly Node[]): readonly Element[] | undefined => {
    const names = subject.filter(({ type }) => NAMES.has(type));
    // A class that the program sets says nothing of the layout
    const fixed = names.filter(({ value }) => value !== undefined && !canCreate(value));
    if (fixed.length === 0) return undefined;
    const selector = textOf(fixed);
    const elements = layout.elements.filter(element => matches(layout, element, selector));
    return elements.length > 0 ? elements : undefined;
  };

  return {
    layout,
    canCreate,
    elementsOf: selector => {
      try {
        const found = selectorParser().astSync(selector).nodes.map(subjectNodes).map(matched);
        return found.every(elements => elements !== undefined) ? found.flat() : undefined;
      } catch {
        return undefined;
      }
    },
  };
}
