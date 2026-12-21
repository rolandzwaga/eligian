/**
 * Spec 060 phase 2 (FR-020; plan §16, C-6, C-7, C-10): an init block's failures under
 * `eligian smoke` are reported at their source. The helpers of `smoke/init-failure.ts`.
 * FR-013 / SC-013: the Eligius init / destroy behaviour the compiled block relies on, pinned on
 * the real engine.
 */
import * as fs from 'node:fs';
import * as os from 'node:os';
import * as path from 'node:path';
import type { EligianMap } from '@eligian/language';
import type { IEligiusEngine, IEngineConfiguration } from 'eligius';
import { afterAll, beforeAll, beforeEach, describe, expect, it, vi } from 'vitest';
import { compileFile } from '../compile-file.js';
import { loadEligius, smokeWindow } from '../smoke/dom-environment.js';
import {
  InitPhaseFailure,
  initFailureProblems,
  initPhase,
  innerErrors,
} from '../smoke/init-failure.js';
import { parseScenario, type Scenario } from '../smoke/scenario.js';
import { type SmokeOptions, type SmokeResult, smokeConfig } from '../smoke/smoke-runner.js';
import { TEARDOWN_MESSAGE } from '../smoke/teardown.js';

const FIXTURES = path.join(__dirname, '__fixtures__', 'init-block');

/** An error as Eligius' withOperationContext leaves it: the operation context on the instance. */
function located(message: string, systemName: string, index: number): Error {
  return Object.assign(new Error(message), {
    operationSystemName: systemName,
    operationIndex: index,
    operationPath: [{ systemName, index }],
  });
}

describe('initFailureProblems', () => {
  it('innerErrors reads an aggregate structurally', () => {
    const a = new Error('a');
    const b = new Error('b');
    const Aggregate = (
      globalThis as unknown as {
        AggregateError: new (errors: unknown[], message?: string) => Error;
      }
    ).AggregateError;
    expect(innerErrors(new Aggregate([a, b]))).toEqual([a, b]);
    expect(innerErrors(Object.assign(new Error('x'), { errors: [a] }))).toEqual([a]);
    const plain = new Error('plain');
    expect(innerErrors(plain)).toEqual([plain]);
    const notAnError = { errors: [a] };
    expect(innerErrors(notAnError)).toEqual([notAnError]);
  });

  it('a teardown inner error is dropped', async () => {
    const { map } = await compileFile(path.join(FIXTURES, 'boom-end.eligian'));
    const aggregate = Object.assign(new Error('2 errors'), {
      errors: [located('boom', 'boom', 0), new Error(TEARDOWN_MESSAGE)],
    });

    const problems = initFailureProblems(new InitPhaseFailure('end', aggregate), map);

    expect(problems).toHaveLength(1);
    expect(problems[0].code).toBe('smoke-engine-error');
    expect(problems[0].severity).toBe('error');
    // boom-end.eligian: `init [ ] [ boom() ]` is on line 9
    expect(problems[0].location?.line).toBe(9);
    expect(problems[0].location?.file).toContain('boom-end.eligian');
  });

  it('an unlocated inner error is one smoke-run-failed', async () => {
    const { map } = await compileFile(path.join(FIXTURES, 'boom-end.eligian'));

    const problems = initFailureProblems(new InitPhaseFailure('start', new Error('nowhere')), map);

    expect(problems).toHaveLength(1);
    expect(problems[0].code).toBe('smoke-run-failed');
    expect(problems[0].message).toContain('nowhere');
  });

  it('InitPhaseFailure keeps the phase, the failure and its message', () => {
    const cause = new Error('inner');
    const failure = new InitPhaseFailure('start', cause);
    expect(failure).toBeInstanceOf(Error);
    expect(failure._tag).toBe('InitPhaseFailure');
    expect(failure.phase).toBe('start');
    expect(failure.failure).toBe(cause);
    expect(failure.message).toBe('inner');
    expect(new InitPhaseFailure('end', 'text').message).toBe('text');
  });

  it('initPhase wraps a rejection with its phase and passes a result through', async () => {
    const cause = new Error('rejected');
    const error = await initPhase('end', () => Promise.reject(cause))().catch(e => e);
    expect(error).toBeInstanceOf(InitPhaseFailure);
    expect(error.phase).toBe('end');
    expect(error.failure).toBe(cause);
    await expect(initPhase('start', () => Promise.resolve(42))()).resolves.toBe(42);
  });
});

/** The test's host operations and controller, given through `SmokeOptions.registrations`. */
type Bag = Record<string, unknown>;
const boom = (_operationData: Bag): Bag => {
  throw new Error('boom');
};
const boom2 = (_operationData: Bag): Bag => {
  throw new Error('boom2');
};
class Thrower {
  name = 'Thrower';
  init() {}
  attach() {}
  detach() {
    throw new Error('detach failed');
  }
}

/** SC-014's scenario, verbatim. */
const SC014: Scenario = (() => {
  const parsed = parseScenario({
    steps: [
      { seek: 0 },
      { snapshot: 'start' },
      { wait: 1200 },
      { snapshot: 'before-wrap' },
      { wait: 1000 },
      { snapshot: 'after-wrap' },
    ],
    assertions: [
      { after: 'start', selector: '#stage', hasClass: 'ready' },
      { after: 'after-wrap', selector: '#stage', hasClass: 'ready' },
      { after: 'before-wrap', position: { greaterThan: 'after-wrap' } },
    ],
  });
  if (!parsed.ok) throw new Error(parsed.message);
  return parsed.scenario;
})();

/** SC-015's one-step scenario. */
const ONE_STEP: Scenario = { steps: [{ seek: 0 }] };

/** The map with its init actions left out, so no init failure is located (SC-015 unlocated). */
function withoutInit(map: EligianMap): EligianMap {
  return {
    ...map,
    actions: Object.fromEntries(Object.entries(map.actions).filter(([, a]) => a.kind !== 'init')),
  };
}

function count(result: SmokeResult, code: string): number {
  return result.problems.filter(problem => problem.code === code).length;
}

describe('smoke', () => {
  let dir: string;

  beforeAll(() => {
    dir = fs.mkdtempSync(path.join(os.tmpdir(), 'eligian-smoke-init-'));
    fs.cpSync(FIXTURES, dir, { recursive: true });
  });

  afterAll(() => {
    fs.rmSync(dir, { recursive: true, force: true });
  });

  /** Line / column (1-based) of the first `call` after `init [` in `file`. */
  function callAt(file: string, call: string): { line: number; column: number } {
    const source = fs.readFileSync(path.join(dir, file), 'utf8');
    const at = source.indexOf(call, source.indexOf('init ['));
    const before = source.slice(0, at).split('\n');
    return { line: before.length, column: before[before.length - 1].length + 1 };
  }

  async function run(
    file: string,
    options: SmokeOptions = {},
    mapOf: (map: EligianMap) => EligianMap = map => map
  ): Promise<SmokeResult> {
    const { config, map } = await compileFile(path.join(dir, file));
    return smokeConfig(config, mapOf(map), {
      sourceDir: dir,
      registrations: { operations: { boom, boom2 }, controllers: { Thrower } },
      ...options,
    });
  }

  it('visible at 0 and after a loop wrap (SC-014)', async () => {
    const result = await run('stage.eligian', { scenario: SC014 });

    expect(result.problems).toEqual([]);
    // Every assertion passed: a failed one is a scenario-assertion-failed problem
    expect(result.steps?.map(step => step.label).filter(Boolean)).toEqual([
      'start',
      'before-wrap',
      'after-wrap',
    ]);
  }, 30000);

  it('also with determinism', async () => {
    const result = await run('stage.eligian', { determinism: true, scenario: SC014 });

    expect(result.problems).toEqual([]);
  }, 30000);

  it.each([
    { name: 'start list', file: 'boom-start.eligian', options: {} },
    { name: 'end list', file: 'boom-end.eligian', options: {} },
    {
      name: 'end list with every engine asked for',
      file: 'boom-end.eligian',
      options: { determinism: true, scenario: ONE_STEP },
    },
    {
      name: 'start list with a scenario',
      file: 'boom-start.eligian',
      options: { scenario: ONE_STEP },
    },
    {
      name: 'scenario engine alone',
      file: 'boom-start.eligian',
      options: { timelines: [], scenario: ONE_STEP },
    },
  ])(
    '$name: exactly one smoke-engine-error, at boom()',
    async ({ file, options }) => {
      const result = await run(file, options);

      expect(count(result, 'smoke-engine-error')).toBe(1);
      expect(count(result, 'smoke-run-failed')).toBe(0);
      expect(result.problems).toHaveLength(1);
      const [problem] = result.problems;
      expect(problem.message).toContain('boom');
      expect(problem.location).toMatchObject(callAt(file, 'boom()'));
      expect(problem.location?.file).toContain(file);
      // C-6: not reported in the walk's last timeline
      expect(problem.timeline).toBeUndefined();
      expect(problem.time).toBeUndefined();
    },
    30000
  );

  // SC-015 (ruling 2026-12-20): Eligius stops an action's end list at its first failing
  // operation, so boom2() never runs and destroy() reports one error for the init action
  it('boom-two: one smoke-engine-error at boom(), none at boom2()', async () => {
    const result = await run('boom-two.eligian');

    expect(count(result, 'smoke-engine-error')).toBe(1);
    expect(count(result, 'smoke-run-failed')).toBe(0);
    expect(result.problems).toHaveLength(1);
    expect({
      line: result.problems[0]?.location?.line,
      column: result.problems[0]?.location?.column,
    }).toEqual(callAt('boom-two.eligian', 'boom()'));
  }, 30000);

  it('unlocated: one smoke-run-failed, no smoke-engine-error', async () => {
    const result = await run('boom-start.eligian', {}, withoutInit);

    expect(count(result, 'smoke-engine-error')).toBe(0);
    expect(count(result, 'smoke-run-failed')).toBe(1);
    expect(result.problems).toHaveLength(1);
    expect(result.problems[0].message).toContain('boom');
  }, 30000);

  it('selector miss in the init block is located (FR-023)', async () => {
    const result = await run('missing.eligian', { strict: true });

    expect(result.problems).toHaveLength(1);
    expect(result.problems[0].code).toBe('smoke-selector-miss');
    expect(result.problems[0].location).toMatchObject(
      callAt('missing.eligian', 'selectElement("#missing")')
    );
  }, 30000);

  it('mixed AggregateError: located and unlocated inner errors', async () => {
    const result = await run('boom-mixed.eligian', {
      registrations: { operations: { boom }, controllers: { Thrower } },
    });

    expect(count(result, 'smoke-engine-error')).toBe(1);
    expect(count(result, 'smoke-run-failed')).toBe(1);
    const located = result.problems.find(problem => problem.code === 'smoke-engine-error');
    expect(located?.location).toMatchObject(callAt('boom-mixed.eligian', 'boom()'));
    const failed = result.problems.find(problem => problem.code === 'smoke-run-failed');
    expect(failed?.message).toContain('detach failed');
  }, 30000);
});

describe('init block on the real engine', () => {
  /** The tags `record(tag)` saw, in order. */
  const recorded: string[] = [];
  const record = (operationData: Bag): Bag => {
    recorded.push(operationData.tag as string);
    return operationData;
  };
  /** Every Spy the engine constructed, and the one detach spy they share (called with the instance). */
  const spies: Spy[] = [];
  const detach = vi.fn();
  // The importer checks the prototype for the IController methods, so detach is a method
  class Spy {
    name = 'Spy';
    constructor() {
      spies.push(this);
    }
    init() {}
    attach() {}
    detach() {
      detach(this);
    }
  }

  /** An engine over `file`'s config, created as `smokeConfig` creates one (smoke-runner.ts). */
  async function engineFor(file: string): Promise<IEligiusEngine> {
    const { config } = await compileFile(path.join(FIXTURES, file));
    const { EngineFactory, EligiusResourceImporter } = await loadEligius();
    const window = await smokeWindow();
    const importer = new EligiusResourceImporter({
      operations: { record },
      controllers: { Spy },
    } as never);
    const { engine } = new EngineFactory(importer, window, {
      input: { playToggle: false, resize: false },
    }).createEngine({
      ...config,
      containerSelector: '#root',
      cssFiles: [],
    } as IEngineConfiguration);
    return engine;
  }

  async function hasReady(): Promise<boolean | undefined> {
    const window = await smokeWindow();
    return window.document.querySelector('#stage')?.classList.contains('ready');
  }

  beforeEach(async () => {
    const window = await smokeWindow();
    window.document.body.innerHTML = '<div id="root"></div>';
    recorded.length = 0;
    spies.length = 0;
    detach.mockClear();
  });

  it('ready after init and after stop', async () => {
    const engine = await engineFor('stage.eligian');

    await engine.init();
    expect(await hasReady()).toBe(true);

    await engine.stop();
    expect(await hasReady()).toBe(true);

    await engine.destroy();
  }, 30000);

  it('destroy runs the timeline end, then the init end list', async () => {
    const engine = await engineFor('record.eligian');

    await engine.init();
    await engine.start();
    await engine.seek(1);
    await engine.destroy();

    expect(recorded).toEqual(['tl-end', 'init-end']);
  }, 30000);

  it('seek, switch and stop never run the end list', async () => {
    const engine = await engineFor('record.eligian');

    await engine.init();
    await engine.seek(2);
    await engine.switchTimeline('t2');
    await engine.stop();

    expect(recorded).not.toContain('init-end');
    await engine.destroy();
  }, 30000);

  it('destroy detaches a controller the end list leaves attached', async () => {
    const engine = await engineFor('record.eligian');

    await engine.init();
    expect(spies).toHaveLength(1);
    await engine.destroy();

    expect(detach).toHaveBeenCalledTimes(1);
    expect(detach).toHaveBeenCalledWith(spies[0]);
  }, 30000);
});
