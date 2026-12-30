/** The accessibility check in `eligian check` and `eligian_check` (spec 065 phase 2) */
import * as fs from 'node:fs';
import * as os from 'node:os';
import * as path from 'node:path';
import { A11Y_CODES } from '@eligian/language';
import { afterEach, beforeEach, describe, expect, it } from 'vitest';
import { checkPaths, runCheck } from '../check/check-command.js';
import { sourceOf } from '../mcp/diagnostics.js';

describe('the accessibility of a program', () => {
  let dir: string;
  const write = (name: string, content: string) => {
    const file = path.join(dir, name);
    fs.writeFileSync(file, content);
    return file;
  };
  const program = (name: string, operations = '') =>
    write(
      name,
      `layout "./layout.html"\nstyles "./s.css"\ntimeline "t" in "#stage" using raf {\n  at 0s..1s [ selectElement("#a") ${operations} ]\n}\n`
    );
  const found = async (files: string[], options: { a11y?: boolean } = {}) =>
    (await checkPaths(files, { lint: false, review: false, ...options })).flatMap(result =>
      result.diagnostics.map(d => [path.basename(result.file), d.code, d.line])
    );

  beforeEach(() => {
    dir = fs.mkdtempSync(path.join(os.tmpdir(), 'eligian-check-a11y-'));
    write(
      'layout.html',
      '<div id="stage">\n  <img src="a.svg">\n  <button id="a"></button>\n  <p id="p">x</p>\n</div>\n'
    );
    write('s.css', '#stage {}\n#a { transition: top 1s }\n#a:focus { outline: none }\n');
  });
  afterEach(() => fs.rmSync(dir, { recursive: true, force: true }));

  const inFiles = [
    ['layout.html', 'a11y-image-without-alt', 2],
    ['layout.html', 'a11y-control-without-name', 3],
    ['s.css', 'a11y-motion-without-reduced', 2],
    ['s.css', 'a11y-focus-outline-removed', 3],
  ];

  it('is checked in its source, its layout and its stylesheet, at their own lines', async () => {
    expect(await found([program('p.eligian', 'on click "#p" toggle')])).toEqual([
      ['p.eligian', 'a11y-click-target-not-operable', 4],
      ...inFiles,
    ]);
  });

  it('has the same places in files with a byte order mark', async () => {
    const file = program('p.eligian');
    const places = async () =>
      (await checkPaths([file], { lint: false, review: false })).flatMap(result =>
        result.diagnostics.map(({ code, line, column, endColumn, data }) => [
          ...[code, line, column, endColumn],
          data,
        ])
      );
    const without = await places();
    for (const name of ['s.css', 'layout.html']) {
      write(name, `\uFEFF${fs.readFileSync(path.join(dir, name), 'utf-8')}`);
    }
    expect(await places()).toEqual(without);
  });

  it('reports what two programs share once', async () => {
    expect(await found([program('p.eligian'), program('q.eligian')])).toEqual(inFiles);
  });

  it('is skipped with a11y: false', async () => {
    expect(await found([program('p.eligian')], { a11y: false })).toEqual([]);
  });

  it('counts for --max-warnings', async () => {
    const outcome = await runCheck([program('p.eligian')], {
      format: 'github',
      maxWarnings: 0,
      warningsAsErrors: false,
      cwd: dir,
      version: '0.0.0-test',
    });
    expect(outcome.exitCode).toBe(1);
    expect(outcome.output).toContain('file=layout.html,line=2');
  });

  it('has the source `accessibility` in the MCP server', () => {
    for (const code of A11Y_CODES) expect(sourceOf(code), code).toBe('accessibility');
  });
});
