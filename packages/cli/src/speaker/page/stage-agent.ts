/**
 * The speaker view's half in the page of the presentation (spec 067, phase 4). Built as
 * `dist/speaker-stage.js` and put in front of the bundle, whose engine it gets through
 * `window.__eligianDevHooks`.
 *
 * It only answers, so it needs no timers: those of a hidden page hardly run.
 */
import type { IEligiusEngine } from 'eligius';
import { PLAYHEAD_KEY } from '../../dev/inspect-messages.js';
import {
  randomId,
  type SpeakerAction,
  type SpeakerMessage,
  type StageState,
  speakerChannelName,
} from './messages.js';

type StageWindow = Window & {
  __eligianSpeakerVersion?: string;
  __eligianDevHooks?: ((engine: IEligiusEngine) => void)[];
  EligiusBundled?: { readonly ready?: Promise<IEligiusEngine> };
};

/** Where the stage was when it was reloaded */
interface Place {
  readonly timeline: string;
  readonly position: number;
  readonly paused: boolean;
}

function needsClick(error: unknown): boolean {
  // A DOMException is an Error too
  for (let current = error; current instanceof Error; ) {
    if (current.name === 'NotAllowedError') return true;
    current = (current as { readonly cause?: unknown }).cause;
  }
  return false;
}

export function installStageAgent(page: StageWindow): void {
  const channel = new BroadcastChannel(speakerChannelName(page.location.href));
  const placeKey = `${channel.name}:place`;
  const stage = randomId();
  const version = page.__eligianSpeakerVersion ?? '';
  /** `eligian dev` puts its own page back after a change */
  const isRestored = page.sessionStorage.getItem(PLAYHEAD_KEY) !== null;

  const follow = (engine: IEligiusEngine) => {
    let isReady = false;
    let isPaused = false;
    let hasEnded = false;
    let hasSpeaker = false;
    let last: { readonly id: string; problem?: StageState['problem']; isDone: boolean } | undefined;

    const tell = () => {
      if (!isReady) return;
      const { duration } = engine;
      const state: StageState = {
        type: 'stage',
        stage,
        version,
        timeline: engine.currentTimelineUri,
        position: hasEnded ? (duration ?? engine.position) : engine.position,
        duration: duration !== undefined && Number.isFinite(duration) ? duration : undefined,
        playing: engine.playState === 'playing',
        ended: hasEnded,
        visible: document.visibilityState === 'visible',
        handled: last?.isDone ? last.id : undefined,
        problem: last?.problem,
      };
      channel.postMessage(state);
    };

    const go = async ({ timeline, position, paused }: Place) => {
      if (timeline === engine.currentTimelineUri) await engine.seek(position);
      else await engine.switchTimeline(timeline, position);
      if (paused) {
        engine.pause();
        isPaused = true;
      } else if (engine.playState !== 'playing') {
        await engine.start();
      }
    };

    const carryOut = async (action: SpeakerAction) => {
      if (action.do === 'pause') engine.pause();
      else if (action.do === 'play') await engine.start();
      else await go({ ...action, paused: isPaused });
    };

    const on: IEligiusEngine['on'] = (event, handler) => engine.on(event, handler);
    on('start', () => {
      isPaused = false;
      hasEnded = false;
      tell();
    });
    on('pause', () => {
      isPaused = true;
      tell();
    });
    on('timelineComplete', () => {
      hasEnded = true;
      tell();
    });
    for (const event of ['seekComplete', 'timelineChange', 'timelineRestart', 'stop'] as const) {
      on(event, () => {
        hasEnded = false;
        tell();
      });
    }
    document.addEventListener('visibilitychange', tell);

    channel.onmessage = ({ data }: MessageEvent<SpeakerMessage>) => {
      if (data.type === 'ask') {
        hasSpeaker = true;
        tell();
        return;
      }
      if (data.type !== 'request' || data.stage !== stage || !isReady) return;
      const request: NonNullable<typeof last> = { id: data.id, isDone: false };
      last = request;
      carryOut(data.action)
        .catch(error => {
          console.error(error);
          request.problem = needsClick(error) ? 'needs-click' : 'failed';
        })
        .finally(() => {
          request.isDone = true;
          tell();
        });
    };

    // A reload during a talk goes on where the stage was
    page.addEventListener('pagehide', () => {
      if (!isReady || !hasSpeaker) return;
      const place: Place = {
        timeline: engine.currentTimelineUri,
        position: engine.position,
        paused: isPaused,
      };
      page.sessionStorage.setItem(placeKey, JSON.stringify(place));
    });

    const ready = async () => {
      await page.EligiusBundled?.ready;
      const saved = page.sessionStorage.getItem(placeKey);
      page.sessionStorage.removeItem(placeKey);
      if (saved && !isRestored) {
        await go(JSON.parse(saved)).catch(error => console.warn(error));
      }
      isReady = true;
      tell();
    };
    // Once the bundle has run to its end, so that `EligiusBundled` is there
    on('initialized', () => void setTimeout(() => void ready().catch(() => {}), 0));
  };

  page.__eligianDevHooks = [...(page.__eligianDevHooks ?? []), follow];
}

installStageAgent(window);
