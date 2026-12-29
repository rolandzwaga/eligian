/**
 * The accessibility check (spec 065 phase 2): per code a fixture that is reported and the ones
 * next to it that must stay silent. Every program is compiled from files in a temporary directory.
 */
import * as fs from 'node:fs';
import * as os from 'node:os';
import * as path from 'node:path';
import { EmptyFileSystem, URI } from 'langium';
import { afterEach, beforeEach, describe, expect, it } from 'vitest';
import { hostModuleOf } from '../../compiler/operations/host-operations.js';
import { tryCompileProgramWithMap } from '../../compiler/pipeline.js';
import { createEligianServices } from '../../eligian-module.js';
import type { Program } from '../../generated/ast.js';
import { checkProgramAccessibility } from '../a11y-check.js';

const { LangiumDocumentFactory, DocumentBuilder } =
  createEligianServices(EmptyFileSystem).shared.workspace;

let dir: string;
beforeEach(() => {
  dir = fs.mkdtempSync(path.join(os.tmpdir(), 'eligian-a11y-'));
});
afterEach(() => fs.rmSync(dir, { recursive: true, force: true }));

interface Files {
  readonly layout?: string;
  readonly css?: string;
  readonly [file: string]: string | undefined;
}

/** Check a program with a layout (layout.html), a stylesheet (s.css) and other files */
async function check(
  body: string,
  { layout = '<div id="stage"></div>', css = '', ...others }: Files
) {
  const files = Object.entries({ 'layout.html': layout, 's.css': css, ...others });
  for (const [name, content = ''] of files) {
    const target = path.join(dir, name);
    fs.mkdirSync(path.dirname(target), { recursive: true });
    fs.writeFileSync(target, content);
  }
  const file = path.join(dir, 'main.eligian');
  const source = `layout "./layout.html"\nstyles "./s.css"\n${body}`;
  const document = LangiumDocumentFactory.fromString<Program>(source, URI.file(file));
  await DocumentBuilder.build([document]);
  const program = document.parseResult.value;
  const compiled = tryCompileProgramWithMap(program, file);
  if (!compiled) throw new Error(`Does not compile:\n${source}`);
  return checkProgramAccessibility(file, { ...compiled, host: hostModuleOf(program), program });
}

const found = async (body: string, files: Files) =>
  (await check(body, files)).map(
    d => `${path.basename(d.file)}:${d.line}:${d.column} ${d.code.replace('a11y-', '')}`
  );

/** A timeline with these statements in `on enter` */
const enter = (...statements: string[]) =>
  `timeline "t" in "#stage" using raf {\n  on enter [\n    ${statements.join('\n    ')}\n  ]\n  at 0s..1s [ selectElement("#stage") ]\n}`;
const EMPTY = enter('selectElement("#stage")');
const stage = (html: string) => `<div id="stage">\n${html}\n</div>`;

describe('a11y-image-without-alt', () => {
  it('reports an image in the layout and in an HTML import, at its tag', async () => {
    const body = `import card from "./card.html"\n${EMPTY}`;
    const [first, second, ...rest] = await check(body, {
      layout: stage('  <img src="hare.svg">'),
      'card.html': '<p>\n<IMG src="a.png"></p>',
    });
    expect([first, second].map(d => [path.basename(d.file), d.line, d.column])).toEqual([
      ['layout.html', 2, 3],
      ['card.html', 2, 1],
    ]);
    expect([first.endLine, first.endColumn, first.severity]).toEqual([2, 7, 'warning']);
    expect(rest).toEqual([]);
  });

  it.each([
    ['decoration', '<img src="a.svg" alt="">'],
    ['a text', '<img src="a.svg" alt="A hare">'],
    ['an aria-label', '<img src="a.svg" aria-label="A hare">'],
    ['a role that takes it out', '<img src="a.svg" role="presentation">'],
    ['hidden from readers', '<span aria-hidden="true"><img src="a.svg"></span>'],
    ['in a template', '<template><img src="a.svg"></template>'],
  ])('says nothing about %s', async (_, html) => {
    expect(await found(EMPTY, { layout: stage(html) })).toEqual([]);
  });

  it('says nothing when the program sets the alt', async () => {
    const layout = stage('<img id="hare" src="a.svg">');
    const set = (attributes: string) =>
      enter('selectElement("#hare")', `setElementAttributes(${attributes})`);
    expect(await found(set('{ alt: "A hare" }'), { layout })).toEqual([]);
    expect(await found(set('{ width: "80" }'), { layout })).toEqual([
      'layout.html:2:1 image-without-alt',
    ]);
  });
});

describe('a11y-control-without-name', () => {
  it.each([
    ['a button', '<button type="button" class="next"></button>'],
    [
      'a button with a silent icon',
      '<button><svg aria-hidden="true"><title>x</title></svg></button>',
    ],
    ['a link', '<a href="#x"> </a>'],
    ['a slider', '<input type="range" id="bar">'],
    ['a field with an empty label', '<label for="n"></label><input id="n">'],
    ['a list', '<select></select>'],
  ])('reports %s', async (_, html) => {
    expect((await check(EMPTY, { layout: stage(html) })).map(d => d.code)).toEqual([
      'a11y-control-without-name',
    ]);
  });

  it.each([
    ['its text', '<button><b>Next</b></button>'],
    ['aria-label', '<button aria-label="Next"></button>'],
    ['the alt of its image', '<button><img src="a.svg" alt="Next"></button>'],
    ['a label around it', '<label>Name <input></label>'],
    ['a label for it', '<label for="n">Name</label><input id="n">'],
    ['a placeholder', '<input placeholder="Your name">'],
    ['its type', '<input type="submit"><input type="hidden">'],
    ['its value', '<input type="button" value="Next">'],
    ['a NavigationController', '<a href="#" data-route="intro"></a>'],
    ['an anchor that is no link', '<a id="top"></a>'],
  ])('says nothing when it has a name from %s', async (_, html) => {
    expect(await found(EMPTY, { layout: stage(html) })).toEqual([]);
  });

  it('reports a button with an image without alt once, at the image', async () => {
    expect(await found(EMPTY, { layout: stage('<button><img src="a.svg"></button>') })).toEqual([
      'layout.html:2:9 image-without-alt',
    ]);
  });

  const layout = stage('<button id="play"><span id="in"></span></button>');
  it.each([
    ['a text', 'selectElement("#play")', 'setElementContent("Play")'],
    ['a text in a child', 'selectElement("#in")', 'setElementContent("Play")'],
    ['a text around it', 'selectElement("#stage")', 'setElementContent("<p>x</p>")'],
    ['an aria-label', 'selectElement("#play")', 'setElementAttributes({ "aria-label": "Play" })'],
    ['a label', 'selectElement("#in")', 'addController("LabelController", "play")'],
    [
      'the labels of a play button',
      'selectElement("#play")',
      'addController("PlayToggleController", "play", "pause")',
    ],
  ])('says nothing when the program gives it %s', async (_, ...statements) => {
    expect(await found(enter(...statements), { layout })).toEqual([]);
  });

  it('reports what a controller does not name', async () => {
    const name = 'control-without-name';
    expect(
      await found(enter('selectElement("#play")', 'addController("PlayToggleController")'), {
        layout,
      })
    ).toEqual([`layout.html:2:1 ${name}`]);
    expect(
      await found(enter('selectElement("#bar")', 'addController("ScrubberController")'), {
        layout: stage('<input type="range" id="bar">'),
      })
    ).toEqual([`layout.html:2:1 ${name}`]);
  });

  it('says nothing when it cannot tell which elements get a text', async () => {
    const loop = 'for (id in ["#play"]) { selectElement(@@currentItem) setElementContent("Play") }';
    expect(await found(enter(loop), { layout })).toEqual([]);
  });

  it('counts what a click writes', async () => {
    const body = `action name(sel: string) [ selectElement(sel) setElementContent("Play") ]\n`;
    const twoButtons = `${layout}<button id="go">Go</button>`;
    expect(
      await found(body + enter('on click "#go" run name("#play")'), { layout: twoButtons })
    ).toEqual([]);
  });

  it('leaves what the host module names alone', async () => {
    const body = `extensions "./host.ts" { operation label() }\n${EMPTY}`;
    const code = (selector: string) => `document.querySelector('${selector}').textContent = 'x';`;
    for (const selector of ['#play', 'nav button']) {
      expect(await found(body, { layout, 'host.ts': code(selector) }), selector).toEqual([]);
    }
    expect(await found(body, { layout, 'host.ts': code('#other') })).toHaveLength(1);
  });
});

describe('a11y-click-target-not-operable', () => {
  const click = 'on click "#card" run show()';
  const program = (...statements: string[]) =>
    `action show() [ selectElement("#stage") addClass("on") ]\n${enter(...statements)}`;

  it('reports a click on a div, at the statement', async () => {
    expect(await found(program(click), { layout: stage('<div id="card">x</div>') })).toEqual([
      'main.eligian:6:5 click-target-not-operable',
    ]);
  });

  it.each([
    ['a button', '<button id="card">x</button>'],
    ['a link', '<a id="card" href="#x">x</a>'],
    ['a role with a tab stop', '<div id="card" role="button" tabindex="0">x</div>'],
    ['an element in a button', '<button><span id="card">x</span></button>'],
    ['an element around a button', '<div id="card"><button>x</button></div>'],
    ['a label', '<label id="card">x <input type="checkbox"></label>'],
    ['an element that is made later', '<p>x</p>'],
  ])('says nothing about %s', async (_, html) => {
    expect(await found(program(click), { layout: stage(html) })).toEqual([]);
  });

  it.each([
    ['a link without href', '<a id="card">x</a>'],
    ['a tab stop without a role', '<div id="card" tabindex="0">x</div>'],
    ['a role outside the tab order', '<div id="card" role="button" tabindex="-1">x</div>'],
  ])('reports %s', async (_, html) => {
    expect(await found(program(click), { layout: stage(html) })).toHaveLength(1);
  });

  it('is not put right by a key', async () => {
    const layout = stage('<div id="card">x</div>');
    expect(await found(program(click, 'on key "Enter" run show()'), { layout })).toHaveLength(1);
  });

  it('says nothing when a button does the same', async () => {
    const layout = stage('<div id="card">x</div><button id="show">Show</button>');
    expect(await found(program(click, 'on click "#show" run show()'), { layout })).toEqual([]);
    const toggle = 'on click "#card" toggle';
    expect(await found(enter(toggle), { layout })).toHaveLength(1);
    expect(
      await found(
        enter(toggle, 'selectElement("#show")', 'addController("PlayToggleController")'),
        {
          layout,
        }
      )
    ).toEqual([]);
  });

  it('says nothing about other events', async () => {
    const layout = stage('<div id="card">x</div>');
    expect(await found(program('on mouseenter "#card" run show()'), { layout })).toEqual([]);
  });
});

describe('a11y-motion-without-reduced', () => {
  const motion = (css: string, others: Files = {}) => found(EMPTY, { css, ...others });

  it.each([
    ['a transition', '#a { transition: opacity 1s, transform 1s ease }'],
    ['a transition with a variable', '#a { transition: width var(--slow) }'],
    ['the long form', '#a { transition-property: left; transition-duration: 200ms }'],
    [
      'an animation',
      '#a { animation: in 1s both }\n@keyframes in { from { transform: scale(0) } }',
    ],
    [
      'the long form of an animation',
      '#a { animation-name: in; animation-duration: 1s }\n@keyframes in { 0% { top: 0 } 100% { top: 9px } }',
    ],
  ])('reports %s', async (_, css) => {
    expect(await motion(css)).toEqual(['s.css:1:6 motion-without-reduced']);
  });

  it.each([
    ['a fade', '#a { transition: opacity 1s, visibility 1s, color 1s }'],
    [
      'a fade of something that is centred',
      '#a { animation: in 1s }\n@keyframes in { from { opacity: 0; transform: translate(-50%) } to { opacity: 1; transform: translate(-50%) } }',
    ],
    ['a change without a duration', '#a { transition: transform 0s; transform: none }'],
    ['keyframes that nothing plays', '@keyframes in { from { top: 0 } }'],
    ['what may be anything', '#a { transition: all 1s }'],
  ])('says nothing about %s', async (_, css) => {
    expect(await motion(css)).toEqual([]);
  });

  it('reports a program once, and not when anything in it asks for less motion', async () => {
    const css = '#a { transition: top 1s }\n#b { transition: top 1s }';
    expect(await motion(css)).toHaveLength(1);
    const query = '@media (prefers-reduced-motion: reduce) { #a { transition: none } }';
    expect(await motion(`${css}\n${query}`)).toEqual([]);
    expect(await motion(`@import "./base.css";\n${css}`, { 'base.css': query })).toEqual([]);
  });

  it('leaves the stylesheet of a package alone', async () => {
    expect(
      await motion('@import "./node_modules/x/x.css";', {
        'node_modules/x/x.css': '#a { transition: top 1s }',
      })
    ).toEqual([]);
  });
});

describe('a11y-focus-outline-removed', () => {
  const layout = stage(
    '<button class="b">x</button><h2 id="h" tabindex="-1">x</h2><p class="card"><a href="#">x</a></p>'
  );
  const outline = (css: string) => found(EMPTY, { css, layout });
  const REPORTED = ['s.css:1:'];

  it.each([
    ['none', '.b:focus { outline: none }'],
    ['0', 'button:focus-visible { outline: 0; }'],
    ['the long form', '.b:focus { outline-style: none }'],
    ['on everything', ':focus { outline: none }'],
    ['in an element', '.card :focus { outline: none; outline-offset: 2px }'],
    [
      'with a rule for something else',
      '.b:focus { outline: none }\n.card a:focus { outline: 1px solid }',
    ],
    ['with a weaker rule', '.b:focus { outline: none }\n:focus-visible { outline: 3px solid red }'],
    ['with a shadow of nothing', '.b:focus { outline: none; box-shadow: none }'],
  ])('reports %s', async (_, css) => {
    expect((await outline(css)).map(place => place.slice(0, 8))).toEqual(REPORTED);
  });

  it.each([
    ['a shadow in its place', '.b:focus { outline: none; box-shadow: 0 0 0 3px red }'],
    ['an outline after all', '.b:focus { outline: none; outline: 3px solid red }'],
    [
      'the same with :focus-visible',
      '.b:focus { outline: none }\n.b:focus-visible { outline: 3px solid red }',
    ],
    ['a border for every focus', '.b:focus { outline: none }\n:focus { border-color: red }'],
    ['a click only', '.b:focus:not(:focus-visible) { outline: none }'],
    ['a heading that gets the focus', '#h:focus { outline: none }'],
    ['an element that is not in the layout', '.other:focus { outline: none }'],
    ['an element around the focus', '.b:focus span { outline: none }'],
  ])('says nothing about %s', async (_, css) => {
    expect(await outline(css)).toEqual([]);
  });

  it('has a quick fix that takes the declaration out', async () => {
    const css = '.b:focus { color: inherit; outline: none; }';
    const [{ data }] = await check(EMPTY, { css, layout });
    const { line, column, endColumn, newText } = data!.quickFix!;
    expect(line).toBe(1);
    expect(css.slice(0, column - 1) + newText + css.slice(endColumn - 1)).toBe(
      '.b:focus { color: inherit;  }'
    );
  });
});

describe('a11y-focus-in-timed-range', () => {
  const layout = stage('<h2 id="h" tabindex="-1">x</h2><button id="go">Go</button>');
  const timed = (operations: string) =>
    `action open() [ selectElement("#h") setFocus() ]\ntimeline "t" in "#stage" using raf {\n  at 0s..1s ${operations}\n}`;

  it('reports setFocus in a timed event, also through an action', async () => {
    expect(await found(timed('[ selectElement("#h") setFocus() ]'), { layout })).toEqual([
      'main.eligian:5:35 focus-in-timed-range',
    ]);
    expect(await found(timed('open()'), { layout })).toHaveLength(1);
  });

  it('says nothing about on enter, and what a click runs', async () => {
    expect(await found(enter('selectElement("#h")', 'setFocus()'), { layout })).toEqual([]);
    expect(
      await found(
        `action open() [ selectElement("#h") setFocus() ]\n${enter('on click "#go" run open()')}`,
        { layout }
      )
    ).toEqual([]);
  });
});
