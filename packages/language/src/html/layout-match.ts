/**
 * Whether a selector can match an element while a program plays (spec 072, phase 5). Whatever the
 * program can change is left out of the selector first, so that what stays is about the layout.
 */
import selectorParser, { type Node, type Selector } from 'postcss-selector-parser';
import { type Markup, matches } from './markup.js';

/** What a program does with the elements of its page */
export interface PageChanges {
  /** It can put other elements in it */
  readonly adds: boolean;
  readonly moves: boolean;
  readonly removes: boolean;
}

/** The elements of its controllers and of a video or audio timeline */
const MADE_BY_ELIGIUS: ReadonlySet<string> = new Set([
  ...['a', 'audio', 'canvas', 'li', 'source', 'svg', 'track', 'ul', 'video'],
]);

/** Attributes that the engine, its controllers or the browser set */
const SET_WHILE_PLAYING =
  /^(?:aria-.*|data-state|role|tabindex|lang|href|class|style|hidden|disabled|checked|selected|open|value)$/;

/** They are about the place of an element among the others */
const STRUCTURE =
  /^:(?:(?:first|last|only)-(?:child|of-type)|nth-(?:last-)?(?:child|of-type)|empty)$/;

const PAGE = /^(?:html|body)$/i;
const OUTSIDE = /^(?:html|body|head|:root)$/i;

interface Compound {
  readonly nodes: readonly Node[];
  /** What is between it and the one before it */
  readonly combinator: string;
}

function compoundsOf(selector: Selector): readonly Compound[] {
  const compounds: { nodes: Node[]; combinator: string }[] = [{ nodes: [], combinator: '' }];
  for (const node of selector.nodes) {
    if (node.type === 'combinator') {
      compounds.push({ nodes: [], combinator: node.value.trim() || ' ' });
    } else if (node.type !== 'comment') compounds[compounds.length - 1].nodes.push(node);
  }
  return compounds;
}

const isOutside = ({ nodes }: Compound): boolean =>
  nodes.some(node => OUTSIDE.test(String(node).trim()));

/** `li:eq(2)`, which jQuery reads: the number */
function positionOf(nodes: readonly Node[]): number | undefined {
  const last = nodes[nodes.length - 1];
  const [, index] = (last && /^:eq\((\d+)\)$/.exec(String(last).trim())) ?? [];
  return index === undefined ? undefined : Number(index);
}

/**
 * Whether no element can match any selector of the list `text`, which is searched inside the
 * element that has the layout. `canCreate`: the program can give an element this name.
 */
export function matchesNothing(
  text: string,
  layout: Markup,
  changes: PageChanges,
  canCreate: (name: string) => boolean
): boolean {
  const isStill = !changes.adds && !changes.moves && !changes.removes;

  const isFixed = (node: Node): boolean => {
    switch (node.type) {
      case 'tag':
        return !changes.adds || !(MADE_BY_ELIGIUS.has(node.value) || canCreate(node.value));
      case 'id':
      case 'class':
        return !canCreate(node.value);
      case 'attribute':
        return !SET_WHILE_PLAYING.test(node.attribute) && !canCreate(node.attribute);
      case 'pseudo':
        return isStill && STRUCTURE.test(node.value);
      default:
        return false;
    }
  };

  const isNowhere = (selector: Selector): boolean => {
    const compounds = compoundsOf(selector);
    const last = compounds[compounds.length - 1];
    // `body` is around the layout, and `body .card` is a card in it
    if (isOutside(last)) return last.nodes.some(node => PAGE.test(String(node).trim()));
    const inside = compounds.slice(compounds.map(isOutside).lastIndexOf(true) + 1);
    const kept = inside.map(({ nodes, combinator }) => ({
      text: nodes.filter(isFixed).map(String).join('').trim(),
      combinator: combinator === '+' && !isStill ? '~' : combinator,
    }));
    // What the program makes can be this one
    const isOpen = ({ text }: { readonly text: string }) => text === '' || /^:/.test(text);
    if (changes.adds && kept.some(isOpen)) return false;
    // An element that moves keeps what it is
    const parts = changes.moves ? kept.map(({ text }) => [text]) : [kept.flatMap(partOf)];
    return parts.some(part => {
      const found = layout.elements.map(element => matches(layout, element, part.join('')));
      if (found.includes(undefined)) return false;
      const count = found.filter(Boolean).length;
      const position = changes.adds || changes.moves ? undefined : positionOf(last.nodes);
      return count <= (position ?? 0);
    });
  };

  try {
    return selectorParser().astSync(text).nodes.every(isNowhere);
  } catch {
    return false;
  }
}

const partOf = (
  { text, combinator }: { readonly text: string; readonly combinator: string },
  index: number
): readonly string[] => [index === 0 ? '' : combinator, text || '*'];
