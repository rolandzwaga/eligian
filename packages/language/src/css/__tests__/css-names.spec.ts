/** What CSS refers to and is not there (spec 072): custom properties, keyframes, transitions */
import * as fs from 'node:fs';
import * as os from 'node:os';
import * as path from 'node:path';
import { EmptyFileSystem, URI } from 'langium';
import { afterEach, beforeEach, describe, expect, test } from 'vitest';
import { checkProgram } from '../../analysis/program-checks.js';
import { tryCompileProgramWithMap } from '../../compiler/pipeline.js';
import { createEligianServices } from '../../eligian-module.js';
import type { Program } from '../../generated/ast.js';

const { LangiumDocumentFactory, DocumentBuilder } =
  createEligianServices(EmptyFileSystem).shared.workspace;

let dir: string;
beforeEach(() => {
  dir = fs.mkdtempSync(path.join(os.tmpdir(), 'eligian-css-names-'));
});
afterEach(() => fs.rmSync(dir, { recursive: true, force: true }));

async function found(
  css: string,
  operations = 'log(1)',
  layout = '<div id="a" class="a b"></div>'
) {
  fs.writeFileSync(path.join(dir, 'layout.html'), layout);
  fs.writeFileSync(path.join(dir, 's.css'), css);
  const file = path.join(dir, 'main.eligian');
  const text = `layout "./layout.html"\nstyles "./s.css"\ntimeline "t" in "#a" using raf {\n  at 0s..1s [ selectElement("#a") ${operations} ] []\n}`;
  fs.writeFileSync(file, text);
  const document = LangiumDocumentFactory.fromString<Program>(text, URI.file(file));
  await DocumentBuilder.build([document]);
  const program = document.parseResult.value;
  const compiled = tryCompileProgramWithMap(program, file);
  if (!compiled) throw new Error('Does not compile');
  return checkProgram({ file, compiled: { ...compiled, program }, cssFiles: ['./s.css'] }, ['css'])
    .filter(({ code }) => code !== 'css-unused-class')
    .map(({ file, code, message }) => `${path.basename(file)} ${code}: ${message}`);
}

describe('a custom property', () => {
  test('that nothing sets', async () => {
    expect(await found(':root { --accent: red; } .a { color: var(--acent); }')).toEqual([
      "s.css css-unknown-variable: Nothing sets '--acent', so 'color' has no value here. Did you mean: --accent?",
    ]);
    expect(await found('.a { --x: var(--y); }')).toHaveLength(1);
    expect(await found('.a { color: red; }', 'setStyle({ color: "var(--y)" })')).toEqual([
      "main.eligian css-unknown-variable: Nothing sets '--y', so 'color' has no value here.",
    ]);
  });

  test('that is set, by the program or the layout too, or has a fallback', async () => {
    const css = '.a { color: var(--c); }';
    expect(await found(`:root { --c: red; } ${css}`)).toEqual([]);
    expect(await found('.a { color: var(--c, red); }')).toEqual([]);
    expect(await found(`@property --c { syntax: "*"; inherits: false; } ${css}`)).toEqual([]);
    expect(await found(css, 'setStyle({ "--c": "red" })')).toEqual([]);
    expect(await found(css, 'log(1)', '<div id="a" class="a" style="--c: red"></div>')).toEqual([]);
  });

  test('that is set and not read, when another looks like it', async () => {
    const css = '.a { color: var(--accent, red); }';
    expect(await found(css, 'setStyle({ "--acent": "red" })')).toEqual([
      "main.eligian css-unknown-variable: Nothing reads '--acent', so setting it changes nothing. Did you mean: --accent?",
    ]);
    expect(await found(css, 'setStyle({ "--other": "red" })')).toEqual([]);
  });
});

describe('an animation', () => {
  const POP = '@keyframes pop { from { opacity: 0; } }';
  test('without keyframes', async () => {
    expect(await found(`${POP} .a { animation: 1s ease-in popp infinite both; }`)).toEqual([
      "s.css css-unknown-animation: There are no @keyframes 'popp', so nothing moves. Did you mean: pop?",
    ]);
    expect(await found(`.a { animation-name: one, two; }`)).toHaveLength(2);
  });
  test('with them', async () => {
    expect(
      await found(
        `${POP} .a { animation: pop 1s cubic-bezier(.1, .2, .3, 1), none; } .b { animation: var(--a, pop) 1s; }`
      )
    ).toEqual([]);
    expect(await found('.a { animation: inherit; animation-name: none; }')).toEqual([]);
  });
});

test('a transition of a property that does not exist', async () => {
  expect(await found('.a { transition: opacty 1s, color .2s ease-in; }')).toEqual([
    expect.stringContaining("s.css css-unknown-property: Unknown CSS property 'opacty'"),
  ]);
  expect(
    await found(
      '.a { transition: all 1s, --x 1s, display 1s allow-discrete; transition-property: none; }'
    )
  ).toEqual([]);
});

test('animateWithClass with a class that has no animation', async () => {
  const css =
    '@keyframes k { from { opacity: 0; } } .moves .b { animation: k 1s; } .still { color: red; }';
  const layout = '<div id="a" class="a"><b class="b"></b></div>';
  expect(await found(css, 'animateWithClass("still")', layout)).toEqual([
    `main.eligian css-class-without-animation: No rule gives the class 'still' an animation, so 'animateWithClass' waits for nothing. For a transition, use: addClass("still")`,
  ]);
  expect(
    await found(css, 'animateWithClass("moves", true)', `${layout}<i class="still"></i>`)
  ).toEqual([]);
  expect(
    await found(css, 'animateWithClass("still")', `<style>.still{animation:k 1s}</style>${layout}`)
  ).toEqual([]);
});
