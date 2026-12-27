/**
 * What `eligian render` puts in the page of the presentation, before the page's own scripts: the
 * clock, and the errors of the engine and the page, in the shape of the reports of `eligian dev`.
 *
 * Built as `dist/render-page.js`; `render.ts` calls it through `window.__eligianRender`.
 */
import { installClock } from './clock.js';
import { installMedia, type SoundClip } from './media.js';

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

export interface RenderPage {
  /** Waits until the engine plays; that moment is 0 for `step` */
  readonly start: () => Promise<StartAnswer>;
  readonly step: (time: number) => Promise<PageAnswer>;
  /** What is heard in a stretch of time, in seconds since the start */
  readonly sounds: (from: number, to: number) => SoundClip[];
}

interface PageEngine {
  init: () => Promise<unknown>;
  on: (event: 'error', listener: (error: EngineError) => void) => unknown;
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
    EligiusBundled?: { readonly ready?: Promise<unknown> };
    __eligianDevHooks?: ((engine: PageEngine) => void)[];
    __eligianRender?: RenderPage;
  };

/** The engine gets this long to start */
const START_LIMIT_MS = 60_000;
/** With nothing left to load, a start that waits this long waits for a timer */
const STALLED_MS = 100;

/** The class Eligius gives the media element of a timeline */
const TIMELINE_MEDIA = '.eligius-video';

const describe = (value: unknown) => (value instanceof Error ? value.message : String(value));

function install(page: RenderedWindow): void {
  const clock = installClock(page);
  const media = installMedia(page, clock);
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

  page.__eligianRender = {
    start: async () => {
      const sources: string[] = [];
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
      const followed = page.document.querySelector<HTMLMediaElement>(TIMELINE_MEDIA);
      return { ...answer(), mediaLength: followed?.duration, sources: media.sources() };
    },
    step: async time => {
      await clock.step(origin + time);
      return answer();
    },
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

install(window as RenderedWindow);
