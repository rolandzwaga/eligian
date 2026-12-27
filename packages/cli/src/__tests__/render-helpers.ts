/** For the specs of `eligian render` (spec 063) that make a real video, and look at it again. */
import { existsSync } from 'node:fs';
import * as http from 'node:http';
import type { AddressInfo } from 'node:net';
import { resolve } from 'node:path';
import { browserCandidates, findBrowser, launchBrowser } from '../render/browser.js';
import { serveFile } from '../serve-file.js';

/**
 * They need the build (dist/render-*.js) and a Chrome or Edge. Without a browser they are skipped,
 * but not in CI, whose runners have one.
 */
export const canRender =
  existsSync(resolve(import.meta.dirname, '../../dist/render-encoder.js')) &&
  (browserCandidates().some(file => existsSync(file)) || !!process.env.CI);

export const RENDER_LIMIT_MS = 90_000;

/** Runs an expression in a page of a browser that has the video at `/video` */
export async function withVideo<T>(file: string, expression: string): Promise<T> {
  const server = http.createServer((request, response) => {
    if (request.url === '/video') void serveFile(file, request, response);
    else response.writeHead(200, { 'Content-Type': 'text/html' }).end('<!doctype html>');
  });
  await new Promise<void>(done => server.listen(0, '127.0.0.1', done));
  const browser = await launchBrowser(findBrowser());
  try {
    const tab = await browser.openTab();
    const loaded = tab.once('Page.loadEventFired');
    await tab.send('Page.navigate', {
      url: `http://127.0.0.1:${(server.address() as AddressInfo).port}/`,
    });
    await loaded;
    return await tab.evaluate<T>(expression);
  } finally {
    await browser.close();
    server.close();
    server.closeAllConnections();
  }
}

/** On row `y`: where the white starts and ends in the frames of a video, and how long it is */
export const whiteOnRow = (file: string, times: readonly number[], y: number) =>
  withVideo<{ duration: number; found: (readonly [number, number])[] }>(
    file,
    `(async () => {
      const video = document.createElement('video');
      video.muted = true;
      video.src = '/video';
      await new Promise((ok, no) => { video.onloadeddata = ok; video.onerror = () => no(new Error(video.error.message)); });
      const canvas = new OffscreenCanvas(video.videoWidth, video.videoHeight);
      const context = canvas.getContext('2d');
      const found = [];
      for (const time of ${JSON.stringify(times)}) {
        await new Promise(ok => { video.onseeked = ok; video.currentTime = time; });
        context.drawImage(video, 0, 0);
        const { data } = context.getImageData(0, ${y}, canvas.width, 1);
        const white = [...Array(canvas.width).keys()].filter(x => data[x * 4] > 128);
        found.push([white[0], white[white.length - 1] + 1]);
      }
      return { duration: video.duration, found };
    })()`
  );
