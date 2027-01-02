/**
 * The accessibility of the stylesheets: `a11y-motion-without-reduced` and
 * `a11y-focus-outline-removed` (spec 065 phase 2).
 */
import postcss, { type AtRule, type Declaration, list, type Root, type Rule } from 'postcss';
import selectorParser, { type Selector } from 'postcss-selector-parser';
import { type Element, type Markup, matches } from '../html/markup.js';
import type { A11yFinding } from './finding.js';
import { isOperable } from './operable.js';

export interface Stylesheet {
  readonly file: string;
  readonly root: Root;
}

/** The stylesheet, or undefined when it has a syntax error, which the validation reports */
export function parseStylesheet(file: string, css: string): Stylesheet | undefined {
  try {
    return { file, root: postcss.parse(css) };
  } catch {
    return undefined;
  }
}

// --- a11y-motion-without-reduced ----------------------------------------------

/** What moves, grows or turns when it changes. A fade or another colour does not. */
const MOVING =
  /^(transform|translate|rotate|scale|top|right|bottom|left|inset|margin|(min-|max-)?(width|height|inline-size|block-size)|flex-basis|font-size|letter-spacing|offset|offset-distance|background-(position|size)|object-position|stroke-dashoffset|clip-path|(inset|margin|background-position)-[a-z-]+)$/;

const TIME = /^\d*\.?\d+m?s$/i;
/** A time that is not 0, or one that is in a custom property */
const takesTime = (token: string): boolean =>
  /^var\(/i.test(token) || (TIME.test(token) && Number.parseFloat(token) > 0);

/** The values of a declaration, each as its words: `a 1s, b 2s` → [[a, 1s], [b, 2s]] */
const words = (value: string): string[][] => list.comma(value).map(part => list.space(part));

/** The keyframes in which a moving property has more than one value, by name */
function movingKeyframes(sheets: readonly Stylesheet[]): Map<string, string> {
  const found = new Map<string, string>();
  const visit = (rule: AtRule) => {
    const frames = (rule.nodes ?? []).filter((node): node is Rule => node.type === 'rule');
    const values = new Map<string, string[]>();
    for (const frame of frames) {
      for (const node of frame.nodes) {
        if (node.type !== 'decl' || !MOVING.test(node.prop)) continue;
        values.set(node.prop, [...(values.get(node.prop) ?? []), node.value]);
      }
    }
    // The same in every frame: it stays where it is (`translate(-50%, -50%)` in a fade)
    const moving = [...values].find(
      ([, all]) => all.length < Math.max(frames.length, 2) || new Set(all).size > 1
    );
    if (moving) found.set(rule.params.trim(), moving[0]);
  };
  for (const { root } of sheets) root.walkAtRules(/^(-webkit-)?keyframes$/i, visit);
  return found;
}

/** The property that moves by this transition or animation; undefined when none is known to */
function moved(
  { prop, value, parent }: Declaration,
  keyframes: ReadonlyMap<string, string>
): string | undefined {
  /** `transition-duration` and `animation-duration` of the same rule */
  const lasts = (name: string): boolean => {
    let time = false;
    parent?.each(node => {
      if (node.type === 'decl' && node.prop === name)
        time = words(node.value).flat().some(takesTime);
    });
    return time;
  };
  switch (prop.toLowerCase()) {
    case 'transition':
      return words(value)
        .filter(part => part.some(takesTime))
        .flat()
        .find(word => MOVING.test(word));
    case 'transition-property':
      return lasts('transition-duration') ? list.comma(value).find(p => MOVING.test(p)) : undefined;
    case 'animation':
      return words(value)
        .filter(part => part.some(takesTime))
        .flat()
        .map(word => keyframes.get(word))
        .find(name => name !== undefined);
    case 'animation-name':
      return lasts('animation-duration')
        ? list
            .comma(value)
            .map(name => keyframes.get(name))
            .find(name => name !== undefined)
        : undefined;
  }
  return undefined;
}

/**
 * The first transition or animation that moves something, for a program whose CSS never asks about
 * `prefers-reduced-motion`. `transition: all` is left alone: what it moves is not known here.
 */
export function motionWithoutReduced(sheets: readonly Stylesheet[]): A11yFinding[] {
  const keyframes = movingKeyframes(sheets);
  for (const { file, root } of sheets) {
    let found: A11yFinding | undefined;
    root.walkDecls(/^(transition|animation)(-|$)/i, declaration => {
      const property = moved(declaration, keyframes);
      const start = declaration.source?.start?.offset;
      if (property === undefined || start === undefined) return undefined;
      const kind = declaration.prop.toLowerCase().startsWith('transition')
        ? 'transition'
        : 'animation';
      found = {
        code: 'a11y-motion-without-reduced',
        message: `This ${kind} changes '${property}', so something moves, and the program has no rule for visitors who asked their system for less motion. Take the movement away for them in @media (prefers-reduced-motion: reduce), and keep the fades.`,
        file,
        start,
        end: declaration.source?.end?.offset ?? start,
      };
      return false;
    });
    if (found) return [found];
  }
  return [];
}

// --- a11y-focus-outline-removed -----------------------------------------------

/** What else can show the focus, when it has a value */
const INDICATOR = /^(box-shadow|border|background|text-decoration|color|filter|transform|scale)/;
const NOTHING = /^(none|0(px)?|transparent|inherit|initial|unset|revert)$/i;

type Specificity = readonly [ids: number, classes: number, elements: number];

/** A rule for elements that have the focus */
interface FocusRule {
  readonly file: string;
  /** The selector without its `:focus` */
  readonly base: string;
  readonly specificity: Specificity;
  /** The declaration that takes the outline away */
  readonly removes?: Declaration;
  /** `outline`: shown until a stronger rule takes it away; `other`: a shadow, a border */
  readonly shows?: 'outline' | 'other';
}

function specificityOf(selector: Selector): Specificity {
  const counts: [number, number, number] = [0, 0, 0];
  selector.walk(node => {
    if (node.type === 'id') counts[0]++;
    else if (node.type === 'class' || node.type === 'attribute') counts[1]++;
    else if (node.type === 'pseudo') counts[node.value.startsWith('::') ? 2 : 1]++;
    else if (node.type === 'tag') counts[2]++;
  });
  return counts;
}

const isWeaker = (a: Specificity, b: Specificity): boolean => {
  const at = a.findIndex((count, i) => count !== b[i]);
  return at !== -1 && a[at] < b[at];
};

const isFocus = ({ value }: { readonly value?: string }): boolean =>
  value === ':focus' || value === ':focus-visible';

/** The selectors of a rule whose element has the focus, without that */
function focusSelectors({ selector }: Rule): Pick<FocusRule, 'base' | 'specificity'>[] {
  const found: Pick<FocusRule, 'base' | 'specificity'>[] = [];
  try {
    selectorParser(root => {
      for (const one of root.nodes) {
        const last = one.nodes.map(node => node.type).lastIndexOf('combinator');
        const compound = one.nodes.slice(last + 1);
        const focus = compound.filter(isFocus);
        // `:focus:not(:focus-visible)`: the focus of a mouse click, which needs no outline
        if (focus.length === 0 || /:not\([^)]*:focus-visible/.test(String(one))) continue;
        const specificity = specificityOf(one);
        for (const node of focus) node.remove();
        const base = String(one).trim();
        found.push({ base: compound.length === focus.length ? `${base} *` : base, specificity });
      }
    }).processSync(selector);
  } catch {
    // Not a selector: the validation reports it
  }
  return found;
}

/** What a rule does with the outline, and whether it shows the focus in another way */
function indication(rule: Rule): Pick<FocusRule, 'removes' | 'shows'> {
  let removes: Declaration | undefined;
  let shows: FocusRule['shows'];
  rule.each(node => {
    if (node.type !== 'decl') return;
    const prop = node.prop.toLowerCase();
    const nothing = NOTHING.test(node.value.trim());
    if (/^outline(-style|-width)?$/.test(prop)) {
      // `outline: 0 solid` is none as well
      const none = list.space(node.value).some(part => /^(none|0(px)?)$/i.test(part));
      removes = none ? node : undefined;
      if (!none && !nothing) shows ??= 'outline';
    } else if (INDICATOR.test(prop) && !nothing) {
      shows = 'other';
    }
  });
  return { removes, shows: removes && shows === 'outline' ? undefined : shows };
}

function focusRules(sheets: readonly Stylesheet[]): FocusRule[] {
  return sheets.flatMap(({ file, root }) => {
    const rules: FocusRule[] = [];
    root.walkRules(/:focus/, rule => {
      const does = indication(rule);
      if (!does.removes && !does.shows) return;
      rules.push(...focusSelectors(rule).map(selector => ({ file, ...selector, ...does })));
    });
    return rules;
  });
}

/**
 * `outline: none` for a control of the markup, where no rule shows the focus in another way. A
 * heading that only an operation gives the focus (`tabindex="-1"`) needs no outline.
 */
export function focusOutlineRemoved(
  sheets: readonly Stylesheet[],
  markups: readonly Markup[]
): A11yFinding[] {
  const rules = focusRules(sheets);
  const removing = rules.filter(rule => rule.removes && !rule.shows);
  if (removing.length === 0) return [];
  const controls = markups.flatMap(markup =>
    markup.elements.filter(isOperable).map((element): [Markup, Element] => [markup, element])
  );
  const reported = new Set<Declaration>();
  return removing.flatMap(({ file, base, specificity, removes }) => {
    if (!removes || reported.has(removes)) return [];
    const unseen = controls.some(
      ([markup, element]) =>
        matches(markup, element, base) === true &&
        !rules.some(
          other =>
            other.shows !== undefined &&
            !(other.shows === 'outline' && isWeaker(other.specificity, specificity)) &&
            // Not known counts as shown
            matches(markup, element, other.base) !== false
        )
    );
    const start = removes.source?.start?.offset;
    if (!unseen || start === undefined) return [];
    reported.add(removes);
    const end = removes.source?.end?.offset ?? start;
    return [
      {
        code: 'a11y-focus-outline-removed',
        message: `'${removes.prop}: ${removes.value}' takes away what shows where the keyboard is, and nothing comes in its place. Leave it out, or give the focus a style of its own: outline: 3px solid <a color that stands out>.`,
        file,
        start,
        end,
        newText: '',
      },
    ];
  });
}
