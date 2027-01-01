/** `eligian a11y`: the accessibility of the page itself (spec 065 phase 3) */
import * as fs from 'node:fs';
import * as os from 'node:os';
import * as path from 'node:path';
import { STARTERS, starterFiles } from '@eligian/language';
import type { IEngineConfiguration } from 'eligius';
import { afterAll, afterEach, beforeAll, describe, expect, it, vi } from 'vitest';
import { briefMismatches } from '../mcp/tools/verify-accessibility.js';
import {
  type AccessibilityResult,
  beatPositions,
  checkAccessibility,
  type Walk,
  walkHits,
} from '../render/a11y.js';
import { runA11y, whereFound } from '../render/a11y-command.js';
import { accessibilityFeatures } from '../render/a11y-features.js';
import type { Focused, TabStop } from '../render/page/accessibility.js';
import { namedTimelines } from '../timeline-choice.js';
import { canRender, RENDER_LIMIT_MS } from './render-helpers.js';

let directory: string;
beforeAll(() => {
  directory = fs.realpathSync(fs.mkdtempSync(path.join(os.tmpdir(), 'eligian-a11y-spec-')));
});
afterAll(() => fs.rmSync(directory, { recursive: true, force: true }));

const write = (files: Readonly<Record<string, string>>, folder: string): string => {
  for (const [name, text] of Object.entries(files)) {
    const file = path.join(directory, folder, name);
    fs.mkdirSync(path.dirname(file), { recursive: true });
    fs.writeFileSync(file, text);
  }
  return path.join(directory, folder, 'main.eligian');
};

const timeline = (duration: number, ...ranges: [start: number, end?: number][]) =>
  ({
    duration,
    timelineActions: ranges.map(([start, end]) => ({ duration: { start, end } })),
  }) as unknown as Parameters<typeof beatPositions>[0];

describe('the positions', () => {
  it('are at the end of each beat, before something else starts or ends', () => {
    expect(beatPositions(timeline(10, [2, 4], [6]))).toEqual([1.9, 3.9, 9.9]);
  });

  it('are 0 for a timeline without events', () => {
    expect(beatPositions(timeline(0))).toEqual([0]);
  });

  it('take the items of a list that fills up together', () => {
    expect(beatPositions(timeline(10, [2], [2.2], [2.4]))).toEqual([1.9, 9.9]);
    // These replace each other, so each is looked at
    expect(beatPositions(timeline(10, [2, 2.5], [2.5, 3]))).toEqual([1.9, 2.4, 2.9]);
  });
});

describe('the walk with the Tab key', () => {
  const stop = (selector: string, more: Partial<TabStop> = {}): TabStop => ({
    selector,
    shown: true,
    expected: true,
    ...more,
  });
  const focused = (selector: string, more: Partial<Focused> = {}): Focused => ({
    selector,
    shown: true,
    frame: false,
    ...more,
  });
  const codes = (stops: TabStop[], path: Focused[], end: Walk['end'] = 'around') =>
    walkHits(stops, { path, end }).map(({ code, selector }) => [code, selector]);

  it('finds nothing when every control is reached', () => {
    expect(codes([stop('#a'), stop('#b')], [focused('#a'), focused('#b')])).toEqual([]);
  });

  it('finds a control that is not reached, unless one of its group stands for it', () => {
    expect(
      codes([stop('#a'), stop('#b'), stop('#tab', { expected: false })], [focused('#a')])
    ).toEqual([['a11y-control-not-reached', '#b']]);
  });

  it('finds the control that does not let go', () => {
    expect(
      codes(
        [stop('#a'), stop('#b'), stop('#c')],
        [focused('#a'), focused('#b'), focused('#b')],
        'stuck'
      )
    ).toEqual([['a11y-focus-trapped', '#b']]);
  });

  it('says nothing about what it did not get to (F067)', () => {
    expect(codes([stop('#a'), stop('#b')], [focused('#a')], 'cut')).toEqual([]);
  });

  it('finds a focus that nobody sees, and knows nothing of what is in a frame', () => {
    expect(
      codes([stop('#b')], [focused('#a', { shown: false }), focused('#f', { frame: true })])
    ).toEqual([['a11y-focus-not-visible', '#a']]);
  });
});

describe('what the program has for the brief', () => {
  const featuresOf = (config: IEngineConfiguration) =>
    accessibilityFeatures(config, namedTimelines(config, {}));
  const operation = (systemName: string, operationData = {}) => ({ systemName, operationData });
  const view = (uri: string, ...startOperations: object[]) => ({
    uri,
    timelineActions: [{ name: 'timeline-lifecycle', startOperations }],
  });
  const config = {
    actions: [
      {
        name: 'open',
        startOperations: [
          operation('setFocus'),
          operation('requestAction', { systemName: 'open' }),
          operation('announceToScreenReader'),
        ],
      },
    ],
    timelines: [
      view('hub', operation('requestAction', { systemName: 'open' }), operation('startAction')),
      view('one', operation('addClass')),
      view('two', operation('fromTheHostModule')),
    ],
  } as unknown as IEngineConfiguration;
  const features = featuresOf(config);

  it('follows the actions of on enter, and leaves alone what a host operation may do', () => {
    expect(features).toEqual({
      views: [
        { timeline: 'hub', focus: true, announce: true },
        { timeline: 'one', focus: false, announce: false },
        { timeline: 'two', focus: true, announce: true },
      ],
      captions: false,
      pause: false,
    });
  });

  it('takes a timed event on a video timeline for a caption', () => {
    const film = (...names: string[]) =>
      featuresOf({
        actions: [],
        timelines: [
          {
            uri: 'film.mp4',
            type: 'mediaplayer',
            timelineActions: names.map(name => ({ name, startOperations: [] })),
          },
        ],
      } as unknown as IEngineConfiguration).captions;
    expect(film('timeline-lifecycle')).toBe(false);
    expect(film('timeline-lifecycle', 'caption')).toBe(true);
  });

  it('counts caption files that a visitor can see', () => {
    const film = (settings: object, initActions: readonly object[] = []) =>
      featuresOf({
        actions: [],
        initActions,
        timelines: [
          {
            uri: 'film.mp4',
            type: 'mediaplayer',
            positionSource: { tracks: [{ src: 'en.vtt', srclang: 'en-US' }], ...settings },
            timelineActions: [],
          },
        ],
      } as unknown as IEngineConfiguration).captions;
    const button = {
      startOperations: [{ operationData: { systemName: 'CaptionsToggleController' } }],
    };

    expect(film({})).toBe(false);
    expect(film({ showCaptions: true })).toBe(true);
    expect(film({}, [button])).toBe(true);
  });

  // The values in the form in which a brief has them: a cell of a record is a text
  const answers: Readonly<Record<string, unknown>> = {
    X2: true,
    X3: { focus: 'yes', announce: 'yes' },
    X4: 'captions',
    X5: true,
    D7: 'remove',
    A5: [
      { image: 'hare.svg', alt: 'The hare & the "tree"' },
      { image: 'tree.svg', alt: 'A tree' },
    ],
  };
  const program = {
    features,
    codes: new Set(['a11y-focus-not-visible', 'a11y-motion-without-reduced']),
    text: '<img alt="The hare &amp;\n the &quot;tree&quot;">',
  };

  it('is compared with each answer', () => {
    const found = briefMismatches(id => answers[id], program);
    expect(found.map(text => text.slice(0, 2))).toEqual(['X2', 'X3', 'X3', 'X4', 'X5', 'D7', 'A5']);
    expect(found[1]).toBe('X3 (move the focus): no setFocus in the on enter of "one"');
    expect(found[6]).toContain('"A tree", of tree.svg');
  });

  it('asks for no focus move where the brief says no', () => {
    const no = { X3: { focus: 'no', announce: 'no' } } as Readonly<Record<string, unknown>>;
    expect(briefMismatches(id => no[id], program)).toEqual([]);
  });

  it.each([
    ['Load < 5 ms', '<img alt="Load &lt; 5 ms">'],
    ['A café', '<img alt="A caf&eacute;">'],
    ['A café', '{ "alt": "A caf\\u00e9" }'],
    ["The team's desk", '<img alt="The team&#x27;s desk">'],
  ])('finds the alt text %s in %s (F079)', (alt, text) => {
    const value = (id: string) => (id === 'A5' ? [{ image: 'x.png', alt }] : undefined);
    expect(briefMismatches(value, { ...program, text })).toEqual([]);
  });

  it('is fine when the brief asks for nothing, or the program has it', () => {
    expect(briefMismatches(() => undefined, program)).toEqual([]);
    expect(
      briefMismatches(id => answers[id], {
        features: { ...features, views: features.views.slice(0, 1), captions: true, pause: true },
        codes: new Set(),
        text: `${program.text} "A tree"`,
      })
    ).toEqual([]);
  });
});

describe('the options of eligian a11y', () => {
  afterEach(() => vi.restoreAllMocks());

  it.each([
    [{ size: '3x3', format: 'pretty' }, '--size must be'],
    [{ size: '320x180', format: 'xml' }, '--format must be one of'],
    [{ size: '320x180', format: 'json' }, 'no .eligian program matches'],
  ])('%j is refused with exit code 2', async (options, message) => {
    const error = vi.spyOn(console, 'error').mockImplementation(() => {});
    expect(await runA11y(['nowhere/*.eligian'], options)).toBe(2);
    expect(error.mock.calls.join()).toContain(message);
  });

  it('without a browser says so, and fails', async () => {
    const main = write(
      {
        'page.html': '<p id="page">Text</p>',
        'main.eligian':
          'layout "./page.html"\ntimeline "main" in "#page" using raf duration 1s {}\n',
      },
      'no-browser'
    );
    const log = vi.spyOn(console, 'log').mockImplementation(() => {});
    const options = { size: '320x180', format: 'json', browser: path.join(directory, 'none') };
    expect(await runA11y([main], options)).toBe(1);
    const { files } = JSON.parse(String(log.mock.calls[0]?.[0]));
    expect(files).toMatchObject([{ file: main, findings: [], features: { pause: false } }]);
    expect(files[0].skipped).toContain('there is no file');
  });

  it('names a few elements and counts the rest', () => {
    expect(
      whereFound({
        selectors: ['#a', '#b', '#c', '#d'],
        wcag: ['1.4.3'],
        timeline: 'main',
        position: 1.9000001,
        positions: 3,
      })
    ).toBe('on #a, #b, #c and 1 more; at 1.9 s of "main" and 2 other positions (WCAG 1.4.3)');
  });
});

const FILM = path.resolve(import.meta.dirname, '../../../../examples/race/race.mp4');

const PAGE = (part: { hidden: string; reduced: string; grey: string }) => `
body { margin: 0; background: #fff; color: #111; }
#late { opacity: 0; transition: opacity 3s; ${part.hidden} }
#late.on { opacity: 1; visibility: inherit; }
#mover { opacity: 0; animation: in 1s forwards; }
@keyframes in { from { transform: translateX(-50px); } to { opacity: 1; transform: none; } }
@media (prefers-reduced-motion: reduce) { #mover { animation: none; ${part.reduced} } }
#small { color: ${part.grey}; }
#picture { background: linear-gradient(#fff, #eee); }
`;
const LAYOUT = (part: { button: string; list: string; index: string }) => `<div id="page">
  <button type="button" id="first">First</button>
  <button type="button" id="late">Late</button>
  <button type="button" id="icon"${part.button}></button>
  <button type="button" id="skipped"${part.index}>Skipped</button>
  <p id="mover">It moves in</p>
  <p id="small">A small text</p>
  <p id="picture">On a gradient</p>
  <ul>${part.list}</ul>
</div>`;
const PROGRAM = `layout "./page.html"
styles "./page.css"

timeline "main" in "#page" using raf duration 6s {
  at 2s.. target "#late" [ addClass("on") ] [ removeClass("on") ]
}
`;

describe.skipIf(!canRender)('the page', () => {
  const check = (main: string): Promise<AccessibilityResult> =>
    checkAccessibility(main, { width: 640, height: 480 });

  it(
    'has each finding once, with its elements, its first position and its place',
    async () => {
      const main = write(
        {
          'main.eligian': PROGRAM,
          'page.html': LAYOUT({ button: '', list: '<div>x</div>', index: ' tabindex="-1"' }),
          'page.css': PAGE({ hidden: '', reduced: '', grey: '#999' }),
        },
        'bad'
      );
      const { findings, review, timelines, skipped } = await check(main);
      expect(skipped).toBeUndefined();
      expect(timelines).toEqual([{ name: 'main', positions: 2 }]);
      const found = Object.fromEntries(
        findings.map(({ code, selectors, position, positions, place }) => [
          code,
          [selectors, position, positions, path.basename(place.file), place.line],
        ])
      );
      expect(found).toEqual({
        'a11y-button-name': [['#icon'], 1.9, 2, 'page.html', 4],
        'a11y-color-contrast': [['#small'], 1.9, 2, 'page.html', 7],
        'a11y-list': [['#page > ul:nth-child(8)'], 1.9, 2, 'page.html', 1],
        // At 2 s it is there; half-faded texts are not measured, so it has no contrast finding
        'a11y-focus-not-visible': [['#late'], 1.9, 1, 'page.html', 3],
        'a11y-control-not-reached': [['#skipped'], 1.9, 2, 'page.html', 5],
        'a11y-reduced-motion-hides': [['#mover'], 1.9, 2, 'page.html', 6],
      });
      expect(findings.find(({ code }) => code === 'a11y-color-contrast')).toMatchObject({
        wcag: ['1.4.3'],
        message: expect.stringContaining('4.5:1'),
      });
      // Not a finding, and not passed either
      expect(review.map(({ code, selectors }) => [code, selectors])).toEqual([
        ['a11y-color-contrast', ['#picture']],
      ]);
    },
    RENDER_LIMIT_MS
  );

  it(
    'has none when they are corrected',
    async () => {
      const main = write(
        {
          'main.eligian': PROGRAM,
          'page.html': LAYOUT({ button: ' aria-label="Icon"', list: '<li>x</li>', index: '' }),
          'page.css': PAGE({ hidden: 'visibility: hidden;', reduced: 'opacity: 1;', grey: '#555' }),
        },
        'good'
      );
      expect((await check(main)).findings).toEqual([]);
    },
    RENDER_LIMIT_MS
  );

  it(
    'that breaks fails alone: the other programs are checked',
    async () => {
      const part = { 'page.html': '<div id="page"></div>', 'main.eligian': '' };
      const program = (operation: string) =>
        `layout "./page.html"
extensions "./host.js" { operation hello() }
timeline "main" in "#page" using raf { at 0s..1s [ ${operation} ] }
`;
      const host = {
        'host.js': `export const operations = {
  hello: data => {
    Object.defineProperty(document, 'querySelector', { value() { throw new Error('boom'); } });
    return data;
  },
};
`,
      };
      const broken = write({ ...part, ...host, 'main.eligian': program('hello()') }, 'broken');
      const sound = write(
        { ...part, ...host, 'main.eligian': program('selectElement("#page")') },
        'sound'
      );
      const log = vi.spyOn(console, 'log').mockImplementation(() => {});
      try {
        const options = { size: '640x480', format: 'json' };
        expect(await runA11y([broken, sound], options)).toBe(1);
        const { files } = JSON.parse(String(log.mock.calls[0]?.[0]));
        expect(files).toMatchObject([
          { file: broken, failure: expect.stringContaining('boom') },
          { file: sound, findings: [] },
        ]);
      } finally {
        log.mockRestore();
      }
    },
    RENDER_LIMIT_MS
  );

  it(
    'is walked to its end, whatever takes more than one press (F067)',
    async () => {
      const dates = [1, 2, 3].map(
        n => `<label for="d${n}">Date ${n}</label><input type="date" id="d${n}">`
      );
      const buttons = Array.from(
        { length: 220 },
        (_, n) => `<button style="font-size:30px">Button ${n}</button>`
      );
      const main = write(
        {
          'main.eligian':
            'layout "./page.html"\ntimeline "main" in "#page" using raf duration 1s { on enter [ selectElement("#page") ] }',
          'page.html': `<div id="page">${dates.join('')}<div id="box" style="height:40px;overflow:auto"><p style="height:200px">text</p></div>${buttons.join('')}</div>`,
        },
        'long'
      );
      expect((await check(main)).findings).toEqual([]);
    },
    RENDER_LIMIT_MS
  );

  it(
    'does not hold what a keydown listener holds',
    async () => {
      const main = write(
        {
          'main.eligian': `layout "./page.html"
extensions "./host.js" { operation hold(selector: string) }
timeline "main" in "#page" using raf duration 1s { on enter [ hold("#b") ] }
`,
          'page.html':
            '<div id="page"><button id="a">A</button><button id="b">B</button><button id="c">C</button></div>',
          'host.js': `export const operations = {
  hold: ({ selector, ...data }) => {
    document.querySelector(selector).addEventListener('keydown', event => event.preventDefault());
    return data;
  },
};
`,
        },
        'trap'
      );
      const { findings } = await check(main);
      expect(findings.map(({ code, selectors }) => [code, selectors])).toEqual([
        ['a11y-focus-trapped', ['#b']],
      ]);
    },
    RENDER_LIMIT_MS
  );

  it.each([
    ...STARTERS.map(({ name }) => ({ name, routes: false })),
    { name: 'chapters' as const, routes: true },
  ])(
    'of the starter $name (routes: $routes) has no finding',
    async ({ name, routes }) => {
      const files = starterFiles(name, { title: 'Test', routes });
      // The film that the author still has to add
      if (name === 'video') {
        const media = path.join(directory, `starter-${name}-${routes}`, 'media');
        fs.mkdirSync(media, { recursive: true });
        fs.copyFileSync(FILM, path.join(media, 'intro.mp4'));
      }
      const { findings } = await check(write(files, `starter-${name}-${routes}`));
      expect(findings).toEqual([]);
    },
    RENDER_LIMIT_MS
  );
});
