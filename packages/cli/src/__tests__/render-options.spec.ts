/** `eligian render` (spec 063): its options, the frames, the colours, where the browser is. */
import type { IEngineConfiguration } from 'eligius';
import { describe, expect, it } from 'vitest';
import { browserCandidates, findBrowser } from '../render/browser.js';
import { rgbaToI420 } from '../render/page/i420.js';
import {
  frameRange,
  parseFps,
  parsePosition,
  parseSize,
  whyNotRendered,
} from '../render/render-options.js';

describe('the options', () => {
  it('reads a size, with even sides that H.264 can have', () => {
    expect(parseSize('1920x1080')).toEqual({ width: 1920, height: 1080 });
    for (const wrong of ['1920', '1921x1080', '1920x', '0x0', '8000x4000', '1920 x 1080']) {
      expect(parseSize(wrong), wrong).toBeUndefined();
    }
  });

  it('reads frames per second and positions', () => {
    expect([parseFps('30'), parseFps('0'), parseFps('29.97'), parseFps('x')]).toEqual([
      30,
      undefined,
      undefined,
      undefined,
    ]);
    expect([parsePosition('12.5'), parsePosition('3s'), parsePosition('-1')]).toEqual([
      12.5,
      3,
      undefined,
    ]);
  });
});

describe('frameRange', () => {
  it('has every frame of the timeline by default', () => {
    expect(frameRange(2, 30)).toEqual({ first: 0, end: 60 });
  });

  it('counts no frame too many for a position that is not exact in binary', () => {
    expect(frameRange(10, 30, 0.1, 1.1)).toEqual({ first: 3, end: 33 });
  });

  it('refuses a range outside the timeline', () => {
    expect(frameRange(10, 30, 0, 12)).toMatch(/--to 12 is past the end/);
    expect(frameRange(10, 30, 10)).toMatch(/--from 10 is not before the end/);
    expect(frameRange(10, 30, 5, 4)).toMatch(/--from 5 is not before --to \(4s\)/);
  });
});

describe('whyNotRendered', () => {
  const program = (timeline: object) =>
    ({
      timelines: [{ uri: 'main', type: 'animation', duration: 5, ...timeline }],
    }) as unknown as IEngineConfiguration;

  it('accepts a timeline on the clock of the browser, a video or a recording', () => {
    expect(whyNotRendered(program({}))).toBeUndefined();
    expect(whyNotRendered(program({ type: 'mediaplayer', duration: 0 }))).toBeUndefined();
  });

  it.each([
    ['the keyboard', { positionSource: { systemName: 'KeyboardStepSource' } }, /by the viewer/],
    ['scrolling', { positionSource: { systemName: 'ScrollPositionSource' } }, /by the viewer/],
    ['a menu', { duration: 0 }, /waits for a click/],
  ])('refuses %s', (_, timeline, reason) => {
    expect(whyNotRendered(program(timeline))).toMatch(reason);
  });
});

describe('rgbaToI420', () => {
  /** The three values of a picture of one colour */
  const convert = (...rgb: number[]) => {
    const out = rgbaToI420(
      Uint8ClampedArray.from(Array.from({ length: 4 }, () => [...rgb, 255]).flat()),
      2,
      2
    );
    expect(out).toHaveLength(6);
    return [out[0], out[4], out[5]];
  };

  it('gives the values of BT.709 with the limited range', () => {
    expect(convert(0, 0, 0)).toEqual([16, 128, 128]);
    expect(convert(255, 255, 255)).toEqual([235, 128, 128]);
    expect(convert(255, 0, 0)).toEqual([63, 102, 240]);
    expect(convert(0, 255, 0)).toEqual([173, 42, 26]);
    expect(convert(0, 0, 255)).toEqual([32, 240, 118]);
  });
});

describe('the browser', () => {
  it('is looked for where the installers put it, Chrome first', () => {
    expect(browserCandidates('win32', { PROGRAMFILES: 'C:\\P' })).toEqual([
      'C:\\P\\Google\\Chrome\\Application\\chrome.exe',
      'C:\\P\\Microsoft\\Edge\\Application\\msedge.exe',
    ]);
    expect(browserCandidates('darwin', { HOME: '/Users/x' })[0]).toBe(
      '/Applications/Google Chrome.app/Contents/MacOS/Google Chrome'
    );
    expect(browserCandidates('linux', { PATH: '/usr/bin:/bin' }).slice(0, 2)).toEqual([
      '/usr/bin/google-chrome',
      '/bin/google-chrome',
    ]);
  });

  it('that was named and does not exist is an error', () => {
    expect(() => findBrowser('/no/such/browser')).toThrow('--browser: there is no file');
  });
});
