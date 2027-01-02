/** What does not go together in a program (spec 072, phase 9): events, clicks, captions and translations */
import * as fs from 'node:fs';
import * as os from 'node:os';
import * as path from 'node:path';
import { EmptyFileSystem, URI } from 'langium';
import { afterAll, beforeAll, describe, expect, test } from 'vitest';
import { createEligianServices } from '../../eligian-module.js';

const CODES = new Set([
  'event-not-from-element',
  'interactions-conflict',
  'captions-missing',
  'translation-missing',
  'translation-placeholders',
]);
const LAYOUT = `<div id="a"></div><button id="b">b</button><my-el id="my"></my-el>
<form id="form"><input id="name"></form><video id="film"></video><img id="img"><details id="d"></details>`;
const LOCALES = {
  'en-US': {
    title: 'T',
    only: 'O',
    time: '{{position}} of {{duration}}',
    bad: '{{pos}}',
    ok: '{{position}}',
  },
  'de-DE': { title: 'T', time: '{{position}}', bad: '{{pos}}', ok: '{{position}}' },
};

const { LangiumDocumentFactory, DocumentBuilder } =
  createEligianServices(EmptyFileSystem).shared.workspace;
let dir: string;
beforeAll(() => {
  dir = fs.mkdtempSync(path.join(os.tmpdir(), 'eligian-together-'));
  fs.writeFileSync(path.join(dir, 'layout.html'), LAYOUT);
  fs.writeFileSync(path.join(dir, 'locales.json'), JSON.stringify(LOCALES));
});
afterAll(() => fs.rmSync(dir, { recursive: true, force: true }));

let count = 0;
async function found(
  init: string,
  { languages = '* "en-US" "English" "de-DE" "Deutsch"', timeline = 'raf', body = '' } = {}
) {
  const document = LangiumDocumentFactory.fromString(
    `languages { ${languages} }
layout "./layout.html"
locales "./locales.json"
init [ ${init} ]
action go() [ log(1) ]
timeline "t" in "#a" using ${timeline} { ${body}
  at 0s..1s [ log(1) ] []
}`,
    URI.file(path.join(dir, `p${count++}.eligian`))
  );
  await DocumentBuilder.build([document], { validation: true });
  return (document.diagnostics ?? [])
    .filter(({ code }) => CODES.has(String(code)))
    .map(({ code, message }) => `${code}: ${message}`);
}

describe('an event', () => {
  test.each([
    ['change', '#a', 'a <div>'],
    ['submit', '#b', 'a <button>'],
    ['ended', '#form', 'a <form>'],
    ['load', '#a', 'a <div>'],
    ['toggle', '#b', 'a <button>'],
  ])('%s of %s', async (event, selector, element) => {
    const message = `event-not-from-element: '${selector}' is ${element}, and never gets the event '${event}'`;
    const all = [
      await found(`on ${event} "${selector}" run go()`),
      await found(
        `selectElement("${selector}") addController("DOMEventListenerController", "${event}", ["go"])`
      ),
    ];
    expect(all).toEqual([[expect.stringContaining(message)], [expect.stringContaining(message)]]);
  });

  test.each([
    ['change', '#form'],
    ['input', '#name'],
    ['input', '#my'],
    ['submit', '#form'],
    ['ended', '#film'],
    ['load', '#img'],
    ['toggle', '#d'],
    ['click', '#a'],
  ])('not %s of %s', async (event, selector) => {
    expect(await found(`on ${event} "${selector}" run go()`)).toEqual([]);
  });

  test('not when the program can put a field there', async () => {
    const field = 'selectElement("#a") setElementContent("<input name=\'x\'>")';
    expect(await found(`${field} on change "#a" run go()`)).toEqual([]);
  });
});

describe('two interactions on one click', () => {
  test('of which the second undoes the first', async () => {
    expect(await found('on click "#b" play on click "#b" pause')).toEqual([
      `interactions-conflict: 'click' on '#b' already does 'play' (line 4), and 'pause' comes right after it. For a button that does both in turn, use: toggle`,
    ]);
    expect(await found('on key "a" seek 1s on key "a" seek 0s')).toEqual([
      expect.stringContaining('Keep one of them'),
    ]);
  });
  test.each([
    'on click "#b" stop on click "#b" play',
    'on click "#b" play on click "#a" pause',
    'on click "#b" seek 0s on click "#b" play',
    'on click "#b" run go() on click "#b" pause',
  ])('not %s', async interactions => {
    expect(await found(interactions)).toEqual([]);
  });
});

test('a button for captions, without captions', async () => {
  const button = 'selectElement("#b") addController("CaptionsToggleController")';
  expect(await found(button)).toEqual([expect.stringContaining('captions-missing')]);
  const body = 'captions { "en-US" "./en.vtt" }';
  expect(await found(button, { timeline: 'video from "./a.mp4"', body })).toEqual([]);
});

describe('a translation', () => {
  const label = (key: string) => `selectElement("#a") addController("LabelController", "${key}")`;
  const position = (key: string) =>
    `selectElement("#a") addController("PositionTextController", null, "${key}")`;

  test('that a language lacks', async () => {
    expect(await found(label('only'))).toEqual([
      `translation-missing: 'only' has no translation in "de-DE": there is no text in that language`,
    ]);
    expect(await found(label('title'))).toEqual([]);
  });

  test('of a language that is not in the file at all, once', async () => {
    const languages = '* "en-US" "English" "de-DE" "Deutsch" "nl-NL" "Nederlands"';
    expect(await found(`${label('title')} ${label('title')}`, { languages })).toEqual([
      expect.stringContaining('has no texts in "nl-NL"'),
    ]);
  });

  test('with other placeholders than in another language', async () => {
    expect(await found(position('time'))).toEqual([
      `translation-placeholders: The translations of 'time' differ: the one in "de-DE" has no {{duration}}`,
    ]);
    expect(await found(position('ok'))).toEqual([]);
  });

  test('without a placeholder, or with one that the controller does not know', async () => {
    expect(await found(position('title'))).toEqual([
      expect.stringContaining("The translations of 'title' have no placeholder"),
    ]);
    expect(await found(position('bad'))).toEqual([
      expect.stringContaining("have the placeholder '{{pos}}'"),
    ]);
  });
});
