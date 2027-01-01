/** The CSS check in `eligian check` and `eligian_check` (`@eligian/language/program-checks`) */
import * as fs from 'node:fs';
import * as os from 'node:os';
import * as path from 'node:path';
import { CSS_CODES } from '@eligian/language';
import { afterEach, beforeEach, describe, expect, it } from 'vitest';
import { checkPaths, runCheck } from '../check/check-command.js';
import { sourceOf } from '../mcp/diagnostics.js';

describe('the CSS of a program', () => {
  let dir: string;
  const write = (name: string, content: string) => {
    const file = path.join(dir, name);
    fs.mkdirSync(path.dirname(file), { recursive: true });
    fs.writeFileSync(file, content);
    return file;
  };
  const program = (name: string, styles = './s.css') =>
    write(
      name,
      `styles "${styles}"\ntimeline "t" in "#stage" using raf {\n  at 0s..1s [ selectElement("#a") ]\n}\n`
    );
  const found = async (files: string[], options: { css?: boolean } = {}) =>
    (await checkPaths(files, { lint: false, review: false, ...options })).flatMap(result =>
      result.diagnostics.map(d => [path.basename(result.file), d.code, d.line])
    );

  beforeEach(() => {
    dir = fs.mkdtempSync(path.join(os.tmpdir(), 'eligian-check-css-'));
  });
  afterEach(() => fs.rmSync(dir, { recursive: true, force: true }));

  it('is checked with the stylesheets it imports, at their own lines', async () => {
    write('s.css', '@import "./base/b.css";\n#stage {}\n#a { colr: red }\n');
    write('base/b.css', '\n\n\nbody { widht: 1px }\n');
    expect(await found([program('p.eligian')])).toEqual([
      ['b.css', 'css-unknown-property', 4],
      ['s.css', 'css-unknown-property', 3],
    ]);
  });

  it('leaves values alone that browsers know and css-tree does not', async () => {
    write(
      's.css',
      `#stage { color: rgb(from red r g b / 50%); background: oklch( from red l c h) }
#a { width: calc-size(auto, size); height: attr(data-h px) }
body { color: rgb(1 2) }
`
    );
    expect(await found([program('p.eligian')])).toEqual([['s.css', 'css-invalid-value', 3]]);
  });

  it('reports a stylesheet that two programs share once', async () => {
    write('s.css', '#stage {}\n#a { colr: red }\n');
    expect(await found([program('p.eligian'), program('q.eligian')])).toEqual([
      ['s.css', 'css-unknown-property', 2],
    ]);
  });

  it('leaves the stylesheets of a package alone', async () => {
    write('node_modules/theme/t.css', '#stage {}\n#a { colr: red }\n');
    expect(await found([program('p.eligian', './node_modules/theme/t.css')])).toEqual([]);
  });

  it('leaves a syntax error in an imported stylesheet to the validation', async () => {
    write('s.css', '@import "./b.css";\n#stage {}\n#a {}\n');
    write('b.css', 'body { top: 0\n');
    expect(await found([program('p.eligian')])).toEqual([['p.eligian', 'invalid_css_file', 1]]);
  });

  it('reports a class that nothing uses, unless another program below does', async () => {
    write('s.css', '#stage {}\n#a {}\n.gone { top: 0 }\n.other { top: 0 }\n');
    write('chapters/two.eligian', 'library two\naction mark() [\n  addClass("other")\n]\n');
    expect(await found([program('p.eligian')])).toEqual([['s.css', 'css-unused-class', 3]]);
  });

  it('is skipped with css: false', async () => {
    write('s.css', '#stage {}\n#a { colr: red }\n');
    expect(await found([program('p.eligian')], { css: false })).toEqual([]);
  });

  it('counts for --max-warnings', async () => {
    write('s.css', '#stage {}\n#a { colr: red }\n');
    const outcome = await runCheck([program('p.eligian')], {
      format: 'github',
      maxWarnings: 0,
      warningsAsErrors: false,
      cwd: dir,
      version: '0.0.0-test',
    });
    expect(outcome.exitCode).toBe(1);
    expect(outcome.output).toContain('::warning file=s.css,line=2,col=6');
  });

  it('has a source of its own in the MCP server', () => {
    for (const code of CSS_CODES) expect(sourceOf(code), code).toBe('css');
  });
});
