/** Names and values of attributes that a browser or a screen reader does not know (spec 072) */
import { describe, expect, test } from 'vitest';
import { attributeProblem } from '../attributes.js';

describe('what it does not know', () => {
  test.each([
    ['aria-hiden', undefined, "there is no attribute 'aria-hiden'", 'aria-hidden'],
    [
      'aria-hidden',
      'yes',
      "'aria-hidden' has no value 'yes', only true, false, undefined",
      undefined,
    ],
    ['aria-live', 'asertive', "'aria-live' has no value 'asertive'", 'assertive'],
    ['aria-valuenow', 'half', "'aria-valuenow' takes a number, not 'half'", undefined],
    ['role', 'buton', "there is no role 'buton'", 'button'],
    ['role', 'group regon', "there is no role 'regon'", 'region'],
    ['tilte', 'x', "there is no attribute 'tilte'", 'title'],
    ['className', 'x', "there is no attribute 'classname'", 'class'],
    ['disabled', 'false', "'disabled' is on as soon as it is there", undefined],
  ])('%s=%j', (name, value, reason, first) => {
    const problem = attributeProblem(name, value);
    expect(problem?.reason).toContain(reason);
    expect(problem?.suggestions[0]).toBe(first);
  });
});

test.each([
  ['aria-hidden', 'true'],
  ['aria-current', 'page'],
  ['aria-label', 'yes'],
  ['aria-valuenow', '5'],
  ['aria-hidden', undefined],
  ['role', 'doc-chapter'],
  ['role', 'none presentation'],
  ['disabled', ''],
  ['disabled', undefined],
  ['hidden', 'until-found'],
  ['data-tilte', 'x'],
  ['viewBox', '0 0 1 1'],
  ['whatever', 'x'],
  ['TITLE', 'x'],
])('knows %s=%j, or has no idea', (name, value) => {
  expect(attributeProblem(name, value)).toBeUndefined();
});
