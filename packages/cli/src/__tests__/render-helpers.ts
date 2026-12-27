/** For the specs of `eligian render` (spec 063) that make a real video, and look at it again. */
import { existsSync, readFileSync } from 'node:fs';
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

const MEDIABUNNY = resolve(
  import.meta.dirname,
  '../../node_modules/mediabunny/dist/bundles/mediabunny.mjs'
);

/** Runs an expression in a page of a browser that has the video at `/video`, and `/mediabunny.mjs` */
export async function withVideo<T>(file: string, expression: string): Promise<T> {
  const server = http.createServer((request, response) => {
    if (request.url === '/video') void serveFile(file, request, response);
    else if (request.url === '/mediabunny.mjs')
      response.writeHead(200, { 'Content-Type': 'text/javascript' }).end(readFileSync(MEDIABUNNY));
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

/**
 * On row `y`: where the white starts and ends in the frames of a video, and how long it is.
 *
 * The frames come from the decoder and not from a `<video>` that seeks: on a busy computer `seeked`
 * comes before the new frame can be drawn, and the canvas gets an older frame or nothing.
 */
export const whiteOnRow = (file: string, times: readonly number[], y: number) =>
  withVideo<{ duration: number; found: (readonly [number, number])[] }>(
    file,
    `(async () => {
      const video = document.createElement('video');
      video.muted = true;
      video.src = '/video';
      await new Promise((ok, no) => { video.onloadeddata = ok; video.onerror = () => no(new Error(video.error.message)); });
      const { ALL_FORMATS, BlobSource, Input, VideoSampleSink } = await import('/mediabunny.mjs');
      const file = await (await fetch('/video')).blob();
      const input = new Input({ formats: ALL_FORMATS, source: new BlobSource(file) });
      const frames = new VideoSampleSink(await input.getPrimaryVideoTrack());
      const canvas = new OffscreenCanvas(video.videoWidth, video.videoHeight);
      const context = canvas.getContext('2d');
      const found = [];
      for (const time of ${JSON.stringify(times)}) {
        const frame = await frames.getSample(time);
        if (!frame) throw new Error('the video has no frame at ' + time + ' s');
        frame.draw(context, 0, 0);
        frame.close();
        const { data } = context.getImageData(0, ${y}, canvas.width, 1);
        const white = [...Array(canvas.width).keys()].filter(x => data[x * 4] > 128);
        if (white.length === 0) throw new Error('no white on row ${y} at ' + time + ' s');
        found.push([white[0], white[white.length - 1] + 1]);
      }
      return { duration: video.duration, found };
    })()`
  );
