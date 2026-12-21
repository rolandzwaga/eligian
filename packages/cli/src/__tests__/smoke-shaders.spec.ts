/**
 * Spec 060 phase 4 (FR-013, FR-026, SC-013): `eligian smoke` registers the program's shader
 * templates with the engine, so a renderer option `@frag` (a `template:shader/<path>` placeholder)
 * reaches the renderer as the shader's text. The renderer comes from the program's host module.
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

const FIXTURE = path.join(__dirname, '__fixtures__', 'shaders-smoke');
const packageRoot = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..', '..');
const repoRoot = path.resolve(packageRoot, '..', '..');
const CLI = path.join(repoRoot, 'packages', 'cli', 'bin', 'cli.js');

/** A diagnostic line of `eligian check` / `eligian smoke` located in the program. */
const DIAGNOSTIC_LINE =
  /main\.eligian:\d+.*\b(error|warning)\b|\b(error|warning)\b.*main\.eligian:/;

describe('a shader reaches the renderer through smoke (spec 060 phase 4)', () => {
  let dir: string;
  let main: string;
  let config: IEngineConfiguration;
  let map: EligianMap;
  let host: HostModule | undefined;
  let templates: Readonly<Record<string, string>> | undefined;

  beforeAll(async () => {
    dir = fs.mkdtempSync(path.join(os.tmpdir(), 'eligian-smoke-shaders-'));
    fs.cpSync(FIXTURE, dir, { recursive: true });
    main = path.join(dir, 'main.eligian');
    ({ config, map, host, templates } = await compileFile(main));
  });

  afterAll(() => {
    fs.rmSync(dir, { recursive: true, force: true });
  });

  it('setup, setParameter and a pinned label', async () => {
    const steps: ScenarioStepResult[] = [];

    const result = await smokeConfig(config, map, {
      host,
      templates,
      sourceDir: dir,
      scenario: { steps: [{ wait: 200 }, { snapshot: 'placed' }] },
      listener: { step: step => steps.push(step) },
    });

    expect(result.problems).toEqual([]);
    const snapshot = steps.find(step => step.label === 'placed')!.snapshot;
    expect((snapshot['shader-line'] as ElementSnapshot).text).toBe(
      '// dots.frag: the fixture shader'
    );
    // The fixture counts on globalThis, not in the DOM (a DOM counter depends on the play path: determinism)
    const counter = globalThis as unknown as { __eligianSpinCalls?: number };
    expect(counter.__eligianSpinCalls ?? 0).toBeGreaterThanOrEqual(1);
    expect((snapshot.pin as ElementSnapshot).style).toContain('translate(');
  }, 30000);

  it('also with determinism', async () => {
    const result = await smokeConfig(config, map, {
      host,
      templates,
      sourceDir: dir,
      determinism: true,
    });

    expect(result.problems).toEqual([]);
  }, 30000);

  it('without templates: unable to resolve the placeholder', async () => {
    // The engine resolves `template:` placeholders in place, so the config of the runs above
    // already carries the shader text: this case compiles its own
    const fresh = await compileFile(main);
    const result = await smokeConfig(fresh.config, fresh.map, { host: fresh.host, sourceDir: dir });

    expect(result.problems).toHaveLength(1);
    expect(result.problems[0].message).toContain(
      "Unable to resolve placeholder 'template:shader/dots.frag'"
    );
  }, 30000);

  it('the real entry: smoke --determinism exits 0', () => {
    const smoke = spawnSync(process.execPath, [CLI, 'smoke', main, '--determinism'], {
      encoding: 'utf8',
    });
    expect(smoke.stdout).not.toMatch(DIAGNOSTIC_LINE);
    expect(smoke.status).toBe(0);
  }, 60000);
});
