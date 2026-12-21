/**
 * Spec 060 phase 1 (FR-019, SC-008, SC-008b registration order): a `CanvasController` attaches
 * under `eligian smoke`, with a renderer given through the test-only `SmokeOptions.registrations`.
 * FR-020 / SC-009: a detach while the renderer's setup is pending is a teardown, never a problem,
 * on all four report routes.
 */
import * as fs from 'node:fs';
import * as os from 'node:os';
import * as path from 'node:path';
import type { IRendererContext } from 'eligius';
import { afterAll, beforeAll, beforeEach, describe, expect, it, vi } from 'vitest';
import { compileFile } from '../compile-file.js';
import { loadEligius, smokeWindow } from '../smoke/dom-environment.js';
import { type SmokeCode, type SmokeResult, smokeConfig } from '../smoke/smoke-runner.js';
import { isTeardownReport, TEARDOWN_MESSAGE } from '../smoke/teardown.js';

// SC-009(a)/(b): the predicate is observed (a) and stubbed (b); it lives in its own module (C-7)
vi.mock('../smoke/teardown.js', async importOriginal => {
  const real = await importOriginal<typeof import('../smoke/teardown.js')>();
  return { ...real, isTeardownReport: vi.fn(real.isTeardownReport) };
});

/** The host fixture: `X` is declared in an extensions block and added in `on enter`. */
const HOST_DIR = path.join(__dirname, '__fixtures__', 'frame-parameters', 'host');

const LAYOUT = '<div id="stage"><div id="globe"></div></div>\n';
const STYLES = '#stage {}\n#globe {}\n';
const CANVAS_PROGRAM = `layout "./layout.html"
styles "./styles.css"
extensions "./host.ts" {
  renderer Test2D
}
timeline "main" in "#stage" using raf {
  on enter [ selectElement("#globe") addController("CanvasController", "Test2D", "globe") ]
  at 0s..1s [ selectElement("#globe") ] []
}
`;

/**
 * A 2D renderer class whose calls are recorded; the methods are on the prototype, where
 * EligiusResourceImporter looks for them.
 */
function rendererClass() {
  const setup = vi.fn(async (_context: IRendererContext) => {});
  const render = vi.fn();
  const dispose = vi.fn();
  class Test2D {
    contextType = '2d' as const;
    setup(context: IRendererContext) {
      return setup(context);
    }
    render() {
      render();
    }
    dispose() {
      dispose();
    }
  }
  return { Test2D, setup, render, dispose };
}

describe('CanvasController under smoke', () => {
  let cwd: string;

  beforeAll(() => {
    cwd = fs.mkdtempSync(path.join(os.tmpdir(), 'eligian-smoke-canvas-'));
    fs.writeFileSync(path.join(cwd, 'layout.html'), LAYOUT);
    fs.writeFileSync(path.join(cwd, 'styles.css'), STYLES);
    fs.writeFileSync(path.join(cwd, 'canvas.eligian'), CANVAS_PROGRAM);
  });

  afterAll(() => {
    fs.rmSync(cwd, { recursive: true, force: true });
  });

  it('attaches; setup gets a 2D context on canvas.eligius-canvas', async () => {
    const { config, map } = await compileFile(path.join(cwd, 'canvas.eligian'));
    const { Test2D, setup } = rendererClass();

    const result = await smokeConfig(config, map, {
      sourceDir: cwd,
      registrations: { renderers: { Test2D } },
    });

    expect(result.problems).toEqual([]);
    expect(setup).toHaveBeenCalledTimes(1);
    const [context] = setup.mock.calls[0];
    expect(context.context).not.toBeNull();
    expect(context.canvas.classList.contains('eligius-canvas')).toBe(true);
  });

  it('fails without the stand-in (control)', async () => {
    const { config, map } = await compileFile(path.join(cwd, 'canvas.eligian'));
    const { Test2D } = rendererClass();
    const window = await smokeWindow();
    const spy = vi.spyOn(window.HTMLCanvasElement.prototype, 'getContext').mockReturnValue(null);
    try {
      const result = await smokeConfig(config, map, {
        sourceDir: cwd,
        registrations: { renderers: { Test2D } },
      });
      expect(result.problems).toHaveLength(1);
      expect(result.problems[0].code).toBe('smoke-engine-error');
      expect(result.problems[0].message).toContain("could not create a '2d' context");
    } finally {
      spy.mockRestore();
    }
  });

  describe('registrations order', () => {
    const marker = globalThis as Record<string, unknown>;

    it("control: without registrations the host module's controller attaches", async () => {
      delete marker.__eligianHostXAttached;
      const { config, map, host } = await compileFile(path.join(HOST_DIR, 'main.eligian'));

      const result = await smokeConfig(config, map, { host, sourceDir: HOST_DIR });

      expect(result.problems).toEqual([]);
      expect(marker.__eligianHostXAttached).toBe(true);
      delete marker.__eligianHostXAttached;
    });

    it("the test-only controller wins over the host module's", async () => {
      delete marker.__eligianHostXAttached;
      const { config, map, host } = await compileFile(path.join(HOST_DIR, 'main.eligian'));
      expect(host?.controllers).toEqual(['X']);
      const attached: string[] = [];
      class TestX {
        name = 'X';
        init() {}
        attach() {
          attached.push('test');
        }
        detach() {}
      }

      const result = await smokeConfig(config, map, {
        host,
        sourceDir: HOST_DIR,
        registrations: { controllers: { X: TestX } },
      });

      expect(result.problems).toEqual([]);
      expect(attached).toEqual(['test']);
      expect(marker.__eligianHostXAttached).toBeUndefined();
    });
  });
});

/** SC-009(a) as amended by A-1: added by one action, removed by another while setup is pending. */
const TEARDOWN_PROGRAM = `layout "./layout.html"
styles "./styles.css"
extensions "./host.ts" {
  renderer SlowSetup
}
timeline "main" in "#stage" using raf {
  at 1s..3s [ selectElement("#globe") addController("CanvasController", "SlowSetup", "globe") ] []
  at 2s..3s [ selectElement("#globe") removeControllerFromElement("CanvasController") ] []
}
`;

/** Another `CanvasController:` message: still a problem on every route. */
const CONTROL_MESSAGE = "CanvasController: could not create a '2d' context for the canvas";

/** A 2D renderer whose setup runs `body`; registered under the name canvas.eligian uses. */
function rendererWith(body: (context: IRendererContext) => unknown) {
  return class Test2D {
    contextType = '2d' as const;
    async setup(context: IRendererContext) {
      await body(context);
    }
    render() {}
    dispose() {}
  };
}

describe('teardown', () => {
  let cwd: string;
  const teardownCheck = vi.mocked(isTeardownReport);

  beforeAll(() => {
    cwd = fs.mkdtempSync(path.join(os.tmpdir(), 'eligian-smoke-teardown-'));
    fs.writeFileSync(path.join(cwd, 'layout.html'), LAYOUT);
    fs.writeFileSync(path.join(cwd, 'styles.css'), STYLES);
    fs.writeFileSync(path.join(cwd, 'canvas.eligian'), CANVAS_PROGRAM);
    fs.writeFileSync(path.join(cwd, 'teardown.eligian'), TEARDOWN_PROGRAM);
  });

  afterAll(() => {
    fs.rmSync(cwd, { recursive: true, force: true });
  });

  beforeEach(async () => {
    const real =
      await vi.importActual<typeof import('../smoke/teardown.js')>('../smoke/teardown.js');
    teardownCheck.mockReset();
    teardownCheck.mockImplementation(real.isTeardownReport);
  });

  /** Run canvas.eligian with `Test2D` set to `renderer`. */
  const runCanvas = async (renderer: ReturnType<typeof rendererWith>, stepTimeoutMs?: number) => {
    const { config, map } = await compileFile(path.join(cwd, 'canvas.eligian'));
    return smokeConfig(config, map, {
      sourceDir: cwd,
      registrations: { renderers: { Test2D: renderer } },
      ...(stepTimeoutMs !== undefined ? { stepTimeoutMs } : {}),
    });
  };

  /** Run teardown.eligian; `aborted()` tells whether SlowSetup's setup saw its signal abort. */
  const runTeardown = async () => {
    let aborted = false;
    class SlowSetup {
      contextType = '2d' as const;
      setup(context: IRendererContext) {
        return new Promise<void>(resolve => {
          context.signal.addEventListener(
            'abort',
            () => {
              aborted = true;
              resolve();
            },
            { once: true }
          );
        });
      }
      render() {}
      dispose() {}
    }
    const { config, map } = await compileFile(path.join(cwd, 'teardown.eligian'));
    const result = await smokeConfig(config, map, {
      sourceDir: cwd,
      registrations: { renderers: { SlowSetup } },
    });
    return { result, aborted };
  };

  const withTeardown = (result: SmokeResult) =>
    result.problems.filter(problem => problem.message.includes(TEARDOWN_MESSAGE));

  it('(a) a detach from another action during setup is not a problem', async () => {
    const { result, aborted } = await runTeardown();

    expect(aborted).toBe(true);
    // The engine's report reached the filter while the run lasted, and the filter took it
    const index = teardownCheck.mock.calls.findIndex(([message]) =>
      message.includes('detached before renderer setup finished')
    );
    expect(index).toBeGreaterThanOrEqual(0);
    expect(teardownCheck.mock.results[index]).toEqual({ type: 'return', value: true });
    expect(withTeardown(result)).toEqual([]);
    expect(result.problems.filter(problem => problem.code === 'smoke-step-timeout')).toEqual([]);
  });

  it('(b) control: with the filter off it is reported', async () => {
    teardownCheck.mockReturnValue(false);

    const { result } = await runTeardown();

    const reported = withTeardown(result);
    expect(reported).toHaveLength(1);
    expect(reported[0].code).toBe('smoke-engine-error');
  });

  interface Route {
    readonly code: SmokeCode;
    /** A run whose report on this route carries `message` */
    readonly run: (message: string) => Promise<SmokeResult>;
  }

  const routes: [string, Route][] = [
    [
      'engine error event',
      {
        code: 'smoke-engine-error',
        // The teardown case is (a)'s run; another message is a rejecting setup
        run: async message =>
          message === TEARDOWN_MESSAGE
            ? (await runTeardown()).result
            : runCanvas(
                rendererWith(() => {
                  throw new Error(message);
                })
              ),
      },
    ],
    [
      'console.error',
      {
        code: 'smoke-console-error',
        run: message => runCanvas(rendererWith(() => console.error(message))),
      },
    ],
    [
      'unhandled rejection',
      {
        code: 'smoke-unhandled-rejection',
        // The listener captureRuntime registered (the last one); a real unhandled rejection
        // would also be counted by Vitest
        run: message =>
          runCanvas(
            rendererWith(() => {
              const listeners = process.listeners('unhandledRejection');
              listeners[listeners.length - 1](new Error(message), Promise.resolve());
            })
          ),
      },
    ],
    [
      'step rejection',
      {
        code: 'smoke-run-failed',
        run: async message => {
          const { EligiusEngine } = await loadEligius();
          const spy = vi
            .spyOn(EligiusEngine.prototype, 'seek')
            .mockRejectedValueOnce(new Error(message));
          try {
            return await runCanvas(rendererWith(() => {}));
          } finally {
            spy.mockRestore();
          }
        },
      },
    ],
  ];

  it.each(routes)('(c) route %s', async (name, route) => {
    const teardown = await route.run(TEARDOWN_MESSAGE);
    expect(teardown.problems).toEqual([]);

    if (name === 'step rejection') {
      // The rejected step counts as settled: the run went on to every boundary
      const plain = await runCanvas(rendererWith(() => {}));
      expect(plain.timelines).toHaveLength(1);
      expect(teardown.timelines).toEqual(plain.timelines);
    }

    const control = await route.run(CONTROL_MESSAGE);
    const reported = control.problems.filter(problem => problem.code === route.code);
    expect(reported).toHaveLength(1);
    expect(reported[0].message).toContain(CONTROL_MESSAGE);
  });

  it('(d) a setup that never settles is smoke-step-timeout', async () => {
    const result = await runCanvas(
      rendererWith(() => new Promise(() => {})),
      200
    );

    expect(result.problems.filter(problem => problem.code === 'smoke-step-timeout')).toHaveLength(
      1
    );
  });
});
