/**
 * `eligian check` runs Eligius' configuration lint (eligius/lint) over every
 * program without errors and reports each finding at its .eligian source.
 */
import * as fs from 'node:fs';
import * as os from 'node:os';
import * as path from 'node:path';
import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import { type CheckOptions, runCheck } from '../check/check-command.js';
import { lintCompiled, lintFile } from '../check/lint.js';
import { compileFile } from '../compile-file.js';

const STYLES = 'styles "./s.css"\n';

describe('eligian check: Eligius lint', () => {
  let cwd: string;

  beforeAll(() => {
    cwd = fs.mkdtempSync(path.join(os.tmpdir(), 'eligian-check-lint-'));
    const write = (file: string, content: string) =>
      fs.writeFileSync(path.join(cwd, file), content);
    write('s.css', '#stage {}\n#a {}\n');
    // A property chain with a forbidden segment: Eligian accepts it, the lint does not (spec 060:
    // a literal outside an allowed-values list, the old E120 case, is now Eligian's parameter_type)
    write(
      'enum.eligian',
      `${STYLES}timeline "t" in "#stage" using raf {
  at 0s..1s [
    selectElement("#a")
    log($operationdata.constructor)
  ]
}
`
    );
    // An $operationdata read that nothing provides
    write(
      'read.eligian',
      `${STYLES}timeline "t" in "#stage" using raf {
  at 0s..1s [
    selectElement("#a")
    log($operationdata.nothingHere)
  ]
}
`
    );
    // The failing operation in an imported library action
    write(
      'lib.eligian',
      `library helpers
action jump() [
  selectElement("#a")
  log($operationdata.constructor)
]
`
    );
    write(
      'uses-lib.eligian',
      `${STYLES}import { jump } from "./lib.eligian"
timeline "t" in "#stage" using raf {
  at 0s..1s jump()
}
`
    );
    // Named actions get their selector from the caller: W111 is left out
    write(
      'params.eligian',
      `${STYLES}action highlight(selector) [
  selectElement(selector)
]
timeline "t" in "#stage" using raf {
  at 0s..1s highlight("#a")
}
`
    );
    // A host operation: its name is passed to the lint
    write('host.ts', 'export const operations = { track: (data: object) => data };\n');
    write(
      'host.eligian',
      `${STYLES}extensions "./host.ts" { operation track(name: string) }
timeline "t" in "#stage" using raf {
  at 0s..1s [ track("x") ]
}
`
    );
  });

  afterAll(() => {
    fs.rmSync(cwd, { recursive: true, force: true });
  });

  const options = (overrides: Partial<CheckOptions> = {}): CheckOptions => ({
    format: 'json',
    warningsAsErrors: false,
    cwd,
    version: 'test',
    lint: true,
    ...overrides,
  });

  const diagnostics = async (patterns: string[], overrides: Partial<CheckOptions> = {}) => {
    const outcome = await runCheck(patterns, options(overrides));
    const report = JSON.parse(outcome.output) as {
      files: Array<{ file: string; diagnostics: Array<Record<string, unknown>> }>;
    };
    return { outcome, files: report.files };
  };

  it('reports a lint error at the failing operation', async () => {
    const { outcome, files } = await diagnostics(['enum.eligian']);
    expect(outcome.exitCode).toBe(1);
    expect(files[0].diagnostics).toEqual([
      expect.objectContaining({
        severity: 'error',
        code: 'eligius-E140',
        line: 5,
        column: 5,
        message: expect.stringMatching(
          /^setOperationData: property chain .\$operationdata\.constructor. contains forbidden segment .constructor.\. .* \(Eligius lint at timelines\[0\]\.timelineActions\[0\]\.startOperations\[\d+\]\.operationData\.properties\.logValue\)$/
        ),
      }),
    ]);
  });

  it('reports lint warnings, which count towards --max-warnings', async () => {
    const { outcome, files } = await diagnostics(['read.eligian'], { maxWarnings: 0 });
    expect(outcome.exitCode).toBe(1);
    expect(files[0].diagnostics).toEqual([
      expect.objectContaining({ severity: 'warning', code: 'eligius-W151', line: 5 }),
    ]);
  });

  it('a finding in a library action is reported in the library', async () => {
    const { files } = await diagnostics(['uses-lib.eligian', 'lib.eligian']);
    const byName = Object.fromEntries(files.map(f => [path.basename(f.file), f.diagnostics]));
    expect(byName['uses-lib.eligian']).toEqual([]);
    expect(byName['lib.eligian']).toEqual([
      expect.objectContaining({ code: 'eligius-E140', line: 4, column: 3 }),
    ]);

    // Not checked itself: the library still gets its own entry, not the program's lines
    const alone = await diagnostics(['uses-lib.eligian']);
    expect(alone.files.map(f => [path.basename(f.file), f.diagnostics.length])).toEqual([
      ['uses-lib.eligian', 0],
      ['lib.eligian', 1],
    ]);
    expect(alone.outcome.exitCode).toBe(1);
  });

  it('leaves out W111 for action parameters, accepts host operations', async () => {
    const { outcome, files } = await diagnostics(['params.eligian', 'host.eligian']);
    expect(files.flatMap(f => f.diagnostics)).toEqual([]);
    expect(outcome.exitCode).toBe(0);
  });

  it('compileFile returns the parsed program', async () => {
    const compiled = await compileFile(path.join(cwd, 'enum.eligian'));
    expect(compiled.program.$type).toBe('Program');
  });

  it('lintCompiled equals lintFile', async () => {
    const file = path.join(cwd, 'enum.eligian');
    const viaCompiled = lintCompiled(file, await compileFile(file));
    expect(viaCompiled).toHaveLength(1);
    expect(viaCompiled).toEqual(await lintFile(file));
  });

  it('without lint, only Eligian diagnostics', async () => {
    const { outcome, files } = await diagnostics(['enum.eligian'], { lint: false });
    expect(outcome.exitCode).toBe(0);
    expect(files[0].diagnostics).toEqual([]);
  });
});
