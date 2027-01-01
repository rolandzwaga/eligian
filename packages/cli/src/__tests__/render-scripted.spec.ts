/**
 * What a script of the page moves, in a real browser (`render/page/animations.ts`, `scroll.ts`,
 * `css-images.ts`): as in a browser, and the same in every render.
 */
import { mkdtempSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import { renderVideo } from '../render/render.js';
import { canRender, RENDER_LIMIT_MS, whiteOnRow } from './render-helpers.js';

const HOST = `const box = name => document.querySelector(name);
const say = (name, value) => console.error(name + ' ' + Math.round(value()));
const moved = name => {
  const animation = box(name).animate([{ left: '0px' }, { left: '1000px' }], { duration: 1000, fill: 'both' });
  const left = () => parseFloat(getComputedStyle(box(name)).left);
  return { animation, at: (ms, then) => setTimeout(() => (then ? then(animation) : say(name, left)), ms) };
};
export const operations = {
  go(data) {
    const paused = moved('#paused');
    paused.animation.pause();
    paused.animation.currentTime = 500;
    paused.at(600);
    const back = moved('#back');
    back.at(500, a => a.reverse());
    back.at(700);
    const slow = moved('#slow');
    slow.at(200, a => a.updatePlaybackRate(0.5));
    slow.at(600, a => console.error('rate ' + a.playbackRate));
    slow.at(600);
    const done = moved('#done');
    done.at(300, a => a.finish());
    done.at(400);
    const scroller = box('#scroller');
    scroller.scrollTop = 3000;
    setTimeout(() => say('#scroller', () => scroller.scrollTop), 400);
    return data;
  },
};
`;

let directory: string;
beforeAll(() => {
  directory = mkdtempSync(join(tmpdir(), 'eligian-scripted-'));
});
afterAll(() => rmSync(directory, { recursive: true, force: true }));

const write = (files: Readonly<Record<string, string>>): void => {
  for (const [name, text] of Object.entries(files)) writeFileSync(join(directory, name), text);
};

describe.skipIf(!canRender)('a render of', () => {
  it(
    'animations and a scroll that a script controls (F069, F070)',
    async () => {
      const names = ['paused', 'back', 'slow', 'done'];
      write({
        'host.js': HOST,
        'moving.html': `<div id="stage">${names.map(name => `<i id="${name}"></i>`).join('')}<div id="scroller"><p></p></div></div>`,
        'moving.css': `#stage i { position: absolute }
#scroller { height: 50px; overflow: auto; scroll-behavior: smooth }
#scroller p { height: 9000px }`,
        'moving.eligian': `layout "./moving.html"
styles "./moving.css"
extensions "./host.js" { operation go() }
timeline "main" in "#stage" using raf { at 0s..1s [ go() ] [] }`,
      });
      const run = async (name: string) => {
        const said: string[] = [];
        await renderVideo(join(directory, 'moving.eligian'), {
          output: join(directory, name),
          width: 320,
          height: 180,
          fps: 10,
          onWarning: text => said.push(text.replace('console error: ', '')),
        });
        return said.sort();
      };
      const first = await run('a.mp4');
      expect(first.filter(text => !text.startsWith('#scroller'))).toEqual([
        '#back 300',
        '#done 1000',
        '#paused 500',
        '#slow 400',
        'rate 0.5',
      ]);
      expect(first.find(text => text.startsWith('#scroller'))).toMatch(/ [12]\d{3}$/);
      expect(await run('b.mp4')).toEqual(first);
    },
    RENDER_LIMIT_MS
  );

  it(
    'a background image has it from its first frame on (F071)',
    async () => {
      // Slow to decode: 12 million pixels, white
      const svg =
        '<svg xmlns="http://www.w3.org/2000/svg" width="4000" height="3000"><filter id="f"><feTurbulence baseFrequency=".05" numOctaves="5"/></filter><rect width="4000" height="3000" filter="url(#f)"/><rect width="4000" height="3000" fill="#fff"/></svg>';
      write({
        'big.svg': svg,
        'page.html': '<div id="stage"><i></i></div>',
        'page.css':
          'body { margin: 0; background: #000 } #stage { width: 320px; height: 180px } #stage i { position: absolute; left: 300px; top: 0; width: 10px; height: 180px; background: #fff } #stage.on { background: url("./big.svg") }',
        'page.eligian': `layout "./page.html"
styles "./page.css"
timeline "main" in "#stage" using raf { at 0.5s..1s target "#stage" [ addClass("on") ] [] }`,
      });
      const output = join(directory, 'image.mp4');
      await renderVideo(join(directory, 'page.eligian'), {
        output,
        width: 320,
        height: 180,
        fps: 10,
      });
      const { found } = await whiteOnRow(output, [0.45, 0.55], 90);
      expect(Math.abs(found[0][0] - 300)).toBeLessThan(3);
      expect(found[1][0]).toBeLessThan(3);
    },
    RENDER_LIMIT_MS
  );
});
