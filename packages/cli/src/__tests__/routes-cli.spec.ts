/**
 * Spec 061 phase 3 (SC-013, SC-017 help half): the CLI gates of the examples on a program with
 * routes, `__fixtures__/routes/`: routes on two timelines, a `navigate to route` button and a
 * `NavigationController` menu with a literal and a translated label.
 *
 * Spawns `bin/cli.js` (it imports `dist/cli.mjs`; `requireFreshBundle()` first, so a stale bundle
 * fails instead of testing old code).
 */
import { spawnSync } from 'node:child_process';
import * as path from 'node:path';
import { fileURLToPath } from 'node:url';
import { beforeAll, describe, expect, it } from 'vitest';
import { requireFreshBundle } from './fresh-bundle.js';

const HERE = path.dirname(fileURLToPath(import.meta.url));
const BIN = path.resolve(HERE, '..', '..', 'bin', 'cli.js');
const FIXTURE_DIR = path.join(HERE, '__fixtures__', 'routes');
const MAIN = path.join(FIXTURE_DIR, 'main.eligian');
const SCENARIO = path.join(FIXTURE_DIR, 'routes.scenario.json');

interface SmokeReportFile {
  readonly timelines: readonly { readonly name: string }[];
  readonly problems: readonly unknown[];
}

/** Runs the built CLI, which must exit 0 (its stderr is the failure message): its stdout. */
const cli = (...args: string[]): string => {
  const result = spawnSync(process.execPath, [BIN, ...args], {
    cwd: FIXTURE_DIR,
    encoding: 'utf8',
  });
  expect(result.status, `${result.stderr}\n${result.stdout}`).toBe(0);
  return result.stdout;
};

describe('the CLI on a program with routes (spec 061 phase 3)', () => {
  beforeAll(() => requireFreshBundle());

  it('check: no error, no warning', () => {
    const report = JSON.parse(cli('check', MAIN, '--format', 'json')) as {
      readonly files: readonly { readonly diagnostics: readonly unknown[] }[];
    };
    expect(report.files.length).toBeGreaterThan(0);
    expect(report.files.flatMap(file => file.diagnostics)).toEqual([]);
  });

  it('fmt --check', () => {
    cli('fmt', '--check', MAIN);
  });

  it('smoke with the scenario', () => {
    const files = JSON.parse(
      cli('smoke', MAIN, '--scenario', SCENARIO, '--format', 'json')
    ) as SmokeReportFile[];
    expect(files).toHaveLength(1);
    expect(files[0].problems).toEqual([]);
    expect(files[0].timelines.map(timeline => timeline.name)).toEqual(['Main', 'Credits']);
  });

  it('smoke --determinism', () => {
    const files = JSON.parse(
      cli('smoke', MAIN, '--determinism', '--format', 'json')
    ) as SmokeReportFile[];
    expect(files).toHaveLength(1);
    expect(files[0].problems).toEqual([]);
    expect(files[0].timelines).toHaveLength(2);
  });

  it('names the route path in the help', () => {
    const help = cli('smoke', '--help');
    // The description of `--determinism`: up to the next option (a line that starts with a flag)
    const text = /^ {2}--determinism([\s\S]*?)(?=^ {2}-)/m.exec(help)?.[1];
    expect(text).toMatch(/route/i);
  });
});
