/**
 * What `eligian render` puts in the page of the presentation, before the page's own scripts: the
 * clock, and the errors of the engine and the page, in the shape of the reports of `eligian dev`.
 *
 * Built as `dist/render-page.js`; `render.ts` calls it through `window.__eligianRender`.
 */
import type { IEngineConfiguration } from 'eligius';
import { type AccessibilityPage, installAccessibility } from './accessibility.js';
import { installClock } from './clock.js';
import { type HideOptions, installControls, isSelector } from './controls.js';
import { type LayoutFinding, layoutFindings } from './layout-findings.js';
import { installMedia, type SoundClip } from './media.js';

/** What `render.ts` wants of the page; in `window.__eligianRenderOptions` before this script */
export interface PageOptions extends HideOptions {
  /** The uri of the timeline that is rendered: the presentation opens with it */
  readonly timeline: string;
  readonly language?: string;
  /** A smooth scroll runs in real time, not in that of the clock: go there at once */
  readonly instantScroll?: boolean;
}

/** The answer of the page to `start` and to every `step` */
export interface PageAnswer {
  /** Reports since the last answer, without a build id (`dev/runtime-reports.ts`) */
  readonly reports: readonly object[];
  readonly notes: readonly string[];
  /** Why the presentation did not start */
  readonly failure?: string;
}

/** The answer to `start`, when the engine plays */
export interface StartAnswer extends PageAnswer {
  /** The length of the video or the recording that the timeline follows, in seconds */
  readonly mediaLength?: number;
  /** The files of the media elements */
  readonly sources: readonly string[];
}

/** The answer to `look` */
export interface LookAnswer extends PageAnswer {
  /** Where the timeline is now, in seconds */
  readonly position: number;
  readonly findings: readonly LayoutFinding[];
}

export interface RenderPage {
  /** For `eligian a11y` */
  readonly accessibility: AccessibilityPage;
  /** Waits until the engine plays; that moment is 0 for `step` */
  readonly start: () => Promise<StartAnswer>;
  readonly step: (time: number) => Promise<PageAnswer>;
  /**
   * For `eligian look`: pauses, seeks to a position and lets the CSS transitions end. With
   * `untilRest` also the longer ones, except those that never end.
   */
  readonly look: (position: number, untilRest?: boolean) => Promise<LookAnswer>;
  /** Covers the page with `TEST_COLOUR`, or takes that away again */
  readonly cover: (covered: boolean) => void;
  /** Whether `--hide` has matched nothing in all steps */
  readonly hidesNothing: () => boolean;
  /** What is heard in a stretch of time, in seconds since the start */
  readonly sounds: (from: number, to: number) => SoundClip[];
}

interface PageEngine {
  init: () => Promise<unknown>;
  on: (event: 'error', listener: (error: EngineError) => void) => unknown;
  pause: () => unknown;
  seek: (position: number) => Promise<unknown>;
  readonly currentTimelineUri?: string;
  readonly position?: number;
}

interface EngineError {
  readonly message: string;
  readonly cause?: unknown;
  readonly [key: string]: unknown;
}

type RenderedWindow = Window &
  typeof globalThis & {
    EligiusBundled?: { readonly ready?: Promise<unknown>; readonly CONFIG: IEngineConfiguration };
    __eligianRenderOptions?: PageOptions;
    __eligianDevHooks?: ((engine: PageEngine) => void)[];
    __eligianRender?: RenderPage;
  };

/** The engine gets this long to start */
const START_LIMIT_MS = 60_000;
/** After a seek for `look`: how long the page's time runs on, and in what steps */
const SETTLE_MS = 1500;
const SETTLE_STEP_MS = 50;
/** For `untilRest` */
const REST_LIMIT_MS = 6000;
/** With nothing left to load, a start that waits this long waits for a timer */
const STALLED_MS = 100;

/** Over the whole page before the first frame, to see that a picture is of this page */
const TEST_COLOUR = '#00ff00';

/** The class Eligius gives the media element of a timeline */
const TIMELINE_MEDIA = '.eligius-video';

/** Every scroll that a script asks for is instant. */
function scrollAtOnce(page: Window & typeof globalThis): void {
  const targets = [
    [page.Element.prototype, ['scrollIntoView', 'scroll', 'scrollTo', 'scrollBy']],
    [page, ['scroll', 'scrollTo', 'scrollBy']],
  ] as const;
  for (const [target, names] of targets) {
    const methods = target as unknown as Record<string, (...args: unknown[]) => void>;
    for (const name of names) {
      const real = methods[name]!;
      methods[name] = function (this: unknown, first?: unknown, ...rest) {
        const options =
          typeof first === 'object' && first !== null ? { ...first, behavior: 'instant' } : first;
        real.call(this, ...(first === undefined ? [] : [options]), ...rest);
      };
    }
  }
}

const describe = (value: unknown) => (value instanceof Error ? value.message : String(value));

function install(page: RenderedWindow, options: PageOptions): void {
  const clock = installClock(page);
  const media = installMedia(page, clock);
  if (options.instantScroll) scrollAtOnce(page);
  let reports: object[] = [];
  let origin = 0;

  const answer = (failure?: string): PageAnswer => {
    const sent = reports;
    reports = [];
    return { reports: sent, notes: [...clock.notes], failure };
  };

  /** The fields by which `describeReport` finds the operation in the source */
  const failedOperation = (error: EngineError | undefined, engine: PageEngine) => ({
    kind: 'engine-error',
    actionId: error?.actionId,
    actionName: error?.actionName,
    phase: error?.phase ?? 'start',
    operationSystemName: error?.operationSystemName,
    operationIndex: error?.operationIndex,
    operationPath: error?.operationPath,
    timelineUri: engine.currentTimelineUri,
    position: engine.position,
  });

  // The bundle starts at the same event, but it listens later
  page.document.addEventListener('DOMContentLoaded', () => {
    installControls(page, options);
    const config = page.EligiusBundled?.CONFIG;
    if (!config) return;
    if (options.language) config.language = options.language as typeof config.language;
    // The engine opens with the first timeline
    const chosen = config.timelines.findIndex(({ uri }) => uri === options.timeline);
    config.timelines.unshift(...config.timelines.splice(chosen, 1));
  });
  const { hidden } = options;
  let hidesNothing = hidden !== undefined;

  page.addEventListener('error', event => {
    // Without a message: an image or a script that did not load
    if (event.message) reports.push({ kind: 'window-error', message: event.message });
  });
  const failedStarts = new WeakSet<object>();
  page.addEventListener('unhandledrejection', ({ reason }) => {
    if (typeof reason === 'object' && reason !== null && failedStarts.has(reason)) return;
    reports.push({ kind: 'unhandled-rejection', message: describe(reason) });
  });

  // The bundle hands its engine to these before it starts it
  page.__eligianDevHooks = [
    engine => {
      const init = engine.init.bind(engine);
      engine.init = () =>
        init().catch((error: EngineError) => {
          if (typeof error === 'object' && error !== null) failedStarts.add(error);
          reports.push({ ...failedOperation(error, engine), message: describe(error) });
          throw error;
        });
      engine.on('error', error => {
        const cause = error.cause === undefined ? '' : describe(error.cause);
        reports.push({ ...failedOperation(error, engine), message: cause || error.message });
      });
    },
  ];

  const cover = page.document.createElement('div');
  cover.style.cssText = `position: fixed; inset: 0; z-index: 2147483647; background: ${TEST_COLOUR}`;

  page.__eligianRender = {
    cover: covered => {
      if (covered) page.document.documentElement.append(cover);
      else cover.remove();
    },
    start: async () => {
      const sources: string[] = [];
      if (hidden !== undefined && !isSelector(page.document, hidden)) {
        return { ...answer(`--hide: "${hidden}" is not a selector`), sources };
      }
      const ready = page.EligiusBundled?.ready;
      if (!ready) {
        return { ...answer('the page has no element for the presentation'), sources };
      }
      let state: 'waiting' | 'playing' | { readonly failure: string } = 'waiting';
      ready.then(
        () => {
          state = 'playing';
        },
        error => {
          state = { failure: describe(error) };
        }
      );
      const current = () => state;
      let stalled = 0;
      const limit = clock.realNow() + START_LIMIT_MS;
      for (;;) {
        await clock.delay(5);
        const reached = current();
        if (reached === 'playing') break;
        if (reached !== 'waiting') return { ...answer(reached.failure), sources };
        if (clock.realNow() >= limit) {
          return { ...answer('the presentation did not start in a minute'), sources };
        }
        // Time stands still while it starts, unless the start itself waits for time to pass
        stalled += 5;
        const wait = stalled >= STALLED_MS;
        await clock.step(wait ? (clock.nextTimer() ?? clock.now() + 16) : clock.now());
      }
      origin = clock.now();
      const { document, EligiusBundled } = page;
      const stage = document.querySelector(EligiusBundled!.CONFIG.timelines[0].selector);
      const followed = (stage ?? document).querySelector<HTMLMediaElement>(TIMELINE_MEDIA);
      return { ...answer(), mediaLength: followed?.duration, sources: media.sources() };
    },
    step: async time => {
      await clock.step(origin + time);
      hidesNothing &&= page.document.querySelector(hidden!) === null;
      return answer();
    },
    accessibility: installAccessibility(page, clock),
    look: async (position, untilRest = false) => {
      const engine = (await page.EligiusBundled!.ready) as PageEngine;
      engine.pause();
      let done = false;
      let failure: string | undefined;
      engine.seek(position).then(
        () => {
          done = true;
        },
        error => {
          done = true;
          failure = describe(error);
        }
      );
      // An operation of the seek can wait for time to pass, and time only passes here
      const limit = clock.realNow() + START_LIMIT_MS;
      while (!done && clock.realNow() < limit) {
        await clock.delay(5);
        if (!done) await clock.step(clock.nextTimer() ?? clock.now() + 16);
      }
      if (!done) failure = `the seek to ${position}s did not end in a minute`;
      const moves = () =>
        page.document
          .getAnimations()
          .some(
            ({ playState, effect }) =>
              playState === 'running' && Number.isFinite(effect?.getComputedTiming().endTime)
          );
      for (
        let passed = 0;
        passed < SETTLE_MS || (untilRest && passed < REST_LIMIT_MS && moves());
        passed += SETTLE_STEP_MS
      ) {
        await clock.step(clock.now() + SETTLE_STEP_MS);
      }
      return {
        ...answer(failure),
        position: engine.position ?? position,
        findings: layoutFindings(page),
      };
    },
    hidesNothing: () => hidesNothing,
    sounds: (from, to) => {
      const zero = origin / 1000;
      return media.sounds(from + zero, to + zero).map(clip => ({
        ...clip,
        start: clip.start - zero,
        end: clip.end === undefined ? undefined : clip.end - zero,
        gains: clip.gains.map(([time, gain]) => [time - zero, gain]),
      }));
    },
  };
}

const page = window as RenderedWindow;
install(page, page.__eligianRenderOptions!);
