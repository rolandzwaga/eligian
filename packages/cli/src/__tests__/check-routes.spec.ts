/**
 * `eligian check` on programs with routes (spec 061): the routes fixture is clean, and a
 * program whose first route is not at the start of its first timeline gets one warning.
 */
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
