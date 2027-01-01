/**
 * `eligian check`: pattern expansion, report formats and exit codes.
 */
import { spawnSync } from 'node:child_process';
import * as fs from 'node:fs';
import * as os from 'node:os';
import * as path from 'node:path';
import { type CheckDiagnostic, type CheckFileResult, REVIEW_CODES } from '@eligian/language';
import { afterEach, beforeEach, describe, expect, it } from 'vitest';
import {
  checkPaths,
  expandPatterns,
  parseCheckFormat,
  parseMaxWarnings,
  runCheck,
} from '../check/check-command.js';
import { formatGithub, formatJson, formatSarif, summaryLine } from '../check/reporters.js';
import { runFmt } from '../fmt.js';
import { runSmoke } from '../smoke/smoke-command.js';
import { builtCli } from './fresh-bundle.js';

const REVIEW_FIXTURES = path.join(__dirname, '__fixtures__', 'mcp', 'review');

describe('eligian check', () => {
  let dir: string;
  const write = (name: string, content: string) => {
    const file = path.join(dir, name);
    fs.mkdirSync(path.dirname(file), { recursive: true });
    fs.writeFileSync(file, content);
    return file;
  };

  beforeEach(() => {
    dir = fs.mkdtempSync(path.join(os.tmpdir(), 'eligian-check-cli-'));
    write('s.css', '.c {} .on {} #a {}');
  });

  afterEach(() => {
    fs.rmSync(dir, { recursive: true, force: true });
  });

  const CLEAN = `styles "./s.css"
timeline "t" in ".c" using raf { at 0s..1s [ selectElement("#a") addClass("on") ] [] }
`;
  // The comment uses the classes of s.css: the empty timeline is the one warning
  const WARNING = `// .on\nstyles "./s.css"\ntimeline "t" in ".c" using raf {}\n`;
  const TWO_ERRORS = `styles "./s.css"
action a() [ selectElement("#a") addClass("nope") ]
timeline "t" in ".c" using raf { at 0s..1s a() at 1s..2s [ selectElement("#a") addClass("bad") ] [] }
`;

  const options = (overrides: Partial<Parameters<typeof runCheck>[1]> = {}) => ({
    format: 'json' as const,
    warningsAsErrors: false,
    cwd: dir,
    version: '0.0.0-test',
    ...overrides,
  });

  describe('pattern expansion', () => {
    it('expands globs, directories and file names, with ! excludes, sorted and unique', async () => {
      write('a.eligian', CLEAN);
      write('sub/b.eligian', CLEAN);
      write('sub/skip.eligian', CLEAN);
      write('node_modules/pkg/c.eligian', CLEAN);
      write('notes.txt', '');

      const files = await expandPatterns(
        ['**/*.eligian', 'sub', 'a.eligian', '!sub/skip.eligian'],
        dir
      );

      expect(files.map(f => path.relative(dir, f).split(path.sep).join('/'))).toEqual([
        'a.eligian',
        'sub/b.eligian',
      ]);
    });

    it('takes a directory or file that exists as it is written, and only .eligian files', async () => {
      write('demo (1)/a.eligian', CLEAN);
      write('demo (1)/layout.html', '');
      const file = path.join(dir, 'demo (1)', 'a.eligian');
      for (const patterns of [
        ['demo (1)'],
        ['demo (1)', '!nothing'],
        ['demo (1)/a.eligian', '!nothing'],
        ['*/*'],
      ]) {
        expect(await expandPatterns(patterns, dir), patterns.join(' ')).toEqual([file]);
      }
    });

    it('refuses another file that is named', async () => {
      write('a.eligian', CLEAN);
      write('layout.html', '');
      expect(await runCheck(['a.eligian', 'layout.html'], options())).toEqual({
        output: '',
        error: 'layout.html is not an .eligian file',
        exitCode: 2,
      });
    });
  });

  describe('a pattern that names nothing, next to one that does', () => {
    it.each(['typo.eligian', 'missing/*.eligian', 'empty'])('refuses %s', async pattern => {
      write('a.eligian', CLEAN);
      write('empty/notes.txt', '');
      const error = `No .eligian files match ${pattern}`;
      const patterns = ['a.eligian', pattern];

      expect(await runCheck(patterns, options())).toEqual({ output: '', error, exitCode: 2 });
      expect(await runFmt(patterns, { cwd: dir, write: false })).toEqual({
        output: error,
        exitCode: 2,
      });
      expect(await runSmoke(patterns, { cwd: dir, format: 'pretty', strict: false })).toEqual({
        output: error,
        exitCode: 2,
      });
    });

    it('accepts a file that another pattern excludes', async () => {
      write('a.eligian', CLEAN);
      write('b.eligian', TWO_ERRORS);
      const outcome = await runCheck(['a.eligian', 'b.eligian', '!b.eligian'], options());
      expect(outcome.exitCode).toBe(0);
    });
  });

  describe('exit codes', () => {
    it('is 0 for clean files and 1 when any file has an error, reporting every error', async () => {
      write('clean.eligian', CLEAN);
      write('broken.eligian', TWO_ERRORS);

      const clean = await runCheck(['clean.eligian'], options());
      const broken = await runCheck(['*.eligian'], options());

      expect(clean.exitCode).toBe(0);
      expect(broken.exitCode).toBe(1);
      const report = JSON.parse(broken.output);
      expect(report.summary).toEqual({ files: 2, errors: 2, warnings: 0, infos: 0, hints: 0 });
      expect(report.files.map((f: { file: string }) => f.file)).toEqual([
        'broken.eligian',
        'clean.eligian',
      ]);
    });

    it('allows warnings unless --max-warnings or --warnings-as-errors says otherwise', async () => {
      write('w.eligian', WARNING);

      expect((await runCheck(['w.eligian'], options())).exitCode).toBe(0);
      expect((await runCheck(['w.eligian'], options({ maxWarnings: 1 }))).exitCode).toBe(0);
      const strict = await runCheck(['w.eligian'], options({ maxWarnings: 0 }));
      expect(strict.exitCode).toBe(1);
      expect(strict.error).toBe('Too many warnings: 1 (maximum 0)');
      expect((await runCheck(['w.eligian'], options({ warningsAsErrors: true }))).exitCode).toBe(1);
    });

    it('is 2 when nothing matches', async () => {
      const outcome = await runCheck(['missing/**/*.eligian'], options());
      expect(outcome).toEqual({
        output: '',
        error: 'No .eligian files match missing/**/*.eligian',
        exitCode: 2,
      });
    });
  });

  describe('option parsing', () => {
    it('accepts the known formats and whole-number warning limits only', () => {
      expect(['pretty', 'json', 'sarif', 'github'].map(parseCheckFormat)).toEqual([
        'pretty',
        'json',
        'sarif',
        'github',
      ]);
      expect(parseCheckFormat('xml')).toBeUndefined();
      expect(parseMaxWarnings('0')).toBe(0);
      expect(parseMaxWarnings(' 12 ')).toBe(12);
      expect(['-1', '1.5', 'ten', ''].map(parseMaxWarnings)).toEqual([
        undefined,
        undefined,
        undefined,
        undefined,
      ]);
    });
  });

  describe('formats', () => {
    const results: CheckFileResult[] = [
      {
        file: '/work/src/a.eligian',
        diagnostics: [
          {
            file: '/work/src/a.eligian',
            severity: 'error',
            message: 'Bad: 100%\nsecond line',
            line: 3,
            column: 5,
            endLine: 3,
            endColumn: 9,
            code: 'some_code',
          },
          // No code: covers the reporters' fallback (`eligian` rule, no `title=`).
          {
            file: '/work/src/a.eligian',
            severity: 'info',
            message: 'Note, here',
            line: 1,
            column: 1,
            endLine: 1,
            endColumn: 2,
          } as CheckDiagnostic,
        ],
      },
    ];
    const cwd = '/work';

    it('github: workflow commands with escaped data and properties', () => {
      expect(formatGithub(results, cwd).split('\n')).toEqual([
        '::error file=src/a.eligian,line=3,col=5,endLine=3,endColumn=9,title=some_code::Bad: 100%25%0Asecond line',
        '::notice file=src/a.eligian,line=1,col=1,endLine=1,endColumn=2::Note, here',
        '1 file, 1 error, 0 warnings, 1 info',
      ]);
    });

    it('sarif: a 2.1.0 log with one rule per code and mapped levels', () => {
      const log = JSON.parse(formatSarif(results, cwd, '1.2.3'));
      expect(log.version).toBe('2.1.0');
      const run = log.runs[0];
      expect(run.tool.driver).toMatchObject({ name: 'eligian', version: '1.2.3' });
      expect(run.tool.driver.rules).toEqual([{ id: 'eligian' }, { id: 'some_code' }]);
      expect(
        run.results.map((r: { ruleId: string; level: string }) => [r.ruleId, r.level])
      ).toEqual([
        ['some_code', 'error'],
        ['eligian', 'note'],
      ]);
      expect(run.results[0].locations[0].physicalLocation).toEqual({
        artifactLocation: { uri: 'src/a.eligian' },
        region: { startLine: 3, startColumn: 5, endLine: 3, endColumn: 9 },
      });
    });

    it('json: relative files and a summary', () => {
      const report = JSON.parse(formatJson(results, cwd));
      expect(report.files[0].file).toBe('src/a.eligian');
      expect(report.files[0].diagnostics[0]).not.toHaveProperty('file');
      expect(report.summary).toEqual({ files: 1, errors: 1, warnings: 0, infos: 1, hints: 0 });
    });

    it('summary line pluralizes', () => {
      expect(summaryLine({ files: 1, errors: 0, warnings: 2, infos: 0, hints: 0 })).toBe(
        '1 file, 0 errors, 2 warnings'
      );
    });
  });

  describe('command line', () => {
    it('runs `check` and keeps `eligian <input>` as the compile command', () => {
      const input = write('cli.eligian', CLEAN);
      write('bad.eligian', TWO_ERRORS);

      // --no-review: CLEAN adds a class it never removes (class-never-removed)
      const check = spawnSync(
        process.execPath,
        [builtCli(), 'check', '*.eligian', '--format', 'github', '--no-review'],
        { cwd: dir, encoding: 'utf-8' }
      );
      expect(check.status).toBe(1);
      expect(check.stdout).toContain('::error file=bad.eligian,line=2');
      expect(check.stdout).toContain('2 files, 2 errors, 0 warnings');

      const compile = spawnSync(process.execPath, [builtCli(), input, '-o', '-'], {
        encoding: 'utf-8',
      });
      expect(compile.status).toBe(0);
      expect(JSON.parse(compile.stdout).timelines).toHaveLength(1);

      const badFormat = spawnSync(
        process.execPath,
        [builtCli(), 'check', 'cli.eligian', '--format', 'xml'],
        {
          cwd: dir,
          encoding: 'utf-8',
        }
      );
      expect(badFormat.status).toBe(2);
    }, 60000);
  });
});

describe('eligian check --selector-not-in-layout (audit idea #18)', () => {
  let dir: string;

  beforeEach(() => {
    dir = fs.mkdtempSync(path.join(os.tmpdir(), 'eligian-not-in-layout-'));
    fs.writeFileSync(
      path.join(dir, 's.css'),
      '#stage, #a, #runtime { color: red; } .on { color: blue; }'
    );
    fs.writeFileSync(
      path.join(dir, 'layout.html'),
      '<div id="stage"><div id="a" class="on"></div></div>'
    );
    fs.writeFileSync(
      path.join(dir, 'p.eligian'),
      [
        'styles "./s.css"',
        'layout "./layout.html"',
        'timeline "t" in "#stage" using raf {',
        '  at 0s..1s [ selectElement("#runtime") addClass("on") ]',
        '  at 1s..2s [ selectElement("#a") addClass("on") ]',
        '}',
      ].join('\n')
    );
  });

  afterEach(() => {
    fs.rmSync(dir, { recursive: true, force: true });
  });

  const run = (...args: string[]) =>
    spawnSync('node', [builtCli(), 'check', path.join(dir, 'p.eligian'), ...args], {
      encoding: 'utf-8',
    });

  it('`off` turns it off; `ids` warns about an id the layout does not contain', () => {
    // --no-review: the program adds classes it never removes (class-never-removed)
    expect(run('--selector-not-in-layout', 'off', '--no-review').stdout).toContain(
      '0 errors, 0 warnings'
    );

    const ids = run('--selector-not-in-layout', 'ids', '--no-review');
    expect(ids.stdout).toContain("'#runtime' is not in the layout (layout.html)");
    expect(ids.stdout).toContain('selector_not_in_layout');
    expect(ids.stdout).toContain('0 errors, 1 warning');
    expect(ids.status).toBe(0);
  });

  it('rejects an unknown mode', () => {
    const result = run('--selector-not-in-layout', 'sometimes');
    expect(result.status).toBe(2);
    expect(result.stderr).toContain('must be one of off, ids, all');
  });
});

describe('check defaults (1.1.0)', () => {
  const REPO_ROOT = path.resolve(__dirname, '..', '..', '..', '..');
  const CHECK_DATA = path.join(__dirname, '__fixtures__', 'check-data');

  const check = (args: string[], cwd = CHECK_DATA) =>
    spawnSync(process.execPath, [builtCli(), 'check', ...args], { cwd, encoding: 'utf-8' });
  const codesOf = (stdout: string) =>
    (
      JSON.parse(stdout) as { files: Array<{ diagnostics: Array<{ code?: string }> }> }
    ).files.flatMap(f => f.diagnostics.map(d => d.code));
  const isReviewCode = (code: string | undefined) =>
    (REVIEW_CODES as readonly (string | undefined)[]).includes(code);

  it('a layout program with a CSS-only id warns with no flags', () => {
    const result = check(['css-only-id.eligian', '--format', 'json']);
    expect(result.status).toBe(0);
    expect(codesOf(result.stdout)).toContain('selector_not_in_layout');
  }, 60000);

  it('--selector-not-in-layout off removes it', () => {
    const result = check([
      'css-only-id.eligian',
      '--format',
      'json',
      '--selector-not-in-layout',
      'off',
    ]);
    expect(result.status).toBe(0);
    expect(codesOf(result.stdout)).not.toContain('selector_not_in_layout');
  }, 60000);

  it('--no-review removes the review warnings', () => {
    const imbalance = path.join(REVIEW_FIXTURES, 'imbalance-with-leave.eligian');
    const reviewed = check([imbalance, '--format', 'json']);
    expect(codesOf(reviewed.stdout).filter(isReviewCode)).toEqual(['controller-imbalance']);

    const unreviewed = check([imbalance, '--format', 'json', '--no-review']);
    expect(unreviewed.status).toBe(0);
    expect(codesOf(unreviewed.stdout).filter(isReviewCode)).toEqual([]);
  }, 60000);

  it('no layout import, no not-in-layout warning', () => {
    const result = check(['no-layout.eligian', '--format', 'json']);
    expect(result.status).toBe(0);
    expect(codesOf(result.stdout)).not.toContain('selector_not_in_layout');
  }, 60000);

  it('JSON without data is byte-identical to before', () => {
    const before = fs.readFileSync(
      path.join(__dirname, '__snapshots__', 'check-json-before.json'),
      'utf-8'
    );
    const result = check(
      ['packages/cli/src/__tests__/__fixtures__/warning-only.eligian', '--format', 'json'],
      REPO_ROOT
    );
    expect(result.stdout).toBe(`${JSON.stringify(JSON.parse(before), null, 2)}\n`);
  }, 60000);

  it('JSON carries data when present', async () => {
    const result = check(['missing-select.eligian', '--format', 'json']);
    expect(result.status).toBe(1);
    await expect(result.stdout).toMatchFileSnapshot('./__snapshots__/check-json-data.json.snap');
    const report = JSON.parse(result.stdout) as {
      files: Array<{ diagnostics: Array<{ code?: string; data?: { quickFix?: unknown } }> }>;
    };
    const missing = report.files[0]!.diagnostics.find(d => d.code === 'missing-dependency');
    expect(missing?.data?.quickFix).toBeDefined();
  }, 60000);
});

describe('checkPaths', () => {
  const IMBALANCE = path.join(REVIEW_FIXTURES, 'imbalance-with-leave.eligian');
  const reviewCodes = (results: readonly CheckFileResult[]) =>
    results
      .flatMap(r => r.diagnostics)
      .map(d => d.code)
      .filter(code => (REVIEW_CODES as readonly (string | undefined)[]).includes(code));

  it('review findings only when review is on', async () => {
    const reviewed = await checkPaths([IMBALANCE], { lint: true, review: true });
    expect(reviewCodes(reviewed)).toEqual(['controller-imbalance']);
    expect(reviewed[0]!.diagnostics.find(d => d.code === 'controller-imbalance')).toMatchObject({
      file: IMBALANCE,
      severity: 'warning',
      line: 5,
    });

    const unreviewed = await checkPaths([IMBALANCE], { lint: true, review: false });
    expect(reviewCodes(unreviewed)).toEqual([]);
  });

  it('lint findings still go to the library result', async () => {
    const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'eligian-compiled-checks-'));
    try {
      const write = (name: string, content: string) => {
        const file = path.join(dir, name);
        fs.writeFileSync(file, content);
        return file;
      };
      write('s.css', '#stage {}\n#a {}\n');
      write(
        'lib.eligian',
        'library helpers\naction jump() [\n  selectElement("#a")\n  log($operationdata.constructor)\n]\n'
      );
      const program = write(
        'uses-lib.eligian',
        'styles "./s.css"\nimport { jump } from "./lib.eligian"\n' +
          'timeline "t" in "#stage" using raf {\n  at 0s..1s jump()\n}\n'
      );

      const results = await checkPaths([program], { lint: true, review: true });

      // Not checked itself: the library still gets its own entry, not the program's lines
      expect(results.map(r => [path.basename(r.file), r.diagnostics.length])).toEqual([
        ['uses-lib.eligian', 0],
        ['lib.eligian', 1],
      ]);
      expect(results[1]!.diagnostics).toEqual([
        expect.objectContaining({ code: 'eligius-E140', line: 4, column: 3 }),
      ]);
      expect(results[1]!.diagnostics[0]!.file).toBe(results[1]!.file);
    } finally {
      fs.rmSync(dir, { recursive: true, force: true });
    }
  });

  it('runCheck reports what checkPaths returns', async () => {
    const outcome = await runCheck([IMBALANCE], {
      format: 'json',
      warningsAsErrors: false,
      cwd: REVIEW_FIXTURES,
      version: '0.0.0-test',
      lint: true,
      review: true,
    });
    const report = JSON.parse(outcome.output) as {
      files: Array<{ file: string; diagnostics: Array<Record<string, unknown>> }>;
    };
    const shared = await checkPaths([IMBALANCE], { lint: true, review: true });

    expect(report.files.map(f => f.diagnostics)).toEqual(
      shared.map(r => r.diagnostics.map(({ file: _file, ...d }) => d))
    );
    expect(report.files.flatMap(f => f.diagnostics).map(d => d.code)).toContain(
      'controller-imbalance'
    );
  });
});
