/** Which player controls `eligian render` hides (spec 063). */
import { JSDOM } from 'jsdom';
import { afterEach, describe, expect, it } from 'vitest';
import { type HideOptions, installControls } from '../render/page/controls.js';

let dom: JSDOM | undefined;

const CONTROLS = { fills: ['#fill'], stages: ['#stage'] };

function open(html: string, options: HideOptions = { controls: CONTROLS }) {
  dom = new JSDOM(`<body>${html}</body>`);
  const page = dom.window as unknown as Window & typeof globalThis;
  installControls(page, options);
  return page;
}

/** The ids of what is hidden, by itself and not by its parent */
const hidden = ({ document }: Window) =>
  [...document.querySelectorAll('[data-eligian-hidden]')].map(({ id }) => id);

afterEach(() => dom?.window.close());

describe('the player controls', () => {
  it.each([
    [
      'a bar with its buttons and its time',
      '<div id="stage"></div><div id="player"><button>Play</button><input type="range"><output>0:01</output></div>',
      ['player'],
    ],
    ['a bar on its own', '<div id="stage"></div><progress id="bar"></progress>', ['bar']],
    [
      'the element of a ProgressbarController, with its track',
      '<div id="stage"></div><div id="track"><div id="fill"></div></div>',
      ['track'],
    ],
    [
      'only the bar when there is something else beside it',
      '<div id="stage"></div><div id="row"><progress id="bar"></progress><p>Text</p></div>',
      ['bar'],
    ],
    [
      'only the bar when its parent has text',
      '<div id="stage"></div><div id="row">Loaded <progress id="bar"></progress></div>',
      ['bar'],
    ],
    [
      'never the part a timeline plays in',
      '<div id="all"><div id="stage"><button>Card</button></div><input type="range" id="bar"></div>',
      ['bar'],
    ],
    ['nothing without a bar', '<div id="stage"></div><div id="row"><button>Go</button></div>', []],
  ])('hides %s', (_, html, expected) => {
    expect(hidden(open(html))).toEqual(expected);
  });

  it('are kept with data-eligian-keep, on the bar or around it', () => {
    const bar = '<input type="range" id="bar">';
    expect(hidden(open(`<div data-eligian-keep>${bar}</div>`))).toEqual([]);
    expect(
      hidden(
        open(`<div id="player">${bar}<div><progress data-eligian-keep></progress></div></div>`)
      )
    ).toEqual(['bar']);
  });

  it('are hidden too when they come later', async () => {
    const page = open('<div id="stage"></div><div id="player"></div>');
    page.document.querySelector('#player')!.innerHTML = '<button>Play</button><input type="range">';
    await Promise.resolve();
    expect(hidden(page)).toEqual(['player']);
  });

  it('of the browser go from a video', () => {
    const { document } = open('<div id="stage"><video controls></video></div>');
    expect(document.querySelector('video')!.controls).toBe(false);
  });

  it('do not stop at a selector that is not one yet', () => {
    const controls = { fills: ['$operationdata.selector', '#fill'], stages: ['#stage'] };
    expect(hidden(open('<div id="fill"></div>', { controls }))).toEqual(['fill']);
  });
});

describe('the mark for the stylesheet', () => {
  it('is on <html>, but not with --keep-controls: then the page is as it is on the web', () => {
    const marked = ({ document }: Window) =>
      document.documentElement.hasAttribute('data-eligian-render');
    expect(marked(open(''))).toBe(true);
    const kept = open('<progress id="bar"></progress><p>Text</p>', { hidden: 'p' });
    expect(marked(kept)).toBe(false);
    expect(hidden(kept)).toEqual([]);
    expect(kept.getComputedStyle(kept.document.querySelector('p')!).display).toBe('none');
  });
});
