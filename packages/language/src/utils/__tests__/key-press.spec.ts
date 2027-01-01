/** What pressing a shortcut of a scenario gives (key-names.ts) */
import { describe, expect, it } from 'vitest';
import { keyPressOf } from '../key-names.js';

describe('keyPressOf', () => {
  it.each([
    ['b', { key: 'b' }],
    [' ', { key: ' ' }],
    ['+', { key: '+' }],
    ['Space', { key: 'Space' }],
    ['ArrowRight', { key: 'ArrowRight' }],
    ['AudioVolumeUp', { key: 'AudioVolumeUp' }],
    ['ctrl+b', { key: 'b', ctrlKey: true }],
    ['Ctrl+Shift+ArrowRight', { key: 'ArrowRight', ctrlKey: true, shiftKey: true }],
    ['cmd+option+é', { key: 'é', metaKey: true, altKey: true }],
    ['ctrl++', { key: '+', ctrlKey: true }],
  ])('%s', (shortcut, press) => expect(keyPressOf(shortcut)).toEqual(press));

  it.each(['', 'ctrl+', 'contrl+b', 'nonsense', 'ctrl+nonsense'])('"%s" is no key', shortcut =>
    expect(keyPressOf(shortcut)).toBeUndefined()
  );
});
