/**
 * The editor, `eligian check` and `compile` say the same about a program (feature 019): the same
 * errors in the same places, and `compile` fails exactly when there is one.
 */
import { describe, expect, it } from 'vitest';
import { findingsOf } from './parity-helpers.js';

const event = (...operations: string[]) => `
styles "./styles.css"

timeline "Test" in "#box" using raf {
  at 0s..1s [
    ${operations.join('\n    ')}
  ] []
}
`;

/** Name, program, and per error its line and a part of its message */
const PROGRAMS: readonly [string, string, readonly [number, string][]][] = [
  ['a valid program', event('selectElement("#header")', 'addClass("button")'), []],
  [
    'a class that is not in the stylesheet',
    event('selectElement("#header")', 'addClass("nonexistent-class")'),
    [[7, "Unknown CSS class: 'nonexistent-class'"]],
  ],
  [
    'several of them',
    event('selectElement("#box")', 'addClass("invalid1")', 'removeClass("invalid2")'),
    [
      [7, "'invalid1'"],
      [8, "'invalid2'"],
    ],
  ],
  [
    'one in a selector',
    event('selectElement(".parent > .child.invalid")', 'addClass("button")'),
    [[6, "'invalid'"]],
  ],
  [
    'a stylesheet that does not exist',
    event('selectElement("#box")').replace('styles.css', 'does-not-exist.css'),
    [[2, 'does-not-exist.css']],
  ],
  [
    'a stylesheet with a syntax error',
    event('selectElement("#box")').replace('styles.css', 'broken.css'),
    [[2, 'syntax errors']],
  ],
  [
    'an unknown action',
    'timeline "Test" in "#a" using raf {\n  at 0s..1s unknownAction()\n}',
    [[2, 'unknownAction']],
  ],
  ['an operation without what it needs', event('addClass("button")'), [[6, 'selectElement']]],
  [
    'an event without its actions',
    'timeline "Test" in "#a" using raf {\n  at 0s..1s\n}',
    [[3, '']],
  ],
  ['a missing brace', 'timeline "Test" in "#a" using raf\n  at 0s..1s []\n}', [[2, '']]],
];

describe('the editor and the compiler agree', () => {
  it.each(PROGRAMS)('%s', async (_name, source, errors) => {
    const found = await findingsOf(source, { 'broken.css': '.a { color: red' });

    expect(found.check).toEqual(found.editor);

    const inCheck = found.check.filter(({ severity }) => severity === 'error');
    for (const [line, text] of errors) {
      expect(inCheck).toContainEqual(
        expect.objectContaining({ line, message: expect.stringContaining(text) })
      );
    }
    if (errors.length === 0) {
      expect(inCheck).toEqual([]);
      expect(found.compile).toBeUndefined();
    } else {
      expect(inCheck.map(({ message }) => message)).toContain(found.compile);
    }
  });

  it('after a change of the stylesheet', async () => {
    const source = event('selectElement("#box")', 'addClass("added")');
    const before = await findingsOf(source);
    const after = await findingsOf(source, { 'styles.css': '#box {} .added {}' });
    const removed = await findingsOf(source);

    expect(before.check).toHaveLength(1);
    expect(after).toEqual({ editor: [], check: [], compile: undefined });
    expect(removed).toEqual(before);
  });
});
