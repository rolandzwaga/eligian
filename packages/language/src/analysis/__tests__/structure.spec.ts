/** What is written twice, actions in the wrong place, unused files and the graph (spec 069 phase 3) */
import * as fs from 'node:fs';
import * as os from 'node:os';
import * as path from 'node:path';
import { Effect } from 'effect';
import { afterEach, beforeEach, describe, expect, test } from 'vitest';
import { checkFiles, withLoadedDocuments } from '../../compiler/index.js';
import { projectGraph, type Touches, touchesOf } from '../graph.js';

let dir: string;
beforeEach(() => {
  dir = fs.realpathSync(fs.mkdtempSync(path.join(os.tmpdir(), 'eligian-structure-')));
});
afterEach(() => fs.rmSync(dir, { recursive: true, force: true }));

const at = (name: string) => path.join(dir, ...name.split('/'));
const name = (file: string) => path.relative(dir, file).split(path.sep).join('/');
const write = (files: Readonly<Record<string, string>>): string[] => {
  for (const [file, text] of Object.entries(files)) {
    fs.mkdirSync(path.dirname(at(file)), { recursive: true });
    fs.writeFileSync(at(file), text);
  }
  return Object.keys(files)
    .filter(file => file.endsWith('.eligian'))
    .map(at);
};

async function found(files: Readonly<Record<string, string>>, only: string) {
  const results = await Effect.runPromise(
    checkFiles(write(files), { analysis: { scope: 'project', folders: [dir] } })
  );
  const all = results.flatMap(({ diagnostics }) => diagnostics);
  expect(all.filter(({ severity }) => severity === 'error')).toEqual([]);
  return all
    .filter(({ code }) => code === only)
    .map(({ file, line, message, severity }) => ({ file: name(file), line, message, severity }));
}

const timeline = (body: string) => `timeline "t" in "body" using raf {\n${body}\n}\n`;
const row = (selector: string, text = 'on') =>
  `  selectElement("${selector}")\n  setElementContent("${text}", "append")\n  wait(1)\n`;
const action = (title: string, body: string) => `action ${title}() [\n${body}]\n`;
const use = (...names: string[]) =>
  timeline(names.map((each, index) => `  at ${index}s..${index + 1}s ${each}()`).join('\n'));

describe('operations that are written twice', () => {
  const repeated = (files: Record<string, string>) => found(files, 'repeated-operations');

  test('are reported once, with the places and what differs', async () => {
    const text = [
      action('a', row('a')),
      action('b', row('b')),
      action('c', row('c', 'off')),
      use('a', 'b', 'c'),
    ].join('');
    const [finding, ...others] = await repeated({ 'p.eligian': text });
    expect(others).toEqual([]);
    expect(finding).toMatchObject({ file: 'p.eligian', line: 2, severity: 'info' });
    expect(finding.message).toMatch(
      /^These 3 operations are also at line 7 and line 12, with another value for 'selector' and '\w+': one action can do them$/
    );
  });

  test('say so when nothing differs, and name the file of another program', async () => {
    const [finding] = await repeated({
      'a/p.eligian': action('a', `${row('a')}  wait(1)\n`) + use('a'),
      'b/q.eligian': action('b', row('a')) + use('b'),
    });
    expect(finding.message).toBe(
      'These 3 operations are also at ../b/q.eligian:2, word for word: one action can do them'
    );
  });

  test('are no finding when there are two, when they are one single operation, or in another shape', async () => {
    const two = (id: string) => `  selectElement("${id}")\n  wait(1)\n`;
    const same = `  wait(1)\n  wait(2)\n  wait(3)\n`;
    const text = [
      action('a', two('a')),
      action('b', two('b')),
      action('c', same),
      action('d', same),
      action('e', row('e')),
      action('f', row('f').replace('wait(1)', 'animate({}, 1)')),
      use('a', 'b', 'c', 'd', 'e', 'f'),
    ].join('');
    expect(await repeated({ 'p.eligian': text })).toEqual([]);
  });

  test('can be silenced', async () => {
    const text =
      action('a', `  // eligian-ignore repeated-operations -- by chance\n${row('a')}`) +
      action('b', row('b')) +
      use('a', 'b');
    expect(await repeated({ 'p.eligian': text })).toEqual([]);
  });
});

describe('actions in the wrong place', () => {
  test('the same action in two programs, which is no repeat as well', async () => {
    const files = {
      'a.eligian': `// one\n${action('show', row('a'))}${use('show')}`,
      'b.eligian': `${action('appear', `  // two\n${row('a')}`)}${use('appear')}`,
    };
    expect(await found(files, 'same-action')).toEqual([
      {
        file: 'a.eligian',
        line: 2,
        severity: 'info',
        message: "The action 'show' is also at b.eligian:1: a library can have it for all of them",
      },
    ]);
    expect(await found(files, 'repeated-operations')).toEqual([]);
  });

  test('is silent when a value or the white space in a text differs', async () => {
    const program = (text: string) => action('show', row('a', text)) + use('show');
    expect(
      await found({ 'a.eligian': program('a b'), 'b.eligian': program('a  b') }, 'same-action')
    ).toEqual([]);
  });

  const LIBRARY = `library l\n${action('one', row('i'))}${action('two', '  wait(1)\n')}`;
  const imports = (...names: string[]) =>
    `import { ${names.join(', ')} } from "./l.eligian"\n${use(...names)}`;

  test('an action of a shared library that one program uses', async () => {
    const files = {
      'l.eligian': LIBRARY,
      'a.eligian': imports('one', 'two'),
      'b.eligian': imports('one'),
    };
    expect(await found(files, 'action-for-one-program')).toEqual([
      {
        file: 'l.eligian',
        line: 7,
        severity: 'info',
        message:
          "Only a.eligian uses the action 'two', and 2 files share this library: it can move there",
      },
    ]);
  });

  test('is silent for a library of one program', async () => {
    const files = { 'l.eligian': LIBRARY, 'a.eligian': imports('one', 'two') };
    expect(await found(files, 'action-for-one-program')).toEqual([]);
  });
});

describe('actions that are too big', () => {
  const messages = async (text: string) =>
    (await found({ 'p.eligian': text }, 'large-action')).map(({ line, message }) => [
      line,
      message,
    ]);
  const waits = (count: number) => '  wait(1)\n'.repeat(count);

  test('more than 25 operations, also those in blocks and in both lists', async () => {
    const big = `endable action big() [\n${waits(20)}  if (1 > 0) {\n${waits(5)}  }\n] [\n${waits(1)}]\n`;
    expect(await messages(`${big}${action('fits', waits(25))}${use('big', 'fits')}`)).toEqual([
      [
        1,
        "The action 'big' has 26 operations (more than 25): smaller actions are easier to follow",
      ],
    ]);
  });

  test('a nesting deeper than 3, in which `else if` is no step, and more than 5 parameters', async () => {
    const nested = (depth: number): string =>
      depth === 0 ? 'wait(1)' : `if (1 > 0) { ${nested(depth - 1)} }`;
    const choices = Array(5).fill(nested(1)).join(' else ');
    const names = ['a', 'b', 'c', 'd', 'e', 'f'];
    const many = `action many(${names.join(', ')}) [\n  ${nested(4)}\n${names.map(name => `  log(${name})\n`).join('')}]\n`;
    const calls = timeline(
      '  at 0s..1s deep()\n  at 1s..2s flat()\n  at 2s..3s many(1, 2, 3, 4, 5, 6)'
    );
    expect(
      await messages(
        `${action('deep', `  ${nested(3)}\n`)}${action('flat', `  ${choices}\n`)}${many}${calls}`
      )
    ).toEqual([
      [
        7,
        "The action 'many' is nested 4 deep (more than 3) and has 6 parameters (more than 5): smaller actions are easier to follow",
      ],
    ]);
  });
});

describe('files that no program uses', () => {
  const PROGRAM = `layout "./layout.html"\nstyles "./s.css"\n${action('a', "  selectElement('p')\n  setElementContent(\"<img src='./shown.png' alt=''>\", 'append')\n")}${use('a')}`;
  const unused = async (files: Record<string, string>, program = PROGRAM) =>
    (
      await found(
        { 'p.eligian': program, 'layout.html': '<p></p>', 's.css': '', 'shown.png': '', ...files },
        'unused-file'
      )
    ).map(({ file }) => file);

  test('layouts, stylesheets, locales and media are', async () => {
    const files = {
      'old.html': '<p></p>',
      'old.css': '',
      'old.json': '{ "en-US": { "a": "b" } }',
      'img/old.png': '',
      'old.mp4': '',
      'old.vtt': 'WEBVTT',
    };
    expect((await unused(files)).sort()).toEqual(Object.keys(files).sort());
  });

  test('a page, a library, other data, and what is built, installed or hidden are not', async () => {
    const files = {
      'page.html': '<!doctype html><p></p>',
      'l.eligian': `library l\n${action('one', '  wait(1)\n')}`,
      'data.json': '{ "a": 1 }',
      'dist/old.png': '',
      'node_modules/x/old.png': '',
      '.cache/old.png': '',
      'bundle/index.html': '',
      'bundle/bundle.js': '',
      'bundle/old.png': '',
    };
    expect(await unused(files)).toEqual([]);
  });

  test('one that another text names, or that can be put together in code, is not', async () => {
    const files = { 'a.png': '', 'my b.png': '', 'README.md': 'See a.png and my b.png.' };
    expect(await unused(files)).toEqual([]);
    const program = `const folder = "./img/"\n${PROGRAM}`;
    expect(await unused({ 'img/c.png': '', 'd.png': '' }, program)).toEqual(['d.png']);
    fs.rmSync(at('img'), { recursive: true });
    expect(await unused({ 'd.png': '' }, `const ending = ".png"\n${PROGRAM}`)).toEqual([]);
  });

  test('what is not below the directory of a program is not', async () => {
    const files = {
      'deep/p.eligian': use('a').replace('a()', '[ selectElement("p") ] [ ]'),
      'other/old.png': '',
    };
    expect(await found(files, 'unused-file')).toEqual([]);
  });
});

describe('how a project hangs together', () => {
  const FILES = {
    'l.eligian': `library l\n${action('show', row('#a'))}${action('both', '  show()\n')}${action('left', '  wait(1)\n')}`,
    'a.eligian': `styles "./s.css"\nimport { both } from "./l.eligian"\n${use('both')}`,
    'b.eligian': `import { show } from "./l.eligian"\n${timeline('  at 0s..1s show()\n  at 1s..2s [ addClass("show") ] [ ]\n  on enter [ on click "#x" run show() ]')}`,
    'c.eligian': use('x').replace('x()', '[ selectElement("p") ] [ ]'),
    's.css': 'p { background: url(./p.png) }',
    'p.png': '',
  };
  const touched = (asked: { name?: string; file?: string }) =>
    withLoadedDocuments(write(FILES), ({ documents }) => touchesOf(documents.values(), asked));
  const places = ({ programs }: Touches) =>
    programs.map(({ file, places }) => [name(file), ...places.map(({ line }) => line)]);

  test('an action whose end a click starts', async () => {
    const files = write({
      'p.eligian': `endable action glow() [ ] [ selectElement("p") ]\n${timeline('  on enter [ selectElement("p") addController("DOMEventListenerController", "click", ["end:glow"]) ]')}`,
    });
    const touches = await withLoadedDocuments(files, ({ documents }) =>
      touchesOf(documents.values(), { name: 'glow' })
    );
    expect(places(touches)).toEqual([['p.eligian', 3]]);
  });

  test('the programs with their libraries and files, and who uses each action', async () => {
    const { programs, libraries, actions, timelines } = await withLoadedDocuments(
      write(FILES),
      ({ documents }) => projectGraph(documents.values())
    );
    expect(
      programs.map(({ file, libraries, files }) => [file, ...libraries, ...files].map(name))
    ).toEqual([
      ['a.eligian', 'l.eligian', 'p.png', 's.css'],
      ['b.eligian', 'l.eligian'],
      ['c.eligian'],
    ]);
    expect(libraries).toHaveLength(1);
    expect(actions.map(({ name, operations }) => [name, operations])).toEqual([
      ['show', 3],
      ['both', 1],
      ['left', 1],
    ]);
    expect(timelines.map(({ file, events }) => [name(file), events])).toEqual([
      ['b.eligian', 2],
      ['a.eligian', 1],
      ['c.eligian', 1],
    ]);
    expect(libraries[0].programs.map(name)).toEqual(['a.eligian', 'b.eligian']);
    expect(libraries[0].actions.map(each => [each.name, ...each.programs.map(name)])).toEqual([
      ['show', 'a.eligian', 'b.eligian'],
      ['both', 'a.eligian'],
      ['left'],
    ]);
  });

  test('a change of an action reaches events, also through another action', async () => {
    const result = await touched({ name: 'show' });
    expect(result.found.map(({ kind, file, line }) => [kind, name(file), line])).toEqual([
      ['action', 'l.eligian', 2],
    ]);
    expect(result.actions.map(each => each.name)).toEqual(['both']);
    // Not the class with the same name
    expect(places(result)).toEqual([
      ['a.eligian', 4],
      ['b.eligian', 3, 5],
    ]);
    expect(result.programs[1].places).toMatchObject([
      { timeline: 't', text: 'at 0s..1s show()' },
      { text: 'on click "#x" run show()' },
    ]);
  });

  test('a change of a library reaches every use of its actions', async () => {
    const result = await touched({ file: at('l.eligian') });
    expect(result.found).toMatchObject([{ kind: 'library', name: 'l.eligian' }]);
    expect(places(result)).toEqual([
      ['a.eligian', 4],
      ['b.eligian', 3, 5],
    ]);
  });

  test('a change of another file reaches the programs, also through a stylesheet', async () => {
    expect(places(await touched({ file: at('s.css') }))).toEqual([['a.eligian', 1]]);
    const { programs } = await touched({ file: at('p.png') });
    expect(programs.map(({ file, through }) => [file, ...through].map(name))).toEqual([
      ['a.eligian', 's.css'],
    ]);
  });

  test('an unknown name has no answer', async () => {
    expect(await touched({ name: 'nope' })).toEqual({ found: [], actions: [], programs: [] });
  });
});
