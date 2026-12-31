/**
 * What the speaker view (spec 067, phase 4) knows of a presentation: its stops (the routes and
 * marks) and its notes. The notes are in the page of the speaker only, never in the stage's.
 */
import type { EligianMap } from '@eligian/language';
import type { IEngineConfiguration } from 'eligius';

/** A moment to jump to. A mark at the time of a route is the same stop. */
export interface SpeakerStop {
  readonly timeline: string;
  readonly position: number;
  readonly name: string;
}

export interface SpeakerNote {
  readonly timeline: string;
  readonly position: number;
  readonly text: string;
}

export interface SpeakerTimeline {
  readonly uri: string;
  /** Whether time moves it. The keys and the scrollbar have no seconds to show */
  readonly clocked: boolean;
}

export interface SpeakerData {
  readonly title: string;
  readonly language: string;
  readonly timelines: readonly SpeakerTimeline[];
  /** In the order of the timelines, and of time within one */
  readonly stops: readonly SpeakerStop[];
  readonly notes: readonly SpeakerNote[];
}

/** The text of a key such as `menu.start` in the default language. */
function translated(config: IEngineConfiguration, key: string | undefined): string | undefined {
  let found: unknown = config.locales?.[config.language];
  for (const part of key?.split('.') ?? ['']) {
    found =
      typeof found === 'object' ? (found as Record<string, unknown> | null)?.[part] : undefined;
  }
  return typeof found === 'string' ? found : undefined;
}

export function speakerData(
  config: IEngineConfiguration,
  map: Pick<EligianMap, 'marks' | 'notes'>,
  title: string
): SpeakerData {
  const uris = [...new Set(config.timelines.map(({ uri }) => uri))];
  const inOrder = <T extends { readonly timeline: string; readonly position: number }>(
    items: readonly T[]
  ): readonly T[] =>
    uris.flatMap(uri =>
      items.filter(({ timeline }) => timeline === uri).sort((a, b) => a.position - b.position)
    );

  const named: readonly SpeakerStop[] = [
    ...(config.routes ?? []).flatMap(route =>
      'position' in route
        ? [
            {
              // The compiler always writes a position route
              timeline: route.timelineUri,
              position: route.position ?? 0,
              name: translated(config, route.translationKey) ?? route.label ?? route.name,
            },
          ]
        : []
    ),
    ...(map.marks ?? []).map(({ timelineUri, position, name }) => ({
      timeline: timelineUri,
      position,
      name,
    })),
  ];
  const stops = inOrder(named).reduce<readonly SpeakerStop[]>((found, stop) => {
    const last = found[found.length - 1];
    if (last?.timeline !== stop.timeline || last.position !== stop.position) {
      return [...found, stop];
    }
    return [...found.slice(0, -1), { ...last, name: `${last.name} · ${stop.name}` }];
  }, []);

  return {
    title,
    language: config.language,
    timelines: uris.map(uri => {
      const timeline = config.timelines.find(candidate => candidate.uri === uri);
      const source = timeline?.positionSource?.systemName ?? '';
      return { uri, clocked: !/Scroll|Keyboard/.test(source) };
    }),
    stops,
    notes: inOrder(
      (map.notes ?? []).map(({ timelineUri, position, text }) => ({
        timeline: timelineUri,
        position,
        text,
      }))
    ),
  };
}
