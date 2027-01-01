/**
 * Spec 058 Phase 4 (FR-013): `createBundle` hands back the Eligian map and the
 * compiled config of the compile it bundled, so `eligian dev` can locate
 * runtime errors in the bundle it serves.
 *
 * FR-015: the generated `init` calls every `window.__eligianDevHooks` function
 * with the engine before `engine.init()`, so `eligian dev` sees position 0's errors.
 */
import * as fs from 'node:fs';
import * as os from 'node:os';
import * as path from 'node:path';
import { Effect } from 'effect';
import { afterAll, beforeAll, describe, expect, it, vi } from 'vitest';
import { createBundle } from '../../bundler/index.js';
import { DEV_HOOK_SNIPPET, generateEntryPoint } from '../../bundler/runtime-bundler.js';
import type { BundleResult } from '../../bundler/types.js';
import { openPage } from '../open-page.js';

interface HookedEngine {
  on: unknown;
  init: (...args: unknown[]) => Promise<unknown>;
  position: number;
  destroy(): Promise<void>;
}

interface DevWindow {
  __eligianDevHooks?: ((engine: HookedEngine) => void)[];
}

const countOf = (text: string, snippet: string) => text.split(snippet).length - 1;

const PROGRAM = `layout "./layout.html"
styles "./styles.css"

timeline "intro" in "#stage" using raf {
  at 0s..5s [
    selectElement("#a")
    addClass("on")
  ] [
    selectElement("#a")
    removeClass("on")
  ]
  at 5s..10s [
    selectElement("#b")
    addClass("on")
  ] [
    selectElement("#b")
    removeClass("on")
  ]
}
`;

describe('bundle dev hook', () => {
  let dir: string;
  let outputDir: string;
  let result: BundleResult;

  beforeAll(async () => {
    dir = fs.mkdtempSync(path.join(os.tmpdir(), 'eligian-bundle-dev-hook-'));
    outputDir = path.join(dir, 'out');
    fs.writeFileSync(
      path.join(dir, 'layout.html'),
      '<div id="stage"><div id="a"></div><div id="b"></div></div>'
    );
    fs.writeFileSync(path.join(dir, 'styles.css'), '#stage {}\n#a {}\n#b {}\n.on {}\n');
    fs.writeFileSync(path.join(dir, 'main.eligian'), PROGRAM);
    result = await Effect.runPromise(
      createBundle(path.join(dir, 'main.eligian'), { outputDir, force: true })
    );
  }, 60000);

  afterAll(() => {
    fs.rmSync(dir, { recursive: true, force: true });
  });

  it('BundleResult carries the map and config of its compile', () => {
    const ids = (result.config.timelines ?? []).flatMap(timeline =>
      (timeline.timelineActions ?? []).map(action => action.id)
    );
    expect(ids).toHaveLength(2);
    const mapIds = Object.keys(result.map.actions);
    for (const id of ids) {
      expect(mapIds).toContain(id);
    }
    expect(result.map.source).toMatch(/main\.eligian$/);

    const bundle = fs.readFileSync(path.join(outputDir, 'bundle.js'), 'utf-8');
    for (const id of ids) {
      expect(bundle).toContain(id);
    }
  });

  const openBundle = async (beforeStart: (window: DevWindow) => void) => {
    const page = await openPage(fs.readFileSync(path.join(outputDir, 'index.html'), 'utf-8'));
    const devWindow = page.window as unknown as DevWindow;
    beforeStart(devWindow);
    const bundle = fs.readFileSync(path.join(outputDir, 'bundle.js'), 'utf-8');
    return { page, devWindow, ready: page.start<HookedEngine>(bundle).ready };
  };

  it('the entry point and the bundle carry DEV_HOOK_SNIPPET exactly once', () => {
    const entry = generateEntryPoint(result.config, ['selectElement', 'addClass', 'removeClass']);
    expect(countOf(entry, DEV_HOOK_SNIPPET)).toBe(1);
    const created = entry.indexOf('factory.createEngine(CONFIG);');
    const hook = entry.indexOf(DEV_HOOK_SNIPPET);
    const initCall = entry.indexOf('return engine.init()');
    expect(created).toBeGreaterThan(-1);
    expect(hook).toBeGreaterThan(created);
    expect(initCall).toBeGreaterThan(hook);

    const bundle = fs.readFileSync(path.join(outputDir, 'bundle.js'), 'utf-8');
    expect(countOf(bundle, DEV_HOOK_SNIPPET)).toBe(1);
  });

  it('calls every __eligianDevHooks function once with the engine before init', async () => {
    const order: string[] = [];
    const hook = vi.fn((engine: HookedEngine) => {
      order.push('hook');
      const init = engine.init.bind(engine);
      engine.init = (...args: unknown[]) => {
        order.push('init');
        return init(...args);
      };
    });
    const { page, ready } = await openBundle(window => {
      window.__eligianDevHooks = [hook];
    });
    try {
      await ready;
      expect(hook).toHaveBeenCalledTimes(1);
      const argument = hook.mock.calls[0][0];
      expect(typeof argument.on).toBe('function');
      expect(typeof argument.init).toBe('function');
      expect(order.slice(0, 2)).toEqual(['hook', 'init']);
    } finally {
      await page.close();
    }
  }, 30000);

  it('without the global, nothing is called and the bundle still starts', async () => {
    const { page, devWindow, ready } = await openBundle(() => {});
    try {
      expect(devWindow.__eligianDevHooks).toBeUndefined();
      const engine = await ready;
      expect(typeof engine.position).toBe('number');
    } finally {
      await page.close();
    }
  }, 30000);
});
