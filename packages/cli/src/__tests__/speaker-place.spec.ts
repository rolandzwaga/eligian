/** Spec 067, phase 4: the stops and notes of a build, and where the stage is among them. */
import type { IEngineConfiguration } from 'eligius';
import { describe, expect, test } from 'vitest';
import {
  clockText,
  currentNote,
  currentStop,
  nextNote,
  nextStop,
  previousStop,
} from '../speaker/page/place.js';
import { type SpeakerData, speakerData } from '../speaker/speaker-data.js';

const location = { file: 'main.eligian', line: 1, column: 1, length: 1 };

const config = {
  language: 'nl-NL',
  locales: { 'nl-NL': { menu: { start: 'Begin' } }, 'en-US': { menu: { start: 'Start' } } },
  timelines: [
    { uri: 'one', type: 'animation' },
    { uri: 'silent', type: 'animation' },
    { uri: 'deck', type: 'animation', positionSource: { systemName: 'KeyboardStepSource' } },
  ],
  routes: [
    { name: 'deck', timelineUri: 'deck', position: 0 },
    { name: 'later', timelineUri: 'one', position: 9, label: 'Later' },
    { name: 'start', timelineUri: 'one', position: 0, translationKey: 'menu.start' },
  ],
} as unknown as IEngineConfiguration;

const data: SpeakerData = speakerData(
  config,
  {
    marks: [
      { name: 'reveal', timelineUri: 'one', position: 9, location },
      { name: 'middle', timelineUri: 'one', position: 4, location },
    ],
    notes: [
      { text: 'second', timelineUri: 'one', position: 5, location },
      { text: 'first', timelineUri: 'one', position: 1, location },
    ],
  },
  'Talk'
);

const names = (at: { timeline: string; position: number }) =>
  [previousStop, currentStop, nextStop].map(find => find(data, at)?.name);

describe('the speaker view', () => {
  test('has the routes and marks as stops, in the order of the presentation', () => {
    expect(data.stops.map(({ timeline, position, name }) => [timeline, position, name])).toEqual([
      ['one', 0, 'Begin'],
      ['one', 4, 'middle'],
      // One moment is one stop, or Next would stay where it is
      ['one', 9, 'Later · reveal'],
      ['deck', 0, 'deck'],
    ]);
    expect(data.timelines).toEqual([
      { uri: 'one', clocked: true },
      { uri: 'silent', clocked: true },
      { uri: 'deck', clocked: false },
    ]);
  });

  test.each([
    [{ timeline: 'one', position: 0 }, [undefined, 'Begin', 'middle']],
    // A clock that was sent to 4 s may read a little less
    [{ timeline: 'one', position: 3.999 }, ['Begin', 'middle', 'Later · reveal']],
    [{ timeline: 'one', position: 20 }, ['middle', 'Later · reveal', 'deck']],
    [{ timeline: 'silent', position: 1 }, ['Later · reveal', undefined, 'deck']],
    [{ timeline: 'deck', position: 3 }, ['Later · reveal', 'deck', undefined]],
  ])('at %o the stops around it are %o', (at, expected) => {
    expect(names(at)).toEqual(expected);
  });

  test('a note stays until the next one of its timeline', () => {
    const notesAt = (timeline: string, position: number) =>
      [currentNote, nextNote].map(find => find(data, { timeline, position })?.text);
    expect(notesAt('one', 0)).toEqual([undefined, 'first']);
    expect(notesAt('one', 4)).toEqual(['first', 'second']);
    expect(notesAt('one', 9)).toEqual(['second', undefined]);
    expect(notesAt('deck', 9)).toEqual([undefined, undefined]);
  });

  test('times are read as on a clock', () => {
    expect([0, 59.9, 245, 3729, -1].map(clockText)).toEqual([
      '0:00',
      '0:59',
      '4:05',
      '1:02:09',
      '0:00',
    ]);
  });
});
