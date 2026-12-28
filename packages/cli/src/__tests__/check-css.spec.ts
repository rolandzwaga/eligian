/** The CSS check of `eligian check` and `eligian_check` (check/css.ts) */
import * as fs from 'node:fs';
import * as os from 'node:os';
import * as path from 'node:path';
import { afterEach, beforeEach, describe, expect, it } from 'vitest';
import { checkPaths, runCheck } from '../check/check-command.js';
import { CSS_CODES, checkCss } from '../check/css.js';
import { sourceOf } from '../mcp/diagnostics.js';

const problems = async (css: string) =>
  (await checkCss(css, 'x.css')).map(({ code, line, column, endColumn }) => [
    code,
    line,
    column,
    endColumn,
  ]);

describe('checkCss', () => {
  it('reports a property that does not exist, with a quick fix for its name', async () => {
    const [diagnostic, ...more] = await checkCss('#a {\n  widht: 10px;\n}', 'x.css');
    expect(more).toEqual([]);
    const range = { line: 2, column: 3, endLine: 2, endColumn: 8 };
    expect(diagnostic).toMatchObject({
      file: 'x.css',
      severity: 'warning',
      code: 'css-unknown-property',
      ...range,
    });
    expect(diagnostic.message).toBe(
      "Unknown CSS property 'widht': browsers ignore it. Did you mean: width?"
    );
    expect(diagnostic.data).toEqual({
      suggestions: ['width'],
      quickFix: { ...range, newText: 'width' },
    });
  });

  it('has no suggestion for a property that is like nothing', async () => {
    const [diagnostic] = await checkCss('#a { nonsense-here: 1 }', 'x.css');
    expect(diagnostic.message).toBe("Unknown CSS property 'nonsense-here': browsers ignore it.");
    expect(diagnostic).not.toHaveProperty('data');
  });

  it('reports a value that the property does not take', async () => {
    expect(await problems('#a { width: 10pz; color: #12; display: flexx }')).toEqual([
      ['css-invalid-value', 1, 13, 17],
      ['css-invalid-value', 1, 26, 29],
      ['css-invalid-value', 1, 40, 45],
    ]);
  });

  it('says what a property takes when that is short', async () => {
    const [short] = await checkCss('#a { opacity: half }', 'x.css');
    expect(short.message).toContain('It takes: ');
    const [long] = await checkCss('#a { background: #12 }', 'x.css');
    expect(long.message).toBe("Invalid value '#12' for 'background': browsers ignore it.");
  });

  it('reports a mistyped function, at-rule and media feature', async () => {
    expect((await checkCss('#a { color: rgbb(1, 2, 3) }', 'x.css'))[0]).toMatchObject({
      code: 'css-invalid-value',
      data: { suggestions: expect.arrayContaining(['rgb()']) },
    });
    expect((await checkCss('@keyframe spin { to { opacity: 0 } }', 'x.css'))[0]).toMatchObject({
      code: 'css-unknown-at-rule',
      column: 1,
      endColumn: 10,
      data: { suggestions: ['@keyframes'] },
    });
    expect((await checkCss('@media (max-widht: 80px) { a { top: 0 } }', 'x.css'))[0]).toMatchObject(
      { code: 'css-unknown-media-feature', data: { suggestions: ['max-width'] } }
    );
    expect(await problems('@media (400px <= widht) { a { top: 0 } }')).toEqual([
      ['css-unknown-media-feature', 1, 18, 23],
    ]);
  });

  it('checks nested rules, keyframes and rules in a media query', async () => {
    const css = [
      '.a { .b { colr: red } @media (width > 1px) { colr: red } }',
      '@keyframes k { to { colr: red } }',
      '@media print { .a { colr: red } }',
    ].join('\n');
    expect((await problems(css)).map(([code, line]) => [code, line])).toEqual([
      ['css-unknown-property', 1],
      ['css-unknown-property', 1],
      ['css-unknown-property', 2],
      ['css-unknown-property', 3],
    ]);
  });

  it.each([
    [
      'custom properties and var()',
      ':root { --Any-thing: 10pz } a { width: var(--w); margin: 0 var(--m) }',
    ],
    [
      'vendor prefixes',
      'a { -webkit-nonsense: 1; width: -moz-available; background: -webkit-foo(1) }',
    ],
    ['a vendor media feature', '@media (-webkit-min-device-pixel-ratio: 2) { a { top: 0 } }'],
    [
      'descriptors',
      '@property --n { syntax: "<number>"; inherits: true; initial-value: 0 } @font-face { font-family: A; src: url(a.woff2); font-display: swap }',
    ],
    [
      '@supports, with everything in it',
      '@supports (anchor-name: --a) { a { container-type: anchored; new-thing: 1 } @keyframe x { } }',
    ],
    ['a function that is newer than css-tree', 'a { width: brand-new-function(1px) }'],
    ['an at-rule that is like nothing', '@brand-new-rule x { a { top: 0 } }'],
    [
      'names in capitals',
      'A { COLOR: RED; Width: CALC(1px + 2px) } @MEDIA (MIN-WIDTH: 1px) { a { top: 0 } }',
    ],
    [
      'the features the docs use',
      '@media (prefers-reduced-motion: reduce) { a { transition: none } } @container (min-width: 1px) { a { inset: 0 auto 0 0; translate: 0 1rem; rotate: 9deg } }',
    ],
    [
      'nested selectors that look like a declaration',
      '.a { a:hover { top: 0 } &:focus { top: 0 } > b { top: 0 } }',
    ],
    ['!important and comments', 'a { top: 0 !important; color: /* a */ red; width : 1px }'],
    ['an empty file', ''],
  ])('leaves alone: %s', async (_, css) => {
    expect(await checkCss(css, 'x.css')).toEqual([]);
  });
});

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
