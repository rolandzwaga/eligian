/**
 * Spec 068 phase 2: the page of the playground in a real browser. What you type changes the
 * presentation, and a program with errors leaves the last one that worked. Needs the build; without
 * a browser it is skipped, but not in CI.
 */
import { existsSync, readFileSync } from 'node:fs';
import * as http from 'node:http';
import { createRequire } from 'node:module';
import type { AddressInfo } from 'node:net';
import { resolve } from 'node:path';
import { afterAll, beforeAll, describe, expect, it, vi } from 'vitest';
import { EXAMPLES } from '../../../../website/examples.mjs';
import { playgroundProjects } from '../../../../website/play.mjs';
import {
  type Browser,
  browserCandidates,
  findBrowser,
  launchBrowser,
  type Tab,
} from '../../../cli/src/render/browser.js';

const axe = createRequire(import.meta.url).resolve('axe-core/axe.min.js');
const DIST = resolve(import.meta.dirname, '../../dist');
const WEBSITE = resolve(import.meta.dirname, '../../../../website');
const EXAMPLES_FOLDER = resolve(WEBSITE, '../examples');
const hasBrowser = browserCandidates().some(file => existsSync(file)) || !!process.env.CI;

/** The examples as website/build.mjs writes them */
const projects: ReadonlyArray<{ readonly id: string; readonly name: string }> = playgroundProjects(
  EXAMPLES,
  EXAMPLES_FOLDER
);

const page = () => `<!doctype html><html lang="en"><title>Playground</title>
  <style>${['examples.css', 'play.css'].map(file => readFileSync(resolve(WEBSITE, file), 'utf8')).join('')}</style>
  ${readFileSync(resolve(WEBSITE, 'play.html'), 'utf8').replace('{{scripts}}', '/scripts')}`;

let server: http.Server;
let browser: Browser;
let tab: Tab;
/** The media that the page asked for */
const requested: string[] = [];

const textOf = (selector: string) =>
  tab.evaluate<string>(`document.querySelector(${JSON.stringify(selector)})?.textContent ?? ''`);
const isTrue = (expression: string) =>
  vi.waitFor(async () => expect(await tab.evaluate(expression), expression).toBe(true), {
    timeout: 20_000,
    interval: 100,
  });

async function open(query: string): Promise<void> {
  const loaded = tab.once('Page.loadEventFired');
  await tab.send('Page.navigate', {
    url: `http://127.0.0.1:${(server.address() as AddressInfo).port}/${query}`,
  });
  await loaded;
}
const NO_PROBLEMS = `document.getElementById('summary').textContent === 'No problems'`;

/** Puts the caret at the end of a line (from 0) and types there; `back`: characters to delete first */
async function type(file: number, line: number, text: string, back = 0): Promise<void> {
  await tab.evaluate(`(() => {
    const editor = document.querySelector('#file-${file} .cm-content');
    editor.focus();
    const target = editor.querySelectorAll('.cm-line')[${line}];
    const range = document.createRange();
    range.selectNodeContents(target);
    range.collapse(false);
    getSelection().removeAllRanges();
    getSelection().addRange(range);
  })()`);
  for (let i = 0; i < back; i++) {
    const key = { key: 'Backspace', code: 'Backspace', windowsVirtualKeyCode: 8 };
    await tab.send('Input.dispatchKeyEvent', { type: 'rawKeyDown', ...key });
    await tab.send('Input.dispatchKeyEvent', { type: 'keyUp', ...key });
  }
  await tab.send('Input.insertText', { text });
}

describe.skipIf(!hasBrowser)('the page of the playground', () => {
  beforeAll(async () => {
    server = http.createServer((request, response) => {
      const { pathname } = new URL(request.url ?? '/', 'http://localhost');
      const script = /^\/scripts\/(\w+\.js)$/.exec(pathname)?.[1];
      const example = /^\/scripts\/examples\/(\w+)\.json$/.exec(pathname)?.[1];
      const media = /^\/media\/(.+)$/.exec(pathname)?.[1];
      response.setHeader('Access-Control-Allow-Origin', '*');
      if (script) {
        response.setHeader('Content-Type', 'text/javascript');
        response.end(readFileSync(resolve(DIST, script)));
      } else if (example) response.end(JSON.stringify(projects.find(({ id }) => id === example)));
      else if (media) {
        requested.push(media);
        if (media.endsWith('.svg')) response.setHeader('Content-Type', 'image/svg+xml');
        response.end(readFileSync(resolve(EXAMPLES_FOLDER, media)));
      } else if (pathname === '/') {
        response.setHeader('Content-Type', 'text/html');
        response.end(page());
      } else response.writeHead(404).end();
    });
    await new Promise<void>(done => server.listen(0, '127.0.0.1', done));
    browser = await launchBrowser(findBrowser());
    tab = await browser.openTab();
    await open('');
  });

  afterAll(async () => {
    await browser?.close();
    server?.close();
    server?.closeAllConnections();
  });

  it('plays its own program at once, without problems', async () => {
    await isTrue(`document.getElementById('scrubber').valueAsNumber > 0.2`);
    await isTrue(NO_PROBLEMS);
    expect(await textOf('#play')).toBe('Pause');
  });

  it('colours the program', async () => {
    const colourOf = (text: string) =>
      tab.evaluate<string>(`getComputedStyle([...document.querySelectorAll('#file-0 .cm-line span')]
        .find(({ textContent }) => textContent === ${JSON.stringify(text)})).color`);
    expect(await colourOf('timeline')).toBe('rgb(197, 134, 192)');
    expect(await colourOf('"Hello!"')).toBe('rgb(206, 145, 120)');
    expect(await colourOf('say')).toBe('rgb(220, 220, 170)');
  });

  it('stays where it is when the program changes', async () => {
    await tab.evaluate(`document.getElementById('play').click()`);
    await isTrue(`document.getElementById('play').textContent === 'Play'`);
    const before = await tab.evaluate<number>(`document.getElementById('scrubber').valueAsNumber`);
    // duration 9s { → duration 12s {
    await type(0, 1, '12s {', 4);
    await isTrue(`document.getElementById('scrubber').max === '12'`);
    const after = await tab.evaluate<number>(`document.getElementById('scrubber').valueAsNumber`);
    expect(after).toBeCloseTo(before, 1);
  });

  it('keeps the last version that worked, names the problem, and goes on when it is repaired', async () => {
    await type(0, 1, '15s', 5);
    await isTrue(`document.querySelectorAll('#problems .error').length > 0`);
    expect(await textOf('#problems')).toMatch(/line \d/);
    expect(await textOf('#time')).toContain('/ 12.0s');
    await type(0, 1, ' {');
    await isTrue(`document.getElementById('scrubber').max === '15'`);
    await isTrue(NO_PROBLEMS);
  });

  it('knows the classes of a stylesheet that is being changed', async () => {
    await type(0, 14, '\n  addClass("shiny")');
    await isTrue(`document.getElementById('problems').textContent.includes('shiny')`);
    await tab.evaluate(`document.getElementById('tab-2').click()`);
    await type(2, 0, '\n.shiny { color: red; }');
    await isTrue(NO_PROBLEMS);
  });

  it('shows an operation that fails while it plays, at its line', async () => {
    await tab.evaluate(`document.getElementById('tab-0').click()`);
    await type(0, 14, '\n  loadJson("https://127.0.0.1:1/nothing.json")');
    await isTrue(`document.getElementById('time').textContent.endsWith('/ 15.0s')`);
    await tab.evaluate(`document.getElementById('play').click()`);
    await isTrue(`/While playing, line 16/.test(document.getElementById('problems').textContent)`);
  });

  it('keeps the changes for the next visit, until you start again', async () => {
    await open('');
    await isTrue(`document.getElementById('scrubber').max === '15'`);
    await isTrue(`!document.getElementById('again').hidden`);
    await tab.evaluate('window.confirm = () => true');
    const loaded = tab.once('Page.loadEventFired');
    await tab.evaluate(`document.getElementById('again').click()`);
    await loaded;
    await isTrue(`document.getElementById('scrubber').max === '9'`);
    await isTrue(`document.getElementById('again').hidden`);
  });

  it('formats a file', async () => {
    await isTrue(NO_PROBLEMS);
    await type(0, 1, '      ');
    const line = `document.querySelectorAll('#file-0 .cm-line')[1].textContent`;
    await isTrue(`${line}.endsWith('{      ')`);
    await tab.evaluate(`document.getElementById('format').click()`);
    await isTrue(`${line}.endsWith('{')`);
  });

  it('can be left with the Tab key, and has nothing that axe-core finds', async () => {
    await type(0, 0, '');
    const key = { key: 'Tab', code: 'Tab', windowsVirtualKeyCode: 9 };
    await tab.send('Input.dispatchKeyEvent', { type: 'rawKeyDown', ...key });
    await tab.send('Input.dispatchKeyEvent', { type: 'keyUp', ...key });
    expect(await tab.evaluate(`document.activeElement.closest('.cm-editor') === null`)).toBe(true);
    await tab.evaluate(`${readFileSync(axe, 'utf8')};undefined`);
    // The presentation is the program's own: `eligian a11y` is for that
    const violations = await tab.evaluate<unknown[]>(`axe.run(document, { iframes: false }).then(
      ({ violations }) => violations.map(({ id, nodes }) => [id, nodes.map(({ html }) => html)]))`);
    expect(violations).toEqual([]);
  });

  it('has examples to open', () => {
    expect(projects.length).toBeGreaterThan(5);
  });

  it.each(projects)('opens the example $name', async ({ id, name }) => {
    await open(`?example=${id}`);
    await isTrue(NO_PROBLEMS);
    await isTrue(`document.getElementById('scrubber').max > 0`);
    expect(await tab.evaluate('document.title')).toBe(`${name}: Eligian playground`);
    // It runs, and nothing fails in the first second
    await new Promise(done => setTimeout(done, 1000));
    expect(await textOf('#problems')).toBe('');
  });

  it('plays the film of an example from the website', () => {
    expect(requested).toContain('race/race.mp4');
  });
});
