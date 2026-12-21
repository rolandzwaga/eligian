/**
 * Spec 060 phase 1 (FR-027, SC-012, SC-003 CLI part; plan C-1, C-3): the exit fixture
 * `__fixtures__/frame-parameters/`. Two `LottieController`s (one with `target: "intro"`, one
 * without: the H7 key-erasure case), `setParameter` and `animateParameter` on `intro`, the
 * animation in the operation data (C-1: smoke serves no `loadJson` fetch).
 *
 * In-process: `compileFile` (the H2 operation data) and `smokeFile` (with and without
 * determinism). `describe('the built CLI')` spawns `bin/cli.js` (it imports `dist/cli.mjs`;
 * `requireFreshBundle()` first, so a stale bundle fails instead of testing old code).
 */
import { spawn } from 'node:child_process';
import * as fs from 'node:fs';
import * as os from 'node:os';
import * as path from 'node:path';
import { fileURLToPath } from 'node:url';
import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import { compileFile } from '../compile-file.js';
import { smokeFile } from '../smoke/smoke-command.js';
import { requireFreshBundle } from './fresh-bundle.js';

const HERE = path.dirname(fileURLToPath(import.meta.url));
const REPO_ROOT = path.resolve(HERE, '..', '..', '..', '..');
const BIN = path.resolve(HERE, '..', '..', 'bin', 'cli.js');
const FIXTURE_DIR = path.join(HERE, '__fixtures__', 'frame-parameters');
const MAIN = path.join(FIXTURE_DIR, 'main.eligian');
const BAD_EASING = path.join(FIXTURE_DIR, 'bad-easing.eligian');

interface Operation {
  readonly systemName: string;
  readonly operationData?: Record<string, unknown>;
}

/** Every operation (an object with a string `systemName`) anywhere in the compiled config. */
function operations(value: unknown, found: Operation[] = []): Operation[] {
  if (Array.isArray(value)) {
    for (const item of value) operations(item, found);
  } else if (value !== null && typeof value === 'object') {
    const record = value as Record<string, unknown>;
    if (typeof record.systemName === 'string' && 'operationData' in record) {
      found.push(record as unknown as Operation);
    }
    for (const child of Object.values(record)) operations(child, found);
  }
  return found;
}

const named = (all: readonly Operation[], systemName: string) =>
  all.filter(operation => operation.systemName === systemName);

describe('the frame-parameters fixture', () => {
  it('compiles to the H2 data', async () => {
    const { config } = await compileFile(MAIN);
    const all = operations(config);

    const animate = named(all, 'animateParameter');
    expect(animate).toHaveLength(1);
    expect(animate[0].operationData).toEqual({
      target: 'intro',
      parameter: 'progress',
      from: 0,
      to: 1,
      easing: 'easeInOutCubic',
    });

    const attach = named(all, 'addControllerToElement').map(operation => operation.operationData);
    expect(attach).toHaveLength(2);
    expect(attach).toContainEqual({ url: './intro.json', target: 'intro' });
    expect(attach).toContainEqual({ url: './intro.json' });
  });

  it('smokes clean, also with determinism (H7)', async () => {
    for (const determinism of [false, true]) {
      const result = await smokeFile(MAIN, {
        format: 'json',
        strict: false,
        cwd: FIXTURE_DIR,
        determinism,
      });
      expect(
        result.problems.filter(problem => problem.message.includes('already registered')),
        `determinism: ${determinism}`
      ).toEqual([]);
      expect(result.problems, `determinism: ${determinism}`).toEqual([]);
    }
  });

  // FR-032 / SC-020: the 1s..3s binding is released at the timeline end and written on the next
  // frame; smoke waits for that frame before `stop` runs `on leave` and unregisters `intro`
  it('smokes clean 10 times in a row (FR-032)', async () => {
    for (let run = 1; run <= 10; run++) {
      const result = await smokeFile(MAIN, { format: 'json', strict: false, cwd: FIXTURE_DIR });
      expect(result.problems, `run ${run}`).toEqual([]);
    }
  });
});

describe('the built CLI', () => {
  beforeAll(() => requireFreshBundle());

  const tmp = fs.mkdtempSync(path.join(os.tmpdir(), 'eligian-frame-parameters-'));
  afterAll(() => {
    fs.rmSync(tmp, { recursive: true, force: true });
  });

  /** Run `eligian <args>` on the built CLI from the repo root: stdout, stderr and the exit code. */
  const cli = (args: readonly string[]) =>
    new Promise<{ stdout: string; stderr: string; exitCode: number | null }>((resolve, reject) => {
      const child = spawn(process.execPath, [BIN, ...args], { cwd: REPO_ROOT });
      let stdout = '';
      let stderr = '';
      child.stdout.setEncoding('utf-8').on('data', (chunk: string) => {
        stdout += chunk;
      });
      child.stderr.setEncoding('utf-8').on('data', (chunk: string) => {
        stderr += chunk;
      });
      child.on('error', reject);
      child.on('close', exitCode => resolve({ stdout, stderr, exitCode }));
    });

  it('check --max-warnings 0 exits 0', async () => {
    const { stdout, stderr, exitCode } = await cli(['check', MAIN, '--max-warnings', '0']);
    expect(exitCode, `${stdout}\n${stderr}`).toBe(0);
  });

  it('compile writes the config', async () => {
    const out = path.join(tmp, 'out.json');
    const { stdout, stderr, exitCode } = await cli(['compile', MAIN, '--output', out]);
    expect(exitCode, `${stdout}\n${stderr}`).toBe(0);
    const config = JSON.parse(fs.readFileSync(out, 'utf-8')) as unknown;
    expect(named(operations(config), 'animateParameter')).toHaveLength(1);
  });

  it('smoke --determinism: every timeline ok', async () => {
    const { stdout, stderr, exitCode } = await cli(['smoke', MAIN, '--determinism']);
    expect(exitCode, `${stdout}\n${stderr}`).toBe(0);
    expect(stdout).toMatch(/timeline '.*': \d+ positions ok/);
    const lines = stdout.split(/\r?\n/);
    const timelineLines = lines.filter(line => /timeline '.*':/.test(line));
    expect(timelineLines.length).toBeGreaterThan(0);
    for (const line of timelineLines) expect(line).toMatch(/ ok$/);
    // A problem line: `  error  …` / `  warning  …` (the summary counts are not problem lines)
    expect(lines.filter(line => /^\s+(error|warning)\s/.test(line))).toEqual([]);
    expect(stdout).toMatch(/0 errors, 0 warnings/);
  });

  it('bad-easing: one parameter_type, no eligius-E120', async () => {
    const { stdout } = await cli(['check', BAD_EASING, '--format', 'json']);
    const report = JSON.parse(stdout) as {
      readonly files: readonly { readonly diagnostics: readonly { readonly code?: string }[] }[];
    };
    const codes = report.files.flatMap(file => file.diagnostics.map(d => d.code));
    expect(codes).toEqual(['parameter_type']);
  });
});
