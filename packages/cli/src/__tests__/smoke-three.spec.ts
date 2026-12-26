/**
 * `eligian smoke` plays a renderer in the real three.js: the stand-in WebGL context answers what
 * three.js asks before it draws, so a correct scene has no problem to report, and is drawn.
 */
import * as path from 'node:path';
import { expect, it } from 'vitest';
import { compileFile } from '../compile-file.js';
import type { ElementSnapshot, ScenarioStepResult } from '../smoke/scenario.js';
import { smokeConfig } from '../smoke/smoke-runner.js';

// Not a copy in a temporary directory: the host module finds `three` from here
const FIXTURE = path.join(__dirname, '__fixtures__', 'three-smoke');

it('a three.js scene with a shadow, textures and a render target', async () => {
  const { config, map, host } = await compileFile(path.join(FIXTURE, 'main.eligian'));
  const steps: ScenarioStepResult[] = [];

  const result = await smokeConfig(config, map, {
    host,
    sourceDir: FIXTURE,
    scenario: { steps: [{ wait: 300 }, { snapshot: 'drawn' }] },
    listener: { step: step => steps.push(step) },
  });

  expect(result.problems).toEqual([]);
  const { snapshot } = steps.find(step => step.label === 'drawn')!;
  // The crate, the floor and the picture; the shadow of the crate is a call of its own
  expect(Number((snapshot['draw-calls'] as ElementSnapshot).text)).toBeGreaterThanOrEqual(3);
}, 60000);
