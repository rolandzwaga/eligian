/**
 * A built bundle plays: `createBundle` on a real program, the bundle evaluated
 * in its own jsdom window, DOMContentLoaded, then `EligiusBundled.ready`.
 *
 * The entry point registers exactly the resources the configuration names
 * with `createImporter` from `eligius/runtime`, so a name it misses fails at
 * init. Before this test a scroll timeline's `ScrollPositionSource` (a
 * timeline-level override) was missed and the bundle did not start.
 */
import * as fs from 'node:fs';
import * as os from 'node:os';
import * as path from 'node:path';
import { Effect } from 'effect';
import { JSDOM, VirtualConsole } from 'jsdom';
import { afterAll, beforeAll, describe, expect, it, vi } from 'vitest';
import { createBundle } from '../../bundler/index.js';
import { installCanvasContexts } from '../../smoke/canvas-contexts.js';
import { stubMissingBrowserApis } from '../../smoke/dom-environment.js';

const PROGRAM = `layout "./layout.html"
styles "./styles.css"

timeline "intro" in "#stage" using raf {
  at 0s..5s [
    selectElement("#a")
    addClass("on")
    on click "#a" pause
  ] [
    selectElement("#a")
    removeClass("on")
  ]
}

timeline "story" in "#stage" using scroll "#scroller" duration 10s {
  at 0s..10s [ selectElement("#b") addClass("on") ]
}
`;

interface Bundled {
  readonly ready: Promise<{ destroy(): Promise<void> }>;
  readonly CONFIG: { timelines: unknown[] };
}

describe('a built bundle runs (createImporter from eligius/runtime)', () => {
  let dir: string;
  let bundle: string;
  let html: string;

  beforeAll(async () => {
    dir = fs.mkdtempSync(path.join(os.tmpdir(), 'eligian-bundle-runs-'));
    fs.writeFileSync(
      path.join(dir, 'layout.html'),
      '<div id="stage"><div id="scroller"><div id="a"></div><div id="b"></div></div></div>'
    );
    fs.writeFileSync(
      path.join(dir, 'styles.css'),
      '#stage {}\n#scroller {}\n#a {}\n#b {}\n.on {}\n'
    );
    fs.writeFileSync(path.join(dir, 'main.eligian'), PROGRAM);
    const result = await Effect.runPromise(
      createBundle(path.join(dir, 'main.eligian'), {
        outputDir: path.join(dir, 'out'),
        force: true,
      })
    );
    bundle = fs.readFileSync(path.join(result.outputDir, 'bundle.js'), 'utf-8');
    html = fs.readFileSync(path.join(result.outputDir, 'index.html'), 'utf-8');
  }, 60000);

  afterAll(() => {
    fs.rmSync(dir, { recursive: true, force: true });
  });

  it('imports from eligius/runtime only: no EligiusResourceImporter in the bundle', () => {
    expect(bundle).toContain('createImporter');
    expect(bundle).not.toContain('EligiusResourceImporter');
  });

  it('initializes and starts, the scroll timeline included', async () => {
    const errors: string[] = [];
    const virtualConsole = new VirtualConsole();
    virtualConsole.on('error', (...args: unknown[]) => errors.push(args.map(String).join(' ')));
    virtualConsole.on('jsdomError', error => errors.push(error.message));
    // The page without its script tag: the bundle is evaluated below
    const dom = new JSDOM(html.replace(/<script[\s\S]*?<\/script>/g, ''), {
      runScripts: 'outside-only',
      pretendToBeVisual: true,
      url: 'http://localhost/',
      virtualConsole,
    });
    const window = dom.window as unknown as Window & typeof globalThis;
    stubMissingBrowserApis(window);
    try {
      dom.window.eval(bundle);
      window.document.dispatchEvent(new window.Event('DOMContentLoaded'));
      const bundled = (window as unknown as { EligiusBundled: Bundled }).EligiusBundled;
      expect(bundled.CONFIG.timelines).toHaveLength(2);

      const engine = await bundled.ready;
      expect(errors).toEqual([]);
      // The raf timeline's first event ran
      expect(window.document.querySelector('#a')?.classList.contains('on')).toBe(true);
      await engine.destroy();
    } finally {
      dom.window.close();
    }
  }, 30000);
});

describe('a bundle that opens on a keyboard timeline', () => {
  let dir: string;

  beforeAll(() => {
    dir = fs.mkdtempSync(path.join(os.tmpdir(), 'eligian-bundle-keyboard-'));
    fs.writeFileSync(
      path.join(dir, 'layout.html'),
      '<div id="stage"><p id="a"></p><p id="b"></p></div>'
    );
    fs.writeFileSync(path.join(dir, 'styles.css'), '#stage {}\n#a {}\n#b {}\n.on {}\n.open {}\n');
    fs.writeFileSync(
      path.join(dir, 'main.eligian'),
      `layout "./layout.html"
styles "./styles.css"

timeline "deck" in "#stage" using keyboard step 5s {
  on enter [ selectElement("#stage") addClass("open") ]
  at 0s..5s [ selectElement("#a") addClass("on") ] [ selectElement("#a") removeClass("on") ]
  at 5s..10s [ selectElement("#b") addClass("on") ] [ selectElement("#b") removeClass("on") ]
}
`
    );
  });

  afterAll(() => {
    fs.rmSync(dir, { recursive: true, force: true });
  });

  it('shows the first slide before any key press, and the next one after a press', async () => {
    const result = await Effect.runPromise(
      createBundle(path.join(dir, 'main.eligian'), {
        outputDir: path.join(dir, 'out'),
        force: true,
      })
    );
    const html = fs.readFileSync(path.join(result.outputDir, 'index.html'), 'utf-8');
    const errors: string[] = [];
    const virtualConsole = new VirtualConsole();
    virtualConsole.on('error', (...args: unknown[]) => errors.push(args.map(String).join(' ')));
    virtualConsole.on('jsdomError', error => errors.push(error.message));
    // The page without its script tag: the bundle is evaluated below
    const dom = new JSDOM(html.replace(/<script[\s\S]*?<\/script>/g, ''), {
      runScripts: 'outside-only',
      pretendToBeVisual: true,
      url: 'http://localhost/',
      virtualConsole,
    });
    const window = dom.window as unknown as Window & typeof globalThis;
    const classes = () =>
      ['#stage', '#a', '#b'].map(id => window.document.querySelector(id)?.className);
    let engine: { destroy(): Promise<void> } | undefined;
    try {
      // The page's own DOMContentLoaded has to be over: a second one would start a second engine
      if (window.document.readyState !== 'complete') {
        await new Promise(resolve => window.addEventListener('load', resolve, { once: true }));
      }
      stubMissingBrowserApis(window);
      dom.window.eval(fs.readFileSync(path.join(result.outputDir, 'bundle.js'), 'utf-8'));
      window.document.dispatchEvent(new window.Event('DOMContentLoaded'));
      engine = await (window as unknown as { EligiusBundled: Bundled }).EligiusBundled.ready;

      await vi.waitFor(() => expect(classes()).toEqual(['open', 'on', '']));
      for (const type of ['keydown', 'keyup']) {
        window.document.body.dispatchEvent(
          new window.KeyboardEvent(type, { key: 'ArrowRight', bubbles: true })
        );
      }
      await vi.waitFor(() => expect(classes()).toEqual(['open', '', 'on']));
      expect(errors).toEqual([]);
    } finally {
      await engine?.destroy();
      dom.window.close();
    }
  }, 60000);
});

describe('a bundle that opens on an audio timeline', () => {
  let dir: string;

  beforeAll(() => {
    dir = fs.mkdtempSync(path.join(os.tmpdir(), 'eligian-bundle-media-'));
    fs.writeFileSync(
      path.join(dir, 'layout.html'),
      '<div id="stage"></div><button id="play">Play</button>'
    );
    fs.writeFileSync(path.join(dir, 'styles.css'), '#stage {}\n#play {}\n.open {}\n');
    fs.writeFileSync(path.join(dir, 'voice.mp3'), '');
    fs.writeFileSync(
      path.join(dir, 'main.eligian'),
      `layout "./layout.html"
styles "./styles.css"

timeline "voice" in "#stage" using audio from "./voice.mp3" {
  on enter [ selectElement("#stage") addClass("open") on click "#play" play ]
}
`
    );
  });

  afterAll(() => {
    fs.rmSync(dir, { recursive: true, force: true });
  });

  /** Runs the bundle in a page whose media refuse to play with `refusal` */
  async function runWith(refusal: string) {
    const result = await Effect.runPromise(
      createBundle(path.join(dir, 'main.eligian'), {
        outputDir: path.join(dir, 'out'),
        force: true,
      })
    );
    const html = fs.readFileSync(path.join(result.outputDir, 'index.html'), 'utf-8');
    const errors: string[] = [];
    const virtualConsole = new VirtualConsole();
    virtualConsole.on('error', (...args: unknown[]) => errors.push(args.map(String).join(' ')));
    const dom = new JSDOM(html.replace(/<script[\s\S]*?<\/script>/g, ''), {
      runScripts: 'outside-only',
      pretendToBeVisual: true,
      url: 'http://localhost/',
      virtualConsole,
    });
    const window = dom.window as unknown as Window & typeof globalThis;
    if (window.document.readyState !== 'complete') {
      await new Promise(resolve => window.addEventListener('load', resolve, { once: true }));
    }
    stubMissingBrowserApis(window);
    const media = window.HTMLMediaElement.prototype;
    media.load = function load(this: HTMLMediaElement) {
      window.setTimeout(() => {
        for (const type of ['loadedmetadata', 'canplay', 'canplaythrough']) {
          this.dispatchEvent(new window.Event(type));
        }
      });
    };
    media.pause = () => {};
    media.canPlayType = () => 'maybe';
    media.play = () => Promise.reject(new window.DOMException('refused', refusal));
    Object.defineProperty(media, 'readyState', { get: () => 4 });
    Object.defineProperty(media, 'duration', { get: () => 10 });
    dom.window.eval(fs.readFileSync(path.join(result.outputDir, 'bundle.js'), 'utf-8'));
    window.document.dispatchEvent(new window.Event('DOMContentLoaded'));
    const { ready } = (window as unknown as { EligiusBundled: Bundled }).EligiusBundled;
    return { ready, errors, window: dom.window };
  }

  it('is ready, without an error, when the browser waits for a click', async () => {
    const { ready, errors, window } = await runWith('NotAllowedError');
    try {
      const engine = await ready;
      expect(errors).toEqual([]);
      await engine.destroy();
    } finally {
      window.close();
    }
  }, 60000);

  it('still fails when the recording cannot be played', async () => {
    const { ready, window } = await runWith('NotSupportedError');
    try {
      await expect(ready).rejects.toThrow('refused');
    } finally {
      window.close();
    }
  }, 60000);
});

/**
 * Spec 060 phase 3 (FR-014, SC-012): the entry point registers every declared renderer, so a
 * CanvasController attached in the init block finds its host renderer and sets it up.
 */
describe('a declared 2D renderer runs in the bundle (spec 060 phase 3)', () => {
  const fixture = path.join(__dirname, '..', '__fixtures__', 'renderers');
  let dir: string;
  let bundle: string;
  let html: string;

  beforeAll(async () => {
    dir = fs.mkdtempSync(path.join(os.tmpdir(), 'eligian-bundle-renderers-'));
    fs.cpSync(fixture, dir, { recursive: true });
    const result = await Effect.runPromise(
      createBundle(path.join(dir, 'main.eligian'), {
        outputDir: path.join(dir, 'out'),
        force: true,
      })
    );
    bundle = fs.readFileSync(path.join(result.outputDir, 'bundle.js'), 'utf-8');
    html = fs.readFileSync(path.join(result.outputDir, 'index.html'), 'utf-8');
  }, 60000);

  afterAll(() => {
    fs.rmSync(dir, { recursive: true, force: true });
  });

  it('runs the renderer', async () => {
    const errors: string[] = [];
    const virtualConsole = new VirtualConsole();
    virtualConsole.on('error', (...args: unknown[]) => errors.push(args.map(String).join(' ')));
    virtualConsole.on('jsdomError', error => errors.push(error.message));
    // The page without its script tag: the bundle is evaluated below
    const dom = new JSDOM(html.replace(/<script[\s\S]*?<\/script>/g, ''), {
      runScripts: 'outside-only',
      pretendToBeVisual: true,
      url: 'http://localhost/',
      virtualConsole,
    });
    const window = dom.window as unknown as Window & typeof globalThis;
    let engine: { destroy(): Promise<void> } | undefined;
    try {
      // jsdom fires its own DOMContentLoaded after construction; the bundle is evaluated after
      // it, so the dispatch below starts exactly one engine
      if (window.document.readyState !== 'complete') {
        await new Promise(resolve => window.addEventListener('load', resolve, { once: true }));
      }
      stubMissingBrowserApis(window);
      installCanvasContexts(window);
      dom.window.eval(bundle);
      window.document.dispatchEvent(new window.Event('DOMContentLoaded'));
      engine = await (window as unknown as { EligiusBundled: Bundled }).EligiusBundled.ready;

      expect((window as unknown as { __dotsSetup?: number }).__dotsSetup).toBe(1);
      expect(window.document.querySelectorAll('#stage > canvas.eligius-canvas')).toHaveLength(1);
      expect(errors).toEqual([]);
    } finally {
      await engine?.destroy();
      dom.window.close();
    }
  }, 30000);
});

/**
 * Spec 060 phase 4 (FR-011, SC-012): the entry point registers the program's shader templates
 * with createImporter, so the `template:shader/dots.frag` option resolves and the renderer's
 * setup receives the shader text.
 */
describe('a shader reaches the renderer in the bundle (spec 060 phase 4)', () => {
  const fixture = path.join(__dirname, '..', '__fixtures__', 'shaders-smoke');
  const dirs: string[] = [];

  /** A temp copy of the fixture, `dots.frag` passed through `rewrite`; returns the copy and the text. */
  const copyFixture = (rewrite: (text: string) => string = text => text) => {
    const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'eligian-bundle-shaders-'));
    dirs.push(dir);
    fs.cpSync(fixture, dir, { recursive: true });
    const frag = path.join(dir, 'dots.frag');
    const text = fs.readFileSync(frag, 'utf8');
    fs.writeFileSync(frag, rewrite(text));
    return { dir, text };
  };

  /** Bundles the copy, plays it in jsdom up to `ready`; the renderer's `__dotsFrag` and the errors. */
  const bundleAndRun = async (dir: string) => {
    const result = await Effect.runPromise(
      createBundle(path.join(dir, 'main.eligian'), {
        outputDir: path.join(dir, 'out'),
        force: true,
      })
    );
    const bundle = fs.readFileSync(path.join(result.outputDir, 'bundle.js'), 'utf-8');
    const html = fs.readFileSync(path.join(result.outputDir, 'index.html'), 'utf-8');
    const errors: string[] = [];
    const virtualConsole = new VirtualConsole();
    virtualConsole.on('error', (...args: unknown[]) => errors.push(args.map(String).join(' ')));
    virtualConsole.on('jsdomError', error => errors.push(error.message));
    // The page without its script tag: the bundle is evaluated below
    const dom = new JSDOM(html.replace(/<script[\s\S]*?<\/script>/g, ''), {
      runScripts: 'outside-only',
      pretendToBeVisual: true,
      url: 'http://localhost/',
      virtualConsole,
    });
    const window = dom.window as unknown as Window & typeof globalThis;
    let engine: { destroy(): Promise<void> } | undefined;
    try {
      // The page's own DOMContentLoaded has to be over: a second one would start a second engine
      if (window.document.readyState !== 'complete') {
        await new Promise(resolve => window.addEventListener('load', resolve, { once: true }));
      }
      stubMissingBrowserApis(window);
      installCanvasContexts(window);
      dom.window.eval(bundle);
      window.document.dispatchEvent(new window.Event('DOMContentLoaded'));
      engine = await (window as unknown as { EligiusBundled: Bundled }).EligiusBundled.ready;
      return { frag: (window as unknown as { __dotsFrag?: string }).__dotsFrag, errors };
    } finally {
      await engine?.destroy();
      dom.window.close();
    }
  };

  afterAll(() => {
    for (const dir of dirs) fs.rmSync(dir, { recursive: true, force: true });
  });

  it('setup sees the shader text', async () => {
    const { dir } = copyFixture();
    const { frag, errors } = await bundleAndRun(dir);

    expect(frag).toBe(fs.readFileSync(path.join(dir, 'dots.frag'), 'utf8'));
    expect(errors).toEqual([]);
  }, 60000);

  it('a BOM shader reaches the bundle entry without the BOM', async () => {
    const { dir, text } = copyFixture(source => `\uFEFF${source}`);
    const { frag, errors } = await bundleAndRun(dir);

    expect(frag).toBe(text);
    expect(frag?.charCodeAt(0)).not.toBe(0xfeff);
    expect(errors).toEqual([]);
  }, 60000);
});
