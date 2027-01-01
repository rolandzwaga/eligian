/** The timelines of a compiled program under the names that they have in the source. */
import type { EligianMap } from '@eligian/language';
import type { IEngineConfiguration } from 'eligius';

export type Timeline = IEngineConfiguration['timelines'][number];

export interface NamedTimeline {
  /** In the source. The uri of a video or audio timeline is its file, which another one can share */
  readonly name: string;
  /** In `config.timelines` */
  readonly index: number;
  readonly timeline: Timeline;
}

export const namedTimelines = (
  { timelines }: Pick<IEngineConfiguration, 'timelines'>,
  { timelineNames }: Pick<EligianMap, 'timelineNames'>
): readonly NamedTimeline[] =>
  timelines.map((timeline, index) => ({
    name: timelineNames?.[index] ?? timeline.uri,
    index,
    timeline,
  }));

/** The timeline with this name, else the first one with this uri. */
export const findTimeline = (
  timelines: readonly NamedTimeline[],
  wanted: string
): NamedTimeline | undefined =>
  timelines.find(({ name }) => name === wanted) ??
  timelines.find(({ timeline }) => timeline.uri === wanted);
