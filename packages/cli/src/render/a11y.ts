/**
 * The accessibility of a presentation as it is on the page (`eligian a11y`, and the step
 * `accessibility` of `eligian_verify`; spec 065 phase 3): the bundle in the installed Chrome or
 * Edge, as for `eligian look`, at a position of every beat of every timeline.
 *
 * At each position: the rules of axe-core for WCAG 2.2 A and AA, a walk with the Tab key, and what
 * can be seen by somebody who asked their system for less motion. A position is reached by a seek,
 * so what only a click brings on the page is not looked at.
 */
import { readFileSync } from 'node:fs';
import { createRequire } from 'node:module';
import * as path from 'node:path';
import { programFiles } from '@eligian/language';
import { timelineHeader } from '@eligian/shared-utils/program-scan';
import type { IEngineConfiguration } from 'eligius';
import type { NamedTimeline } from '../timeline-choice.js';
import { type AccessibilityFeatures, accessibilityFeatures } from './a11y-features.js';
import { BrowserError, findBrowser, type Tab } from './browser.js';
import type { AuditAnswer, Focused, RuleHit, TabStop } from './page/accessibility.js';
import type { LookAnswer, StartAnswer } from './page/render-page.js';
import { chooseTimeline } from './render-options.js';
import { orRefuse, type SessionOptions, type Stage, withSession } from './session.js';

export interface AccessibilityOptions extends SessionOptions {
  /** The uris of the timelines (default: all) */
  readonly timelines?: readonly string[];
  readonly browser?: string;
}

export interface Place {
  readonly file: string;
  readonly line: number;
  readonly column: number;
}

export interface AccessibilityFinding {
  readonly code: string;
  readonly message: string;
  /** Every element it was found on */
  readonly selectors: readonly string[];
  /** The criteria of WCAG 2.2 */
  readonly wcag: readonly string[];
  /** Where it was found first; the position in seconds */
  readonly timeline: string;
  readonly position: number;
  /** At how many positions it was found */
  readonly positions: number;
  /** The first element in the layout, or else the timeline */
  readonly place: Place;
}

export interface AccessibilityResult {
  /** Why the page was not looked at: there is no browser, or it does not start */
  readonly skipped?: string;
  readonly features: AccessibilityFeatures;
  readonly timelines: readonly { readonly name: string; readonly positions: number }[];
  readonly findings: readonly AccessibilityFinding[];
  /** What the rules cannot decide, such as a text over a picture: a person has to look */
  readonly review: readonly AccessibilityFinding[];
}

type Timeline = IEngineConfiguration['timelines'][number];

/** A raf timeline moves in ticks of 100 ms */
const TICK = 0.1;
/** Seconds between two events that belong together, such as the items of a stagger */
const QUICK = 1;
/** Timelines that are visited at the same time, each in two tabs */
const LANES = 2;
/** So many presses, at most, for one walk */
const MAX_PRESSES = 2000;
/** A date field or the controls of a video take a few presses; after this many it does not let go */
const MAX_STAY = 50;
const TAB = { key: 'Tab', code: 'Tab', windowsVirtualKeyCode: 9 };

/**
 * One position for every start of an event: the last one before something else starts or ends, so
 * that what moves along with the timeline has arrived.
 */
export function beatPositions({
  duration,
  timelineActions,
}: Pick<Timeline, 'duration' | 'timelineActions'>): number[] {
  const ends = timelineActions.map(action => action.duration.end);
  const starts = [...new Set([0, ...timelineActions.map(action => action.duration.start)])];
  const boundaries = [...starts, ...ends, duration].filter(
    (time): time is number => typeof time === 'number' && Number.isFinite(time)
  );
  const positions = starts.flatMap(start => {
    const next = Math.min(...boundaries.filter(time => time > start));
    // The next item of a list that fills up: the position after it has this one as well
    if (next - start < QUICK && starts.includes(next) && !ends.includes(next)) return [];
    // Rounded down to a tick; 5.1 - 0.1 is 4.999…
    const last = Math.floor((next - TICK) * 10 + 1e-6) / 10;
    return Number.isFinite(next) ? Math.max(start, last) : start;
  });
  return [...new Set(positions)].sort((a, b) => a - b);
}

/** What was found on one element at one position */
interface Hit {
  readonly code: string;
  readonly message: string;
  readonly selector: string;
  readonly wcag: readonly string[];
}

const ruleHit = ({ rule, ...hit }: RuleHit): Hit => ({ ...hit, code: `a11y-${rule}` });

// --- The walk with the Tab key ------------------------------------------------

export interface Walk {
  /** Every element the focus was on, in order, one for each press */
  readonly path: readonly Focused[];
  /**
   * How it ended: the focus went around (or left the page), one element kept it, or there were too
   * many presses, and then nothing is known about what was not reached
   */
  readonly end: 'around' | 'stuck' | 'cut';
}

/** Presses Tab until the focus is somewhere for the second time. */
async function walk(page: Tab): Promise<Walk> {
  await page.evaluate('__eligianRender.accessibility.leaveFocus()');
  const path: Focused[] = [];
  const seen = new Set<string>();
  const press = async () => {
    await page.send('Input.dispatchKeyEvent', { type: 'rawKeyDown', ...TAB });
    await page.send('Input.dispatchKeyEvent', { type: 'keyUp', ...TAB });
    return page.evaluate<Focused | undefined>('__eligianRender.accessibility.focused()');
  };
  const steps = async (): Promise<Walk['end']> => {
    let stayed = 0;
    while (path.length < MAX_PRESSES) {
      const focused = await press();
      // Past the last control the focus leaves the page
      if (!focused) return 'around';
      const stays = focused.selector === path[path.length - 1]?.selector;
      if (!stays && seen.has(focused.selector)) return 'around';
      stayed = stays ? stayed + 1 : 0;
      if (stayed >= MAX_STAY) return 'stuck';
      seen.add(focused.selector);
      path.push(focused);
    }
    return 'cut';
  };
  const end = await steps();
  await page.evaluate('__eligianRender.accessibility.leaveFocus()');
  return { path, end };
}

export function walkHits(stops: readonly TabStop[], { path, end }: Walk): Hit[] {
  const reached = new Set(path.map(({ selector }) => selector));
  const missed = stops.filter(stop => stop.expected && !reached.has(stop.selector));
  const hidden = new Map(
    path.filter(({ shown, frame }) => !shown && !frame).map(focused => [focused.selector, focused])
  );
  const last = path[path.length - 1];
  const trapped = end === 'stuck' && last !== undefined && missed.length > 0;
  return [
    ...[...hidden.keys()].map(selector => ({
      code: 'a11y-focus-not-visible',
      message:
        'The Tab key goes to this control while nobody can see it. Hide it with visibility: hidden as well as opacity: 0, as long as it is not there.',
      selector,
      wcag: ['2.4.7', '2.4.11'],
    })),
    // A frame has tab stops of its own, which can take the rest of the walk
    ...(end === 'cut' || path.some(({ frame }) => frame)
      ? []
      : trapped
        ? [
            {
              code: 'a11y-focus-trapped',
              message: `The Tab key does not get past this control: ${missed.length} after it cannot be reached.`,
              selector: last.selector,
              wcag: ['2.1.2'],
            },
          ]
        : missed.map(({ selector }) => ({
            code: 'a11y-control-not-reached',
            message:
              'This control is on the page and the Tab key does not reach it. Take tabindex="-1" away, or whatever moves the focus on.',
            selector,
            wcag: ['2.1.1'],
          }))),
  ];
}

// --- One timeline -------------------------------------------------------------

interface Visit {
  readonly position: number;
  readonly findings: readonly Hit[];
  readonly review: readonly Hit[];
}

/** `node_modules/axe-core/axe.min.js`, as text: it runs in the page only */
const axeSource = (): string =>
  readFileSync(createRequire(import.meta.url).resolve('axe-core/axe.min.js'), 'utf8');

/** Adds the hits of every position to the same finding of an earlier one. */
function grouped(
  visits: readonly {
    readonly timeline: string;
    readonly position: number;
    readonly hits: readonly Hit[];
  }[],
  placeOf: (selector: string, timeline: string) => Place
): AccessibilityFinding[] {
  const found = new Map<
    string,
    Hit & { timeline: string; position: number; selectors: Set<string>; at: Set<string> }
  >();
  for (const { timeline, position, hits } of visits) {
    for (const hit of hits) {
      const key = `${hit.code}\0${hit.message}`;
      const known = found.get(key) ?? {
        ...hit,
        timeline,
        position,
        selectors: new Set(),
        at: new Set(),
      };
      found.set(key, known);
      known.selectors.add(hit.selector);
      known.at.add(`${timeline}\0${position}`);
    }
  }
  return [...found.values()].map(({ code, message, wcag, timeline, position, selectors, at }) => ({
    code,
    message,
    selectors: [...selectors],
    wcag,
    timeline,
    position,
    positions: at.size,
    place: placeOf([...selectors][0]!, timeline),
  }));
}

/** Where an element is in the HTML files that the program names, or else the timeline. */
function createPlaces(entry: string): (selector: string, timeline: string) => Place {
  const program = readFileSync(entry, 'utf8');
  const at = (file: string, text: string, index: number): Place => {
    const before = text.slice(0, index);
    return {
      file,
      line: before.split('\n').length,
      column: index - before.lastIndexOf('\n'),
    };
  };
  const layouts = [...programFiles(entry)].flatMap(([file, text]) =>
    text !== undefined && /\.html?$/i.test(file) ? [{ file, text }] : []
  );
  return (selector, timeline) => {
    // The id nearest to the element
    const id = [...selector.matchAll(/#([\w-]+)/g)].pop()?.[1];
    for (const { file, text } of id === undefined ? [] : layouts) {
      const index = text.search(new RegExp(`(?<=\\s)id\\s*=\\s*["']?${id}(?=["'\\s>])`));
      if (index >= 0) return at(file, text, text.lastIndexOf('<', index));
    }
    return at(entry, program, timelineHeader(program, timeline)?.start ?? 0);
  };
}

export async function checkAccessibility(
  entry: string,
  options: AccessibilityOptions
): Promise<AccessibilityResult> {
  return withSession(entry, options, async session => {
    const { check, stopIfAborted } = session;
    const { config } = session.bundle;
    const all = session.timelines;
    const timelines = options.timelines
      ? options.timelines.map(name => orRefuse(chooseTimeline(config, all, { timeline: name })))
      : all;

    const features = accessibilityFeatures(config, all);
    let stage: Stage;
    try {
      stage = await session.start(findBrowser(options.browser));
    } catch (error) {
      if (!(error instanceof BrowserError)) throw error;
      return { skipped: error.message, features, timelines: [], findings: [], review: [] };
    }
    const axe = axeSource();

    const open = async ({ index }: NamedTimeline, motion: 'no-preference' | 'reduce') => {
      const page = await stage.open({ timeline: index, instantScroll: true }, motion);
      // Only the tab in front has the focus otherwise
      await page.send('Emulation.setFocusEmulationEnabled', { enabled: true });
      check.answer(await page.evaluate<StartAnswer>('__eligianRender.start()'));
      return page;
    };

    const visit = async (named: NamedTimeline): Promise<Visit[]> => {
      const [page, calm] = await Promise.all([open(named, 'no-preference'), open(named, 'reduce')]);
      await page.evaluate(`${axe};undefined`);
      /** The stops of every walk: the same ones are walked once */
      const walked = new Set<string>();
      const visits: Visit[] = [];
      for (const wanted of beatPositions(named.timeline)) {
        stopIfAborted();
        const lookFrom = async (tab: Tab) => {
          const seen = await tab.evaluate<LookAnswer>(`__eligianRender.look(${wanted}, true)`);
          check.answer(seen);
          const content = await tab.evaluate<string[]>('__eligianRender.accessibility.content()');
          return { position: seen.position, content };
        };
        const [{ position, content }, still] = await Promise.all([lookFrom(page), lookFrom(calm)]);
        const { violations, review } = await page.evaluate<AuditAnswer>(
          '__eligianRender.accessibility.audit()'
        );
        const stops = await page.evaluate<TabStop[]>('__eligianRender.accessibility.tabStops()');
        const signature = JSON.stringify(stops);
        const keys = stops.length === 0 || walked.has(signature) ? undefined : await walk(page);
        walked.add(signature);
        const calmContent = new Set(still.content);
        visits.push({
          position,
          findings: [
            ...violations.map(ruleHit),
            ...(keys ? walkHits(stops, keys) : []),
            ...content
              .filter(selector => !calmContent.has(selector))
              // What it is in stands for it
              .filter(
                (selector, _, hidden) => !hidden.some(one => selector.startsWith(`${one} > `))
              )
              .map(selector => ({
                code: 'a11y-reduced-motion-hides',
                message:
                  'Who asked their system for less motion does not see this: the prefers-reduced-motion rule leaves it hidden or outside the page. It must take the movement away, and show where the movement ends.',
                selector,
                wcag: ['2.3.3'],
              })),
          ],
          review: review.map(ruleHit),
        });
      }
      await Promise.all([page, calm].map(tab => tab.send('Page.close')));
      return visits;
    };

    const visits: { readonly timeline: string; readonly visits: readonly Visit[] }[] = [];
    const waiting = [...timelines.keys()];
    const visitNext = async (): Promise<void> => {
      const index = waiting.shift();
      if (index === undefined) return;
      const named = timelines[index]!;
      visits[index] = { timeline: named.name, visits: await visit(named) };
      await visitNext();
    };
    await Promise.all(Array.from({ length: LANES }, visitNext));
    const placeOf = createPlaces(path.resolve(entry));
    const hitsOf = (kind: 'findings' | 'review') =>
      grouped(
        visits.flatMap(({ timeline, visits }) =>
          visits.map(one => ({ timeline, position: one.position, hits: one[kind] }))
        ),
        placeOf
      );
    return {
      features,
      timelines: visits.map(({ timeline, visits }) => ({
        name: timeline,
        positions: visits.length,
      })),
      findings: hitsOf('findings'),
      review: hitsOf('review'),
    };
  });
}
