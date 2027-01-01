import { describe, expect, test } from 'vitest';
import { editDistance, findSimilar } from '../similar-names.js';

describe('editDistance', () => {
  test.each([
    ['button', 'button', 0],
    ['', 'button', 6],
    ['button', 'buttan', 1],
    ['button', 'buttno', 2],
    ['kitten', 'sitting', 3],
    ['Button', 'button', 1],
  ])('%s and %s: %i', (a, b, distance) => {
    expect(editDistance(a, b)).toBe(distance);
    expect(editDistance(b, a)).toBe(distance);
  });
});

describe('findSimilar', () => {
  test('the closest first, in the given order when as close, three at most', () => {
    expect(findSimilar('buton', ['bottom', 'buttons', 'button'])).toEqual(['button', 'buttons']);
    expect(findSimilar('tone', ['tona', 'tonb', 'tonc', 'tond'])).toEqual(['tona', 'tonb', 'tonc']);
  });

  test('a name in another case is the same name', () => {
    expect(findSimilar('primarybutton', ['primaryButton'])).toEqual(['primaryButton']);
  });

  test('a longer name can have more mistakes', () => {
    const events = ['timeline-playtoggle-request', 'timeline-play'];
    expect(findSimilar('timeline-playtoggle-req', events)).toEqual(['timeline-playtoggle-request']);
  });

  test('a name of three letters or fewer has one mistake at most', () => {
    expect(findSimilar('faq', ['map', 'end'])).toEqual([]);
    expect(findSimilar('ens', ['map', 'end'])).toEqual(['end']);
    expect(findSimilar('lti', ['lit', 'ltx', 'tab'])).toEqual(['ltx', 'lit']);
  });
});
