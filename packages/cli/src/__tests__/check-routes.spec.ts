/**
 * `eligian check` on programs with routes (spec 061): the routes fixture is clean, and a
 * program whose first route is not at the start of its first timeline gets one warning.
 * Phase 2: the real CLI on programs that navigate to a route, each finding once, at its source
 * and under Eligian's own code (never the lint's `eligius-E330` / `eligius-W331`).
 */
import { spawnSync } from 'node:child_process';
import * as fs from 'node:fs';
import * as os from 'node:os';
import * as path from 'node:path';
import { fileURLToPath } from 'node:url';
import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import { type CheckOptions, runCheck } from '../check/check-command.js';

const HERE = path.dirname(fileURLToPath(import.meta.url));
const FIXTURE_DIR = path.resolve(
  HERE,
  '../../../language/src/compiler/__tests__/__fixtures__/routes'
);

type Diagnostic = Record<string, unknown>;

const check = async (patterns: string[], cwd: string) => {
  const options: CheckOptions = {
    format: 'json',
    warningsAsErrors: false,
    cwd,
    version: 'test',
    lint: true,
  };
  const outcome = await runCheck(patterns, options);
  const report = JSON.parse(outcome.output) as {
    files: Array<{ file: string; diagnostics: Diagnostic[] }>;
  };
  return { outcome, diagnostics: report.files.flatMap(f => f.diagnostics) };
};

describe('eligian check: routes (spec 061)', () => {
  let tmp: string;

  beforeAll(() => {
    tmp = fs.mkdtempSync(path.join(os.tmpdir(), 'eligian-check-routes-'));
    fs.writeFileSync(path.join(tmp, 'home.css'), '#stage {} .on {}\n');
    // The end operations select their own element: Eligian's dataflow check does not carry the
    // start operations' selectedElement into them (a missing-dependency error otherwise)
    fs.writeFileSync(
      path.join(tmp, 'home.eligian'),
      'styles "./home.css"\n\ntimeline "t" in "#stage" using raf {\n  route "a" at 5s\n  at 0s..10s [ selectElement("#stage") addClass("on") ] [ selectElement("#stage") removeClass("on") ]\n}\n'
    );
  });

  afterAll(() => {
    fs.rmSync(tmp, { recursive: true, force: true });
  });

  it('eligian check on the routes fixture: exit 0, no error, no eligius- code, no home warning', async () => {
    const { outcome, diagnostics } = await check(['two-timelines.eligian'], FIXTURE_DIR);
    expect(outcome.exitCode).toBe(0);
    expect(diagnostics.filter(d => d.severity === 'error')).toEqual([]);
    expect(diagnostics.filter(d => String(d.code).startsWith('eligius-'))).toEqual([]);
    expect(diagnostics.filter(d => d.code === 'route-home-not-at-start')).toEqual([]);
  });

  it('a first route at 5s prints one route-home-not-at-start warning and exits 0', async () => {
    const { outcome, diagnostics } = await check(['home.eligian'], tmp);
    const home = diagnostics.filter(d => d.code === 'route-home-not-at-start');
    expect(home).toEqual([expect.objectContaining({ severity: 'warning' })]);
    expect(outcome.exitCode).toBe(0);
  });
});

describe('eligian check: navigating to routes (phase 2)', () => {
  const CLI = path.resolve(HERE, '..', '..', 'bin', 'cli.js');
  const CHECKS_DIR = path.join(HERE, '__fixtures__', 'route-checks');

  /** Runs the real CLI (the lint is on by default) in the program's own directory. */
  const checkFile = (...segments: string[]) => {
    const file = path.join(CHECKS_DIR, ...segments);
    const result = spawnSync(process.execPath, [CLI, 'check', file, '--format', 'json'], {
      cwd: path.dirname(file),
      encoding: 'utf8',
    });
    const report = JSON.parse(result.stdout) as {
      files: Array<{ file: string; diagnostics: Diagnostic[] }>;
    };
    const diagnostics = report.files.flatMap(f => f.diagnostics);
    return {
      status: result.status,
      files: report.files,
      diagnostics,
      codes: diagnostics.map(d => String(d.code)),
    };
  };

  /** 1-based line of the only line of a fixture that contains `text`. */
  const lineOf = (text: string, ...segments: string[]): number => {
    const lines = fs.readFileSync(path.join(CHECKS_DIR, ...segments), 'utf8').split(/\r?\n/);
    const matches = lines.flatMap((line, index) => (line.includes(text) ? [index + 1] : []));
    expect(matches).toHaveLength(1);
    return matches[0];
  };

  it('a navigation in a timeline event warns route-navigation-reruns and exits 0', () => {
    const { status, diagnostics, codes } = checkFile('reruns.eligian');

    expect(diagnostics.filter(d => d.code === 'route-navigation-reruns')).toEqual([
      expect.objectContaining({
        severity: 'warning',
        line: lineOf('navigateToRoute("intro")', 'reruns.eligian'),
      }),
    ]);
    expect(codes.filter(code => code.startsWith('eligius-W331'))).toEqual([]);
    expect(status).toBe(0);
  });

  it('a typo is one route-unknown, no eligius-E330', () => {
    const { status, diagnostics, codes } = checkFile('typo.eligian');

    expect(diagnostics).toEqual([
      expect.objectContaining({
        code: 'route-unknown',
        severity: 'error',
        line: lineOf('navigate to route "chapter2"', 'typo.eligian'),
      }),
    ]);
    expect(codes.filter(code => code.startsWith('eligius-E330'))).toEqual([]);
    expect(status).toBe(1);
  });

  it('a library typo is reported at the library and exits 1', () => {
    const { status, files, codes } = checkFile('library', 'main.eligian');

    // Precondition: the lint runs only over a program without errors
    const main = files.find(f => f.file.endsWith('main.eligian'));
    expect(main).toBeDefined();
    expect(main!.diagnostics.filter(d => d.severity === 'error')).toEqual([]);

    const library = files.find(f => f.file.endsWith('lib.eligian'));
    expect(library).toBeDefined();
    expect(library!.diagnostics.filter(d => d.code === 'route-unknown')).toEqual([
      expect.objectContaining({
        severity: 'error',
        line: lineOf('navigateToRoute("nope")', 'library', 'lib.eligian'),
      }),
    ]);
    expect(codes.filter(code => code === 'route-unknown')).toHaveLength(1);
    expect(codes.filter(code => code.startsWith('eligius-E330'))).toEqual([]);
    expect(status).toBe(1);
  });
});
