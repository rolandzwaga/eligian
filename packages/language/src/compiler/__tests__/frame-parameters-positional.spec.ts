/**
 * Spec 060 phase 1, FR-001 / SC-001: the positional orders of hand-off H2.
 *
 * `setParameter`, `animateParameter` and the `addController` calls of `LottieController`,
 * `CanvasController` and `PinnedLabelController` compile to `operationData` with the keys
 * of the generated metadata, in that order, and only the arguments that were given.
 */

import { fileURLToPath } from 'node:url';
import { Effect } from 'effect';
import type { IEngineConfiguration, IOperationConfiguration, TOperationData } from 'eligius';

type Operation = IOperationConfiguration<TOperationData>;

import { describe, expect, it } from 'vitest';
import { compile } from '../pipeline.js';

const FIXTURE_DIR = fileURLToPath(new URL('./__fixtures__/frame-parameters/', import.meta.url));
// A file path, as `compile`'s other callers pass it (`pipeline/check.ts`): the asset loader
// resolves the imports against `dirname(sourceUri)` (`asset-loading/compiler-integration.ts`).
const SOURCE_URI = `${FIXTURE_DIR}main.eligian`;

function program(call: string, withLocales = false): string {
  const header = withLocales
    ? 'languages {\n  * "en-US" "English"\n}\nlocales "./locales.json"\n'
    : '';
  // The renderer `Globe` that (f) attaches is declared (spec 060 phase 3, FR-026)
  return `${header}layout "./layout.html"
styles "./styles.css"
extensions "./host.ts" {
  renderer Globe
}

timeline "t" in "#stage" using raf {
  at 0s..1s [
    selectElement("#globe")
    ${call}
  ] []
}
`;
}

async function startOperations(call: string, withLocales = false): Promise<readonly Operation[]> {
  const config: IEngineConfiguration = await Effect.runPromise(
    compile(program(call, withLocales), { sourceUri: SOURCE_URI })
  );
  const action = config.timelines[0].timelineActions.find(candidate =>
    candidate.startOperations.some(op => op.systemName === 'selectElement')
  );
  if (!action) throw new Error('no timeline action with the call');
  return action.startOperations;
}

function find(ops: readonly Operation[], systemName: string): Operation {
  const op = ops.find(candidate => candidate.systemName === systemName);
  if (!op) throw new Error(`no operation '${systemName}'`);
  return op;
}

function expectData(op: Operation, expected: Record<string, unknown>): void {
  expect(op.operationData).toEqual(expected);
  expect(Object.keys(op.operationData ?? {})).toEqual(Object.keys(expected));
}

describe('H2 positional orders', () => {
  it('(a) setParameter(target, parameter, value)', async () => {
    const ops = await startOperations('setParameter("globe", "cameraDistance", 4)');
    expectData(find(ops, 'setParameter'), {
      target: 'globe',
      parameter: 'cameraDistance',
      value: 4,
    });
  });

  it('(b) animateParameter without easing has no easing key', async () => {
    const ops = await startOperations('animateParameter("globe", "cameraDistance", 10, 4)');
    const op = find(ops, 'animateParameter');
    expectData(op, { target: 'globe', parameter: 'cameraDistance', from: 10, to: 4 });
    expect(op.operationData).not.toHaveProperty('easing');
  });

  it('(c) animateParameter with easing', async () => {
    const ops = await startOperations(
      'animateParameter("globe", "cameraDistance", 10, 4, "easeInOutCubic")'
    );
    expectData(find(ops, 'animateParameter'), {
      target: 'globe',
      parameter: 'cameraDistance',
      from: 10,
      to: 4,
      easing: 'easeInOutCubic',
    });
  });

  it('(d) animateParameter with number arrays', async () => {
    const ops = await startOperations('animateParameter("globe", "center", [0, 0], [1, 2])');
    expectData(find(ops, 'animateParameter'), {
      target: 'globe',
      parameter: 'center',
      from: [0, 0],
      to: [1, 2],
    });
  });

  it('(e) addController("LottieController", url, target)', async () => {
    const ops = await startOperations('addController("LottieController", "./a.json", "intro")');
    const index = ops.findIndex(op => op.systemName === 'getControllerInstance');
    expect(index).toBeGreaterThanOrEqual(0);
    expectData(ops[index], { systemName: 'LottieController' });
    expect(ops[index + 1].systemName).toBe('addControllerToElement');
    expectData(ops[index + 1], { url: './a.json', target: 'intro' });
  });

  it('(f) addController("CanvasController", renderer, target, options, ratio, hidden)', async () => {
    const ops = await startOperations(
      'addController("CanvasController", "Globe", "globe", { mode: "day" }, 2, true)'
    );
    expectData(find(ops, 'addControllerToElement'), {
      renderer: 'Globe',
      target: 'globe',
      rendererOptions: { mode: 'day' },
      maxPixelRatio: 2,
      renderWhenHidden: true,
    });
  });

  it('(g) addController("PinnedLabelController", target, point, translationKey)', async () => {
    const ops = await startOperations(
      'addController("PinnedLabelController", "globe", [0, 0, 1], "iss.title")',
      true
    );
    expectData(find(ops, 'addControllerToElement'), {
      target: 'globe',
      anchor: [0, 0, 1],
      translationKey: 'iss.title',
    });
  });

  it('(h) addController("PinnedLabelController", target, named anchor)', async () => {
    const ops = await startOperations('addController("PinnedLabelController", "globe", "ISS")');
    expectData(find(ops, 'addControllerToElement'), { target: 'globe', anchor: 'ISS' });
  });
});
