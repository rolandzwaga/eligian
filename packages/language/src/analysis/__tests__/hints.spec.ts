/** What is allowed and probably not meant (spec 072, phase 11) */
import * as fs from 'node:fs';
import * as os from 'node:os';
import * as path from 'node:path';
import { Effect } from 'effect';
import { afterEach, beforeEach, describe, expect, test } from 'vitest';
import { checkFiles } from '../../compiler/index.js';
import { findingKind } from '../codes.js';

let dir: string;
beforeEach(() => {
  dir = fs.realpathSync(fs.mkdtempSync(path.join(os.tmpdir(), 'eligian-hints-')));
});
afterEach(() => fs.rmSync(dir, { recursive: true, force: true }));

/** The hints of `text`, each with the text of the program after its quick fix */
async function hints(text: string, library?: string) {
  const file = path.join(dir, 'p.eligian');
  fs.writeFileSync(file, text);
  if (library) fs.writeFileSync(path.join(dir, 'l.eligian'), library);
  const results = await Effect.runPromise(
    checkFiles([file], { analysis: { scope: 'project', folders: [dir] } })
  );
  const all = results.flatMap(({ diagnostics }) => diagnostics);
  expect(all.filter(({ severity }) => severity === 'error')).toEqual([]);
  const offset = (line: number, column: number) =>
    text
      .split('\n')
      .slice(0, line - 1)
      .reduce((sum, { length }) => sum + length + 1, column - 1);
  return all
    .filter(({ code }) => findingKind(code) === 'hints')
    .map(({ code, severity, message, data }) => {
      expect(severity).toBe('info');
      const fix = data?.quickFix;
      const fixed =
        fix &&
        text.slice(0, offset(fix.line, fix.column)) +
          fix.newText +
          text.slice(offset(fix.endLine, fix.endColumn));
      return { code, message, ...(fixed === undefined ? {} : { fixed }) };
    });
}

const timeline = (body: string) => `timeline "t" in "body" using raf {\n${body}\n}\n`;
const block = (operations: string) =>
  timeline(`at 0s..9s [\nselectElement("body")\n${operations}\n] []`);

describe('a small number of milliseconds', () => {
  test('gets its unit', async () => {
    expect(await hints(block('wait(2)'))).toEqual([
      {
        code: 'milliseconds-expected',
        message: expect.stringMatching(/^'wait' takes '\w+' in milliseconds, and 2 ms is over/),
        fixed: block('wait(2s)'),
      },
    ]);
  });

  test('also as the argument of an action, or as a fraction', async () => {
    const fade = 'action fade(ms: number) [ selectElement("body") animate({ opacity: 1 }, ms) ]\n';
    const call = (time: string) => fade + timeline(`at 0s..9s fade(${time})`);
    expect(await hints(call('0.5'))).toMatchObject([{ fixed: call('0.5s') }]);
  });

  test.each(['wait(0)', 'wait(20)', 'wait(2ms)', 'tween({ opacity: 1, duration: 2 })'])(
    'is fine: %s',
    async operation => {
      expect(await hints(block(operation))).toEqual([]);
    }
  );
});

describe('an element that is selected for nothing', () => {
  test('can go', async () => {
    const [hint, ...others] = await hints(block('selectElement("p")\nsetElementText("x")'));
    expect(others).toEqual([]);
    expect(hint).toMatchObject({ code: 'selected-twice' });
    expect(hint.fixed).toBe(timeline('at 0s..9s [\nselectElement("p")\nsetElementText("x")\n] []'));
  });

  test('is fine when the next one looks inside it', async () => {
    expect(await hints(block('selectElement("p", true)\nsetElementText("x")'))).toEqual([]);
  });
});

test('an event and an action that do nothing', async () => {
  const text = `action empty() [ ]\nendable action half() [ ] [ log("x") ]\n${timeline(
    'at 0s..1s [] []\nat 1s..2s empty()\nat 2s..3s half()\nat 3s..4s [] [ log("end") ]'
  )}`;
  expect((await hints(text)).map(({ message }) => message)).toEqual([
    "The action 'empty' does nothing",
    'This event does nothing. For a longer timeline, use: duration 10s after its provider',
  ]);
});

test('the same interaction twice in a block', async () => {
  const init = (body: string) =>
    `init [\n${body}]\n${timeline('on leave [\non click "a" pause\n]\nat 0s..1s [ log("x") ] []')}`;
  const pause = 'on click "a" pause\n';
  expect(await hints(init(`${pause}on click "b" pause\n${pause}`))).toMatchObject([
    { code: 'interaction-twice', fixed: init(`${pause}on click "b" pause\n`) },
  ]);
});

describe('a result that nothing uses', () => {
  const codes = async (...args: Parameters<typeof hints>) =>
    (await hints(...args)).map(({ code }) => code);

  test('is a hint', async () => {
    expect(await hints(block('getTextContent()'))).toEqual([
      {
        code: 'result-not-used',
        message:
          "Nothing uses what 'getTextContent' gives: read it with $operationdata.textContent in an operation after it",
      },
    ]);
  });

  test.each([
    'getTextContent() log($operationdata.textContent)',
    'getTextContent() formatText("uppercase") log($operationdata.formattedText)',
    'getTextContent() setGlobalData(["textContent"])',
    'getTextContent() when("$operationdata.textContent == \\"a\\"") log("a") endWhen()',
    'getElementDimensions()',
  ])('is silent: %s', async operations => {
    expect(await codes(block(operations))).toEqual([]);
  });

  test('is silent when a library reads it', async () => {
    const library = 'library l\naction show() [ log($operationdata.textContent) ]\n';
    const text = `import { show } from "./l.eligian"\n${block('getTextContent()\nshow()')}`;
    expect(await codes(text, library)).toEqual([]);
  });
});
