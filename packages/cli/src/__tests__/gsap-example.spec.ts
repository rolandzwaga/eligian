/**
 * GSAP in a presentation (Eligius 4.7), end to end on `examples/gsap-animations/`: tweens, a host
 * choreography, and the Flip recipe connected in the host module's `setup`.
 *
 * GSAP comes from the project (the repository's devDependency here), one copy per bundle; the
 * Flip file is the recipe that the installed Eligius ships.
 */
import * as fs from 'node:fs';
import * as os from 'node:os';
import * as path from 'node:path';
import { fileURLToPath } from 'node:url';
import { Effect } from 'effect';
import type { IEligiusEngine } from 'eligius';
import { JSDOM, VirtualConsole } from 'jsdom';
import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import { createBundle } from '../bundler/index.js';
import { checkPaths } from '../check/check-command.js';
import { stubMissingBrowserApis } from '../smoke/dom-environment.js';
import { runSmoke } from '../smoke/smoke-command.js';

const ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..', '..', '..', '..');
const EXAMPLE = path.join(ROOT, 'examples', 'gsap-animations');
const PROGRAM = path.join(EXAMPLE, 'main.eligian');

const lf = (file: string) => fs.readFileSync(file, 'utf8').replace(/\r\n/g, '\n');

describe('examples/gsap-animations', () => {
  let out: string;

  beforeAll(() => {
    out = fs.mkdtempSync(path.join(os.tmpdir(), 'eligian-gsap-example-'));
  });

  afterAll(() => {
    fs.rmSync(out, { recursive: true, force: true });
  });

  it('its flip-jumps.ts is the recipe of the installed Eligius', () => {
    expect(lf(path.join(EXAMPLE, 'flip-jumps.ts'))).toBe(
      lf(path.join(ROOT, 'node_modules/eligius/src/recipes/gsap/flip-jumps.ts'))
    );
  });

  it('checks clean and plays the same on every path', async () => {
    const [checked] = await checkPaths([PROGRAM], { lint: true, review: true });
    expect(checked.diagnostics).toEqual([]);
    const smoke = await runSmoke([PROGRAM], {
      format: 'json',
      strict: true,
      determinism: true,
      cwd: ROOT,
    });
    expect(JSON.parse(smoke.output)[0].problems).toEqual([]);
  });

  it('runs as a bundle: the tween, the choreography and the morph after a navigation', async () => {
    const result = await Effect.runPromise(
      createBundle(PROGRAM, { outputDir: path.join(out, 'bundle'), force: true })
    );
    const bundle = fs.readFileSync(path.join(result.outputDir, 'bundle.js'), 'utf-8');
    const html = fs.readFileSync(path.join(result.outputDir, 'index.html'), 'utf-8');
    // Eligius' import('gsap') and the host module's share one copy
    expect(bundle.match(/\bGSAP \d+\.\d+/g)).toHaveLength(1);

    const errors: string[] = [];
    const virtualConsole = new VirtualConsole();
    virtualConsole.on('error', (...args: unknown[]) => errors.push(args.map(String).join(' ')));
    virtualConsole.on('jsdomError', error => errors.push(error.message));
    const dom = new JSDOM(html.replace(/<script[\s\S]*?<\/script>/g, ''), {
      runScripts: 'outside-only',
      pretendToBeVisual: true,
      url: 'http://localhost/',
      virtualConsole,
    });
    const window = dom.window as unknown as Window & typeof globalThis;
    stubMissingBrowserApis(window);
    const style = (selector: string) =>
      (window.document.querySelector(selector) as HTMLElement).style;
    const frames = () => new Promise(resolve => setTimeout(resolve, 80));
    try {
      dom.window.eval(bundle);
      // jsdom fires the event itself; a second one would start a second engine
      await new Promise(resolve => window.document.addEventListener('DOMContentLoaded', resolve));
      const engine: IEligiusEngine = await (
        window as unknown as { EligiusBundled: { ready: Promise<IEligiusEngine> } }
      ).EligiusBundled.ready;
      engine.pause();

      await engine.seek(0.5);
      await frames();
      expect(Number(style('#title').opacity)).toBeGreaterThan(0);
      expect(Number(style('#title').opacity)).toBeLessThan(1);
      await engine.seek(3.4);
      await frames();
      // The tween of 0s..1s gave the title its own style back
      expect(style('#title').opacity).toBe('');
      expect(style('#hare .face img').transform).not.toBe('');

      const navigated = engine.navigate('tortoise');
      engine.pause();
      await navigated;
      await frames();
      // The Flip runs on the wall clock and owns the cards meanwhile
      expect(window.document.querySelector('#stage')?.classList.contains('open')).toBe(true);
      expect(style('#tortoise').transform).not.toBe('');
      expect(errors).toEqual([]);
      await engine.destroy();
    } finally {
      dom.window.close();
    }
  });
});

describe('the setup of a host module under smoke', () => {
  let dir: string;

  beforeAll(() => {
    dir = fs.mkdtempSync(path.join(os.tmpdir(), 'eligian-host-setup-'));
    fs.writeFileSync(path.join(dir, 'layout.html'), '<div id="stage"></div>\n');
    fs.writeFileSync(path.join(dir, 'styles.css'), '#stage {}\n');
    fs.writeFileSync(path.join(dir, 'missing.ts'), 'export const operations = {};\n');
    fs.writeFileSync(
      path.join(dir, 'throwing.ts'),
      "export function setup() { throw new Error('no engine for you'); }\n"
    );
    for (const host of ['missing', 'throwing']) {
      fs.writeFileSync(
        path.join(dir, `${host}.eligian`),
        `layout "./layout.html"\nstyles "./styles.css"\nextensions "./${host}.ts" { setup }\ntimeline "t" in "#stage" using raf { at 0s..1s [ selectElement("#stage") ] }\n`
      );
    }
  });

  afterAll(() => {
    fs.rmSync(dir, { recursive: true, force: true });
  });

  it.each([
    ['missing', `does not export setup`],
    ['throwing', 'failed: no engine for you'],
  ])('%s: one error', async (name, text) => {
    const outcome = await runSmoke([`${name}.eligian`], {
      format: 'json',
      strict: false,
      cwd: dir,
    });
    const problems = JSON.parse(outcome.output)[0].problems as { message: string }[];
    expect(problems.map(p => p.message)).toEqual([expect.stringContaining(text)]);
  });
});
