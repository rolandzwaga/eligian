import { describe, expect, it } from 'vitest';
import { addressOf, fileType, isLocalAddress, splitAddress } from '../src/index.js';

describe('isLocalAddress', () => {
  it.each(['a.png', './a.png', '../a b.png', '/a.png', 'C:/media/a.mp4'])(
    '%s names a file',
    address => expect(isLocalAddress(address)).toBe(true)
  );

  it.each([
    '',
    '#id',
    '//cdn.example.com/a.png',
    'https://example.com/a.png',
    'HTTPS://example.com/a.png',
    'data:image/png;base64,AA',
    'blob:https://x/1',
    undefined,
    1,
  ])('%s does not', address => expect(isLocalAddress(address)).toBe(false));
});

describe('splitAddress', () => {
  it.each([
    ['a%20b.png?v=2#x', 'a b.png', '?v=2#x'],
    ['icons.svg#home?', 'icons.svg', '#home?'],
    ['100%.png', '100%.png', ''],
  ])('%s', (address, file, suffix) => {
    expect(splitAddress(address)).toEqual({ file, suffix });
  });

  it('gives a file back that addressOf made an address of', () => {
    const file = `assets/50% "of" #1? it's (new).png`;
    expect(addressOf(file)).not.toMatch(/['"#?]/);
    expect(splitAddress(addressOf(file))).toEqual({ file, suffix: '' });
  });
});

describe('fileType', () => {
  it.each([
    ['./clip.m4v', { kind: 'video', mime: 'video/mp4' }],
    ['a.OGV?v=1', { kind: 'video', mime: 'video/ogg' }],
    ['.flac', { kind: 'audio', mime: 'audio/flac' }],
    ['live.m3u8', { kind: 'stream', mime: 'application/x-mpegURL' }],
    ['notes.txt', undefined],
    ['png', undefined],
  ])('%s', (file, type) => expect(fileType(file)).toEqual(type));

  it('an .ogg is sound, unless the caller plays it as a video', () => {
    expect(fileType('a.ogg')?.mime).toBe('audio/ogg');
    expect(fileType('a.ogg', 'video')).toEqual({ kind: 'video', mime: 'video/ogg' });
  });
});
