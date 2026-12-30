import { describe, expect, test } from 'vitest';
import { whatDroppedSelection } from '../agent/selection.js';
import { editorLink, placeOf } from '../panel/source-link.js';
import type { TracedOperation } from '../protocol.js';

describe('editor links', () => {
  test.each([
    ['F:\\a b\\c#1.eligian', 'vscode://file/F:/a%20b/c%231.eligian:3:5'],
    ['/home/me/x.eligian', 'vscode://file/home/me/x.eligian:3:5'],
    // The page tells the path: nothing on another computer, nothing relative
    ['\\\\server\\share\\x.eligian', undefined],
    ['//server/share/x.eligian', undefined],
    ['C:\\\\server\\x', undefined],
    ['x.eligian', undefined],
    ['/.//server/share/x.eligian', undefined],
    ['C:/../..//server/share/x.eligian', undefined],
    ['/a/..//server/share/x.eligian', undefined],
    ['/a//x.eligian', undefined],
    ['javascript:alert(1)', undefined],
  ])('%s', (file, expected) => {
    expect(editorLink('vscode', file, 3, 5)).toBe(expected);
  });

  test('an id of the page never reaches the prototype', () => {
    const sources = { version: 1, files: [], actions: {}, marks: [] } as const;

    expect(placeOf(sources, 'constructor')).toBeNull();
    expect(placeOf(null, 'a')).toBeNull();
  });
});

describe('what dropped the selected element', () => {
  const operation = (
    seq: number,
    before: string | null,
    after: string | null,
    over: Partial<TracedOperation> = {}
  ) =>
    ({
      seq,
      run: 1,
      caller: null,
      status: 'done',
      values: [{ key: 'selectedElement', before, after, own: false }],
      ...over,
    }) as unknown as TracedOperation;

  test('looks before the call when the own run never had one', () => {
    const drop = operation(1, 'a', null);
    const call = operation(2, null, null);
    const inner = operation(3, null, null, { run: 2, caller: 2 });

    expect(whatDroppedSelection([drop, call, inner], inner)).toBe(drop);
  });

  test('is nothing when there is one, or never was', () => {
    const drop = operation(1, 'a', null);
    const selected = operation(3, 'b', 'b');
    const never = operation(4, null, null, { run: 2 });

    expect(whatDroppedSelection([drop, selected], selected)).toBeUndefined();
    expect(whatDroppedSelection([drop, never], never)).toBeUndefined();
  });
});
