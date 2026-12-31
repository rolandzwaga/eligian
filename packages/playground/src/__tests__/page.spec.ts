/**
 * Spec 068 phase 2: the page of the playground in a real browser. What you type changes the
 * presentation, and a program with errors leaves the last one that worked. Needs the build; without
 * a browser it is skipped, but not in CI.
 */
import { existsSync, readFileSync } from 'node:fs';
import * as http from 'node:http';
import type { AddressInfo } from 'node:net';
import { resolve } from 'node:path';
import { afterAll, beforeAll, describe, expect, it, vi } from 'vitest';
import {
  type Browser,
  browserCandidates,
  findBrowser,
  launchBrowser,
  type Tab,
} from '../../../cli/src/render/browser.js';

const DIST = resolve(import.meta.dirname, '../../dist');
const WEBSITE = resolve(import.meta.dirname, '../../../../website');
const hasBrowser = browserCandidates().some(file => existsSync(file)) || !!process.env.CI;

const page = () => `<!doctype html><html lang="en"><title>Playground</title>
  <style>${readFileSync(resolve(WEBSITE, 'play.css'), 'utf8')}</style>
  ${readFileSync(resolve(WEBSITE, 'play.html'), 'utf8').replace('{{scripts}}', '/scripts')}`;

let server: http.Server;
let browser: Browser;
let tab: Tab;

const textOf = (selector: string) =>
  tab.evaluate<string>(`document.querySelector(${JSON.stringify(selector)})?.textContent ?? ''`);
const isTrue = (expression: string) =>
  vi.waitFor(async () => expect(await tab.evaluate(expression), expression).toBe(true), {
    timeout: 20_000,
    interval: 100,
  });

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
      const script = /^\/scripts\/(\w+\.js)$/.exec(request.url ?? '')?.[1];
      response.setHeader('Content-Type', script ? 'text/javascript' : 'text/html');
      response.end(script ? readFileSync(resolve(DIST, script)) : page());
    });
    await new Promise<void>(done => server.listen(0, '127.0.0.1', done));
    browser = await launchBrowser(findBrowser());
    tab = await browser.openTab();
    const loaded = tab.once('Page.loadEventFired');
    await tab.send('Page.navigate', {
      url: `http://127.0.0.1:${(server.address() as AddressInfo).port}/`,
    });
    await loaded;
  });

  afterAll(async () => {
    await browser?.close();
    server?.close();
    server?.closeAllConnections();
  });

  it('plays its own program at once, without problems', async () => {
    await isTrue(`document.getElementById('scrubber').valueAsNumber > 0.2`);
    await isTrue(`document.getElementById('summary').textContent === 'No problems'`);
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
    await isTrue(`document.getElementById('summary').textContent === 'No problems'`);
  });

  it('knows the classes of a stylesheet that is being changed', async () => {
    await type(0, 14, '\n  addClass("shiny")');
    await isTrue(`document.getElementById('problems').textContent.includes('shiny')`);
    await tab.evaluate(`document.getElementById('tab-2').click()`);
    await type(2, 0, '\n.shiny { color: red; }');
    await isTrue(`document.getElementById('summary').textContent === 'No problems'`);
  });
});
