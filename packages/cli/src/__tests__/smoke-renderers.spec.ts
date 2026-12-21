/**
 * Spec 060 phase 3 (FR-015, SC-013 as amended by A-1 / A-6): `eligian smoke` runs a canvas and a
 * pinned label through the program's host module, the renderer declared in an extensions block.
 * No test-only `registrations`: the renderer reaches the engine the way a user's does.
 */
import { spawnSync } from 'node:child_process';
import * as fs from 'node:fs';
import * as os from 'node:os';
import * as path from 'node:path';
import { fileURLToPath } from 'node:url';
import type { EligianMap, HostModule } from '@eligian/language';
import type { IEngineConfiguration } from 'eligius';
import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import { compileFile } from '../compile-file.js';
import type { ElementSnapshot, ScenarioStepResult } from '../smoke/scenario.js';
import { smokeConfig } from '../smoke/smoke-runner.js';

const FIXTURE = path.join(__dirname, '__fixtures__', 'renderers-smoke');
const packageRoot = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..', '..');
const repoRoot = path.resolve(packageRoot, '..', '..');
const CLI = path.join(repoRoot, 'packages', 'cli', 'bin', 'cli.js');

/** A diagnostic line of `eligian check` / `eligian smoke` located in the program. */
const DIAGNOSTIC_LINE =
  /main\.eligian:\d+.*\b(error|warning)\b|\b(error|warning)\b.*main\.eligian:/;

describe('smoke runs a declared renderer (spec 060 phase 3)', () => {
  let dir: string;
  let main: string;
  let config: IEngineConfiguration;
  let map: EligianMap;
  let host: HostModule | undefined;

  beforeAll(async () => {
    dir = fs.mkdtempSync(path.join(os.tmpdir(), 'eligian-smoke-renderers-'));
    fs.cpSync(FIXTURE, dir, { recursive: true });
    main = path.join(dir, 'main.eligian');
    ({ config, map, host } = await compileFile(main));
  });

  afterAll(() => {
    fs.rmSync(dir, { recursive: true, force: true });
  });

  it('canvas and pinned label through the host module', async () => {
    const steps: ScenarioStepResult[] = [];

    const result = await smokeConfig(config, map, {
      host,
      sourceDir: dir,
      scenario: { steps: [{ wait: 200 }, { snapshot: 'placed' }] },
      listener: { step: step => steps.push(step) },
    });

    expect(result.problems).toEqual([]);
    const snapshot = steps.find(step => step.label === 'placed')!.snapshot;
    const pin = snapshot.pin as ElementSnapshot;
    expect(pin.style).toContain('translate(');
    expect(pin.visible).toBe(true);
    expect((snapshot['setup-count'] as ElementSnapshot).text).toBe('1');
  }, 30000);

  it('also with determinism', async () => {
    const result = await smokeConfig(config, map, { host, sourceDir: dir, determinism: true });

    expect(result.problems).toEqual([]);
  }, 30000);

  it('the real entry: check and smoke exit 0', () => {
    const check = spawnSync(process.execPath, [CLI, 'check', main], { encoding: 'utf8' });
    expect(check.stdout).not.toMatch(DIAGNOSTIC_LINE);
    expect(check.status).toBe(0);

    const smoke = spawnSync(process.execPath, [CLI, 'smoke', main], { encoding: 'utf8' });
    expect(smoke.stdout).not.toMatch(DIAGNOSTIC_LINE);
    expect(smoke.status).toBe(0);
  }, 60000);
});
