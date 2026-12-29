/**
 * The accessibility check of `eligian check`, `eligian_check` and the language server (spec 065
 * phase 2): what can be told from the source of a compiled program, its layout, its HTML imports
 * and its stylesheets. A finding is certain: what a host module or an operation may put right while
 * the presentation runs is left alone, and so are elements that only exist then.
 *
 * - `a11y-image-without-alt`: an `<img>` without `alt` (`alt=""` says that it is decoration).
 * - `a11y-control-without-name`: a button, link or field that a screen reader has no name for.
 * - `a11y-click-target-not-operable`: `on click` on an element that the keyboard cannot reach.
 * - `a11y-motion-without-reduced`, `a11y-focus-outline-removed`: css-a11y.ts.
 * - `a11y-focus-in-timed-range`: `setFocus` in a timed event, so a seek moves the focus as well.
 */
import * as path from 'node:path';
import type { IEngineConfiguration } from 'eligius';
import type { EligianMap } from '../compiler/eligian-map.js';
import type { CheckDiagnostic } from '../compiler/pipeline/check.js';
import { CONTROLLERS } from '../completion/metadata/controllers.generated.js';
import { isInPackage, programStylesheets } from '../css/program-stylesheets.js';
import { collectTexts, type ReadText, readFromDisk } from '../css/unused-classes.js';
import type { Program } from '../generated/ast.js';
import { isDefaultImport } from '../utils/ast-helpers.js';
import { stripImportQuotes } from '../utils/path-utils.js';
import { getHTMLImports, getImports } from '../utils/program-helpers.js';
import type { A11yCode } from './a11y-codes.js';
import {
  focusOutlineRemoved,
  motionWithoutReduced,
  parseStylesheet,
  type Stylesheet,
} from './css-a11y.js';
import type { A11yFinding } from './finding.js';
import {
  ancestors,
  descendants,
  type Element,
  type Markup,
  matches,
  parseMarkup,
} from './markup.js';
import { isOperable, ROLE_AND_TAB_STOP } from './operable.js';
import {
  type Effect,
  type EffectLocation,
  isKnown,
  listenerActions,
  programEffects,
} from './program-effects.js';

/** A compiled program: what `compileFile` and `tryCompileProgramWithMap` give */
export interface CompiledProgram {
  readonly config: IEngineConfiguration;
  readonly map: EligianMap;
  /** The host module; its path may be relative to the program */
  readonly host?: { readonly path: string };
  readonly program: Program;
}

/** What the checks of the markup know about the running program */
interface Page {
  readonly markups: readonly Markup[];
  readonly effects: readonly Effect[];
  /** The code of the host module and what it imports */
  readonly hostCode: string;
}

// --- What the program may do to an element ------------------------------------

/** Whether the effect is on the element, as far as is known: `true` when it may be */
const mayHit = (markup: Markup, element: Element, { selector }: Effect): boolean =>
  !isKnown(selector) || matches(markup, element, selector) !== false;

/** Whether an operation may set one of the attributes */
const setsAttribute = (effect: Effect, names: readonly string[]): boolean =>
  effect.kind === 'attributes-set' &&
  (Object.keys(effect.values).length === 0 || names.some(name => name in effect.values));

const word = (name: string): RegExp =>
  new RegExp(`(?<![\\w-])${name.replace(/[.*+?^${}()|[\]\\]/g, '\\$&')}(?![\\w-])`);

/** Whether the host module names the element: by its id, a class, a data attribute or its tag */
const inHostCode = ({ name, attribs }: Element, code: string): boolean =>
  code !== '' &&
  ([
    attribs.id ?? '',
    ...(attribs.class ?? '').split(/\s+/),
    ...Object.keys(attribs).filter(attribute => attribute.startsWith('data-')),
  ].some(part => part !== '' && word(part).test(code)) ||
    new RegExp(`["'\`][^"'\`]*(?<![\\w.#-])${name}(?![\\w-])[^"'\`]*["'\`]`).test(code));

// --- a11y-image-without-alt ---------------------------------------------------

const isTrue = (value: string | undefined): boolean => value?.trim().toLowerCase() === 'true';
const isFilled = (value: string | undefined): boolean => Boolean(value?.trim());

const isHiddenFromReaders = (element: Element): boolean =>
  [element, ...ancestors(element)].some(({ attribs }) => isTrue(attribs['aria-hidden']));

const hasLabel = ({ attribs }: Element): boolean =>
  isFilled(attribs['aria-label']) ||
  isFilled(attribs['aria-labelledby']) ||
  isFilled(attribs.title);

const isImageWithoutAlt = (element: Element): boolean =>
  element.name === 'img' &&
  !('alt' in element.attribs) &&
  !hasLabel(element) &&
  !/^(none|presentation)$/i.test(element.attribs.role?.trim() ?? '');

function imagesWithoutAlt(markup: Markup, { effects, hostCode }: Page): A11yFinding[] {
  return markup.elements
    .filter(
      element =>
        isImageWithoutAlt(element) &&
        !isHiddenFromReaders(element) &&
        !effects.some(
          effect => setsAttribute(effect, ['alt']) && mayHit(markup, element, effect)
        ) &&
        !(/\balt\b/.test(hostCode) && inHostCode(element, hostCode))
    )
    .map(element =>
      atElement(
        markup,
        element,
        'a11y-image-without-alt',
        `This image has no text for who cannot see it: a screen reader reads its file name. Say in alt what it tells here, or write alt="" when it is decoration.`
      )
    );
}

// --- a11y-control-without-name ------------------------------------------------

const BUILT_IN: ReadonlySet<string> = new Set(CONTROLLERS.map(({ name }) => name));
/** Input types that have a name of their own, or are never shown */
const NAMED_INPUTS: ReadonlySet<string> = new Set(['submit', 'reset', 'hidden']);
const NAME_ATTRIBUTES = ['aria-label', 'aria-labelledby', 'title', 'alt', 'value', 'placeholder'];

/** Whether the effect may give the element, or what is in it, a text */
function givesText(effect: Effect): boolean {
  if (effect.kind === 'text-set') return true;
  if (effect.kind !== 'controller-added') return false;
  const { controller, data } = effect;
  if (controller === 'LabelController' || controller === 'PositionTextController') return true;
  // It only names the button with the translation keys; the icon is CSS
  if (controller === 'PlayToggleController') return Object.values(data).some(isFilledValue);
  // What a controller of the host module does is not known
  return typeof controller !== 'string' || !BUILT_IN.has(controller);
}

const isFilledValue = (value: unknown): boolean => typeof value === 'string' && value !== '';

/** The text in an element that a screen reader reads: its own, and that of images and labels */
function hasText(element: Element): boolean {
  return element.children.some(child => {
    if (child.type === 'text') return child.data.trim() !== '';
    if (child.type !== 'tag') return false;
    if (isTrue(child.attribs['aria-hidden'])) return false;
    return (
      hasLabel(child) ||
      (child.name === 'img' && isFilled(child.attribs.alt)) ||
      // `data-route-label`: a NavigationController writes the label of the route in it
      'data-route-label' in child.attribs ||
      hasText(child)
    );
  });
}

function controlsWithoutName(markup: Markup, { effects, hostCode }: Page): A11yFinding[] {
  const isControl = ({ name, attribs }: Element): boolean =>
    ['button', 'input', 'select', 'textarea'].includes(name) || (name === 'a' && 'href' in attribs);

  /** The program, or the host module, may write a text in it */
  const mayBeFilled = (element: Element): boolean => {
    const related = [element, ...descendants(element), ...ancestors(element)];
    return effects.some(
      effect => givesText(effect) && related.some(one => mayHit(markup, one, effect))
    );
  };

  const hasName = (element: Element): boolean => {
    const { name, attribs } = element;
    if (hasLabel(element) || isFilled(attribs.placeholder)) return true;
    if (name === 'button' || name === 'a') return 'data-route' in attribs || hasText(element);
    const type = attribs.type?.toLowerCase() ?? 'text';
    if (name === 'input') {
      if (NAMED_INPUTS.has(type) || (type === 'button' && isFilled(attribs.value))) return true;
      if (type === 'image' && isFilled(attribs.alt)) return true;
    }
    return markup.elements.some(
      label =>
        label.name === 'label' &&
        (ancestors(element).includes(label) ||
          (isFilled(attribs.id) && label.attribs.for === attribs.id)) &&
        (hasText(label) || mayBeFilled(label))
    );
  };

  return markup.elements
    .filter(
      element =>
        isControl(element) &&
        !hasName(element) &&
        !isHiddenFromReaders(element) &&
        // That image is the finding
        !descendants(element).some(isImageWithoutAlt) &&
        !mayBeFilled(element) &&
        !effects.some(
          effect => setsAttribute(effect, NAME_ATTRIBUTES) && mayHit(markup, element, effect)
        ) &&
        !inHostCode(element, hostCode)
    )
    .map(element =>
      atElement(
        markup,
        element,
        'a11y-control-without-name',
        `This <${element.name}> has no name, so a screen reader cannot say what it does. Give it a text, ${
          element.name === 'button' || element.name === 'a' ? '' : 'a <label>, '
        }or an aria-label when it only has an icon.`
      )
    );
}

// --- a11y-click-target-not-operable -------------------------------------------

type ListenerAdded = Extract<Effect, { readonly kind: 'controller-added' }>;

const isClick = (effect: Effect): effect is ListenerAdded =>
  effect.kind === 'controller-added' &&
  effect.controller === 'DOMEventListenerController' &&
  effect.data.eventName === 'click';

/** The actions of `play`, `pause` and `toggle`, which a PlayToggleController does as well */
const PLAYS = /^__on__(play|pause|toggle)$/;

function clickTargets(page: Page, file: string): CheckDiagnostic[] {
  const { markups, effects, hostCode } = page;
  const clicks = effects.filter(isClick);

  const targets = (selector: unknown): [Markup, Element][] =>
    isKnown(selector)
      ? markups.flatMap(markup =>
          markup.elements
            .filter(element => matches(markup, element, selector) === true)
            .map((element): [Markup, Element] => [markup, element])
        )
      : [];

  /** A control, in a control, or around one: a click on that control arrives here as well */
  const reachable = (markup: Markup, element: Element): boolean =>
    [element, ...ancestors(element), ...descendants(element)].some(
      one => isOperable(one) || one.name === 'label' || 'data-route' in one.attribs
    ) ||
    effects.some(
      effect => setsAttribute(effect, ROLE_AND_TAB_STOP) && mayHit(markup, element, effect)
    ) ||
    (/tab-?index/i.test(hostCode) && inHostCode(element, hostCode));

  /** What a control does as well, so nobody needs this click */
  const elsewhere = new Set(
    clicks
      .filter(({ selector }) => targets(selector).some(([, element]) => isOperable(element)))
      .map(({ data }) => listenerActions(data).key)
  );
  const hasPlayButton = effects.some(
    effect => effect.kind === 'controller-added' && effect.controller === 'PlayToggleController'
  );

  return clicks.flatMap(({ selector, data, location }) => {
    const { names, key } = listenerActions(data);
    if (elsewhere.has(key) || (hasPlayButton && names.every(name => PLAYS.test(name)))) return [];
    const target = targets(selector).find(([markup, element]) => !reachable(markup, element));
    if (!target) return [];
    const [, element] = target;
    return [
      atSource(
        file,
        location,
        'a11y-click-target-not-operable',
        `Only a mouse can do this: "${selector}" is a <${element.name}>, which the keyboard does not reach and a screen reader does not call a control. Make it a <button type="button"> in the layout, or a link when it goes somewhere.`
      ),
    ];
  });
}

// --- a11y-focus-in-timed-range ------------------------------------------------

const focusInTimedRange = (effects: readonly Effect[], file: string): CheckDiagnostic[] =>
  effects
    .filter(({ kind, timed }) => kind === 'focus-set' && timed)
    .map(({ location }) =>
      atSource(
        file,
        location,
        'a11y-focus-in-timed-range',
        'This setFocus also runs when somebody seeks to its range, and takes the focus away from the slider they are using. Move the focus in on enter, when a view opens, or in the action that a click runs.'
      )
    );

// --- The findings at their place ----------------------------------------------

/** At the name of the tag */
const atElement = (
  { file }: Markup,
  { name, startIndex }: Element,
  code: A11yCode,
  message: string
): A11yFinding => ({
  code,
  message,
  file,
  start: startIndex ?? 0,
  end: (startIndex ?? 0) + name.length + 1,
});

function atSource(
  file: string,
  location: EffectLocation,
  code: A11yCode,
  message: string
): CheckDiagnostic {
  const line = location?.line ?? 1;
  const column = location?.column ?? 1;
  return {
    file: location?.file ?? file,
    severity: 'warning',
    message,
    line,
    column,
    endLine: line,
    endColumn: column + (location?.length ?? 1),
    code,
  };
}

function toDiagnostic(
  { code, message, file, start, end, newText }: A11yFinding,
  read: ReadText
): CheckDiagnostic {
  const text = read(file) ?? '';
  const place = (offset: number): readonly [line: number, column: number] => {
    const before = text.slice(0, offset);
    return [before.split('\n').length, offset - before.lastIndexOf('\n')];
  };
  const [line, column] = place(start);
  const [endLine, endColumn] = place(end);
  const range = { line, column, endLine, endColumn };
  return {
    file,
    severity: 'warning',
    message,
    ...range,
    code,
    ...(newText === undefined ? {} : { data: { quickFix: { ...range, newText } } }),
  };
}

const key = ({ code, file, line, column }: CheckDiagnostic): string =>
  [code, file, line, column].join('\0');

/** The accessibility findings of a compiled program, each at its place, once. */
export function checkProgramAccessibility(
  file: string,
  { config, map, host, program }: CompiledProgram,
  read: ReadText = readFromDisk
): CheckDiagnostic[] {
  const directory = path.dirname(file);
  const markup = (raw: string, layout: boolean): Markup[] => {
    const from = path.resolve(directory, stripImportQuotes(raw));
    const html = read(from);
    return html === undefined ? [] : [parseMarkup(from, html, layout)];
  };
  const markups = [
    ...getImports(program).flatMap(statement =>
      isDefaultImport(statement) && statement.type === 'layout' ? markup(statement.path, true) : []
    ),
    ...getHTMLImports(program).flatMap(statement => markup(statement.path, false)),
  ];
  const hostTexts = new Map<string, string>();
  if (host) collectTexts(path.resolve(directory, host.path), read, hostTexts);
  const page: Page = {
    markups,
    effects: programEffects(config, map),
    hostCode: [...hostTexts.values()].join('\n'),
  };

  const sheets = programStylesheets(file, config.cssFiles ?? [], read)
    .map(from => parseStylesheet(from, read(from) ?? ''))
    .filter((sheet): sheet is Stylesheet => sheet !== undefined);
  const own = sheets.filter(sheet => !isInPackage(sheet.file));
  const asksForLessMotion = [
    ...sheets.map(({ root }) => root.source?.input.css ?? ''),
    ...markups.map(({ html }) => html),
    page.hostCode,
  ].some(text => text.includes('prefers-reduced-motion'));

  const inFiles = [
    ...markups
      .filter(one => !isInPackage(one.file))
      .flatMap(one => [...imagesWithoutAlt(one, page), ...controlsWithoutName(one, page)]),
    ...(asksForLessMotion ? [] : motionWithoutReduced(own)),
    ...focusOutlineRemoved(own, markups),
  ].map(finding => toDiagnostic(finding, read));
  const found = [...inFiles, ...clickTargets(page, file), ...focusInTimedRange(page.effects, file)];
  return [...new Map(found.map(finding => [key(finding), finding])).values()];
}
