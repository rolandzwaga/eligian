/** The page of the playground in a browser, served as the website does it. Needs the build */
import { existsSync, readFileSync } from 'node:fs';
import * as http from 'node:http';
import { createRequire } from 'node:module';
import type { AddressInfo } from 'node:net';
import { resolve } from 'node:path';
import { afterAll, beforeAll, expect, vi } from 'vitest';
import { EXAMPLES } from '../../../../website/examples.mjs';
import { playgroundProjects } from '../../../../website/play.mjs';
import {
  type Browser,
  browserCandidates,
  findBrowser,
  launchBrowser,
  type Tab,
} from '../../../cli/src/render/browser.js';

const DIST = resolve(import.meta.dirname, '../../dist');
const WEBSITE = resolve(import.meta.dirname, '../../../../website');
const GSAP_FOLDER = resolve(WEBSITE, '../node_modules/gsap');
const EXAMPLES_FOLDER = resolve(WEBSITE, '../examples');
export const hasBrowser = browserCandidates().some(file => existsSync(file)) || !!process.env.CI;

/** The examples as website/build.mjs writes them */
export const projects: ReadonlyArray<{ readonly id: string; readonly name: string }> =
  playgroundProjects(EXAMPLES, EXAMPLES_FOLDER);

const page =
  () => `<!doctype html><html lang="en"><meta name="viewport" content="width=device-width"><title>Playground</title>
  <style>${['examples.css', 'play.css'].map(file => readFileSync(resolve(WEBSITE, file), 'utf8')).join('')}</style>
  ${readFileSync(resolve(WEBSITE, 'play.html'), 'utf8').replace('{{scripts}}', '/scripts')}`;

let server: http.Server;
let browser: Browser;
export let tab: Tab;
/** The media and the files of GSAP that the page asked for */
export const requested: string[] = [];

export const textOf = (selector: string) =>
  tab.evaluate<string>(`document.querySelector(${JSON.stringify(selector)})?.textContent ?? ''`);
export const isTrue = (expression: string) =>
  vi.waitFor(async () => expect(await tab.evaluate(expression), expression).toBe(true), {
    timeout: 20_000,
    interval: 100,
  });

let visits = 0;
/** @param address a number goes in front of the `#`, or a page with another hash is not loaded again */
export async function openPage(address: string): Promise<void> {
  const [query = '', hash] = address.split('#');
  const fresh = `${query}${query ? '&' : '?'}visit=${++visits}`;
  const path = hash === undefined ? fresh : `${fresh}#${hash}`;
  const loaded = tab.once('Page.loadEventFired');
  await tab.send('Page.navigate', {
    url: `http://127.0.0.1:${(server.address() as AddressInfo).port}/${path}`,
  });
  await loaded;
}
export const NO_PROBLEMS = `document.getElementById('summary').textContent === 'No problems'`;

/** Puts the caret at the end of a line (from 0) and types there; `back`: characters to delete first */
export async function type(file: number, line: number, text: string, back = 0): Promise<void> {
  const target = `document.querySelectorAll('#file-${file} .cm-line')[${line}]`;
  // A click, and not `focus()`: that does not take the focus back from the frame
  const [x, y] = await tab.evaluate<[number, number]>(`(() => {
    ${target}.scrollIntoView({ block: 'center' });
    const { left, top } = ${target}.getBoundingClientRect();
    return [left + 3, top + 8];
  })()`);
  const button = { x, y, button: 'left', clickCount: 1 };
  await tab.send('Input.dispatchMouseEvent', { type: 'mousePressed', ...button });
  await tab.send('Input.dispatchMouseEvent', { type: 'mouseReleased', ...button });
  await tab.evaluate(`(async () => {
    // The editor puts its own caret first, and hears of this one a moment later
    const settled = () => new Promise(done => setTimeout(done, 50));
    await settled();
    const range = document.createRange();
    range.selectNodeContents(${target});
    range.collapse(false);
    getSelection().removeAllRanges();
    getSelection().addRange(range);
    await settled();
  })()`);
  for (let i = 0; i < back; i++) {
    const key = { key: 'Backspace', code: 'Backspace', windowsVirtualKeyCode: 8 };
    await tab.send('Input.dispatchKeyEvent', { type: 'rawKeyDown', ...key });
    await tab.send('Input.dispatchKeyEvent', { type: 'keyUp', ...key });
  }
  await tab.send('Input.insertText', { text });
}

/** Call it in a `describe`: a server and a browser of its own, with the starter opened */
export function usePage(): void {
  beforeAll(async () => {
    server = http.createServer((request, response) => {
      const { pathname } = new URL(request.url ?? '/', 'http://localhost');
      const script = /^\/scripts\/(\w+\.js)$/.exec(pathname)?.[1];
      const example = /^\/scripts\/examples\/(\w+)\.json$/.exec(pathname)?.[1];
      const gsap = /^\/npm\/gsap@[\d.]+\/(dist\/\w+\.min\.js)$/.exec(pathname)?.[1];
      const media = /^\/media\/(.+)$/.exec(pathname)?.[1];
      response.setHeader('Access-Control-Allow-Origin', '*');
      if (script) {
        response.setHeader('Content-Type', 'text/javascript');
        // GSAP comes from the npm package: a test does not depend on the CDN
        response.end(
          readFileSync(resolve(DIST, script), 'utf8').replaceAll(
            'https://cdn.jsdelivr.net',
            `http://${request.headers.host}`
          )
        );
      } else if (gsap) {
        requested.push(gsap);
        response.end(readFileSync(resolve(GSAP_FOLDER, gsap)));
      } else if (example) response.end(JSON.stringify(projects.find(({ id }) => id === example)));
      else if (media) {
        requested.push(media);
        if (media.endsWith('.svg')) response.setHeader('Content-Type', 'image/svg+xml');
        const path = resolve(EXAMPLES_FOLDER, media);
        if (existsSync(path)) response.end(readFileSync(path));
        else response.writeHead(404).end();
      } else if (pathname === '/') {
        response.setHeader('Content-Type', 'text/html');
        response.end(page());
      } else response.writeHead(404).end();
    });
    await new Promise<void>(done => server.listen(0, '127.0.0.1', done));
    browser = await launchBrowser(findBrowser());
    tab = await browser.openTab();
    // Wide enough for the code and the result side by side
    await tab.send('Emulation.setDeviceMetricsOverride', {
      width: 1280,
      height: 800,
      deviceScaleFactor: 1,
      mobile: false,
    });
    await openPage('');
  });

  afterAll(async () => {
    await browser?.close();
    server?.close();
    server?.closeAllConnections();
  });
}

const axe = createRequire(import.meta.url).resolve('axe-core/axe.min.js');

/** What axe-core finds in the page. The presentation is the program's own: `eligian a11y` is for that */
export async function violations(): Promise<unknown[]> {
  await tab.evaluate(`${readFileSync(axe, 'utf8')};undefined`);
  return tab.evaluate(`axe.run(document, { iframes: false }).then(
    ({ violations }) => violations.map(({ id, nodes }) => [id, nodes.map(({ html }) => html)]))`);
}
