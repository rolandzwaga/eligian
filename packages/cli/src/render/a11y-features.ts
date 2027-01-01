/**
 * What a compiled program has for the accessibility answers of a brief (spec 065 phase 3):
 * `eligian_verify` puts the two next to each other. Read from the configuration, so it needs no
 * browser.
 */
import { isBuiltInOperation } from '@eligian/language';
import type { IEngineConfiguration } from 'eligius';
import type { NamedTimeline } from '../timeline-choice.js';

export interface AccessibilityFeatures {
  /** What the `on enter` of each timeline does for who does not see the view change */
  readonly views: readonly {
    readonly timeline: string;
    readonly focus: boolean;
    readonly announce: boolean;
  }[];
  /**
   * The `captions` of a timeline, when they show or something switches them on, a
   * `SubtitlesController`, or something timed on a video or audio timeline: a caption can be an
   * element that is shown for a while
   */
  readonly captions: boolean;
  /** Something that pauses the presentation */
  readonly pause: boolean;
}

type Operation = {
  readonly systemName: string;
  readonly operationData?: unknown;
};

/** The name of the timeline action `on enter` / `on leave` compile to */
const LIFECYCLE_ACTION = 'timeline-lifecycle';
const PAUSES = /"(?:PlayToggleController|timeline-pause-request|timeline-play-toggle-request)"/;
const SHOWS_CAPTIONS = /"showCaptions":true|"CaptionsToggleController"|"captions-toggle-request"/;

export function accessibilityFeatures(
  config: IEngineConfiguration,
  timelines: readonly NamedTimeline[]
): AccessibilityFeatures {
  const actions = new Map((config.actions ?? []).map(action => [action.name, action]));

  /** The names of the operations, with those of the actions they start */
  const namesOf = (operations: readonly Operation[], started: readonly string[] = []): string[] =>
    operations.flatMap(({ systemName, operationData }) => {
      const name = (operationData as { systemName?: unknown } | undefined)?.systemName;
      if (systemName !== 'requestAction' || typeof name !== 'string') return [systemName];
      const action = started.includes(name) ? undefined : actions.get(name);
      return action ? namesOf(action.startOperations, [...started, name]) : [];
    });

  const text = JSON.stringify(config);
  return {
    views: timelines.map(({ name: timeline, timeline: { timelineActions } }) => {
      const names = namesOf(
        timelineActions
          .filter(({ name }) => name === LIFECYCLE_ACTION)
          .flatMap(({ startOperations }) => startOperations)
      );
      // An operation of the host module may do either
      const unknown = names.some(name => !isBuiltInOperation(name));
      return {
        timeline,
        focus: unknown || names.includes('setFocus'),
        announce: unknown || names.includes('announceToScreenReader'),
      };
    }),
    captions:
      (text.includes('"tracks":') && SHOWS_CAPTIONS.test(text)) ||
      text.includes('"SubtitlesController"') ||
      config.timelines.some(
        ({ type, timelineActions }) =>
          type === 'mediaplayer' && timelineActions.some(({ name }) => name !== LIFECYCLE_ACTION)
      ),
    pause: PAUSES.test(text),
  };
}
