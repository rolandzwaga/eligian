/** The CSS check: what browsers skip, and what nothing uses (css-check.ts, unused-classes.ts) */
import * as path from 'node:path';
import { describe, expect, it } from 'vitest';
import { checkCss, checkProgramCss } from '../css-check.js';
import { unusedNames } from '../unused-classes.js';

const problems = (css: string) =>
  checkCss(css, 'x.css').map(({ code, line, column, endColumn }) => [
    code,
    line,
    column,
    endColumn,
  ]);

describe('checkCss', () => {
  it('reports a property that does not exist, with a quick fix for its name', () => {
    const [diagnostic, ...more] = checkCss('#a {\n  widht: 10px;\n}', 'x.css');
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

  it('has no suggestion for a property that is like nothing', () => {
    const [diagnostic] = checkCss('#a { nonsense-here: 1 }', 'x.css');
    expect(diagnostic.message).toBe("Unknown CSS property 'nonsense-here': browsers ignore it.");
    expect(diagnostic).not.toHaveProperty('data');
  });

  it('reports a value that the property does not take', () => {
    expect(problems('#a { width: 10pz; color: #12; display: flexx }')).toEqual([
      ['css-invalid-value', 1, 13, 17],
      ['css-invalid-value', 1, 26, 29],
      ['css-invalid-value', 1, 40, 45],
    ]);
  });

  it('reports a value or query that css-tree cannot read at all', () => {
    expect(problems('#a { color: $red; width: 10pz }')).toEqual([
      ['css-invalid-value', 1, 13, 17],
      ['css-invalid-value', 1, 26, 30],
    ]);
    expect(problems('@media screen and { #a { widht: 1px } }').map(([code]) => code)).toEqual([
      'css-unknown-media-feature',
      'css-unknown-property',
    ]);
  });

  it('is silent about old filters and newer syntax that css-tree cannot read', () => {
    const old =
      "filter: progid:DXImageTransform.Microsoft.gradient(startColorstr='#1', endColorstr='#2')";
    const newer = 'width: 50%; width: if(media(width > 700px): 50%; else: 100%)';
    expect(problems(`#a { ${old}; filter: alpha(opacity=50); ${newer} }`)).toEqual([]);
  });

  it('says what a property takes when that is short', () => {
    const [short] = checkCss('#a { opacity: half }', 'x.css');
    expect(short.message).toContain('It takes: ');
    const [long] = checkCss('#a { background: #12 }', 'x.css');
    expect(long.message).toBe("Invalid value '#12' for 'background': browsers ignore it.");
  });

  it('reports a mistyped function, at-rule and media feature', () => {
    expect(checkCss('#a { color: rgbb(1, 2, 3) }', 'x.css')[0]).toMatchObject({
      code: 'css-invalid-value',
      data: { suggestions: expect.arrayContaining(['rgb()']) },
    });
    expect(checkCss('@keyframe spin { to { opacity: 0 } }', 'x.css')[0]).toMatchObject({
      code: 'css-unknown-at-rule',
      column: 1,
      endColumn: 10,
      data: { suggestions: ['@keyframes'] },
    });
    expect(checkCss('@media (max-widht: 80px) { a { top: 0 } }', 'x.css')[0]).toMatchObject({
      code: 'css-unknown-media-feature',
      data: { suggestions: ['max-width'] },
    });
    expect(problems('@media (400px <= widht) { a { top: 0 } }')).toEqual([
      ['css-unknown-media-feature', 1, 18, 23],
    ]);
  });

  it('checks nested rules, keyframes and rules in a media query', () => {
    const css = [
      '.a { .b { colr: red } @media (width > 1px) { colr: red } }',
      '@keyframes k { to { colr: red } }',
      '@media print { .a { colr: red } }',
    ].join('\n');
    expect(problems(css).map(([code, line]) => [code, line])).toEqual([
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
  ])('leaves alone: %s', (_, css) => {
    expect(checkCss(css, 'x.css')).toEqual([]);
  });
});

describe('unusedNames', () => {
  const unused = (files: Record<string, string>, names: string[]) => {
    const root = process.platform === 'win32' ? 'C:\\p\\' : '/p/';
    const read = (file: string) => files[file.slice(root.length).replace(/\\/g, '/')];
    return names.filter(unusedNames(`${root}main.eligian`, read));
  };

  it('knows a class by any mention in the program and what it imports', () => {
    const files = {
      'main.eligian': `layout "./layout.html"
import { show } from "./lib/actions.eligian"
extensions "./host.ts" { setup }
// set by a package: from-package
timeline "t" in "#s" using raf { at 0s..1s [ addClass("in-program") ] }`,
      'layout.html': '<div class="a in-layout"></div>',
      'lib/actions.eligian': 'library actions\naction show() [ addClass("in-library") ]',
      'host.ts': "import { panel } from './panel.js';\nimport './deep';",
      'panel.ts': "element.classList.add('in-host');",
      'deep/index.ts': "const css = 'in-index';",
    };
    const used = ['in-program', 'in-layout', 'in-library', 'in-host', 'in-index', 'from-package'];
    expect(unused(files, [...used, 'layout', 'gone'])).toEqual(['gone']);
    // Part of a longer name is no mention
    expect(unused(files, ['program', 'library'])).toEqual(['program']);
  });

  it('looks in another program with the same stylesheet, not in one without', () => {
    const root = process.platform === 'win32' ? 'C:\\p\\' : '/p/';
    const files: Record<string, string> = {
      'a/main.eligian': 'styles "./s.css"',
      'a/s.css': '',
      'b/with.eligian': 'styles "../a/s.css"\naddClass("used")',
      'b/without.eligian': 'addClass("elsewhere")',
    };
    const read = (file: string) => files[file.slice(root.length).replace(/\\/g, '/')];
    const others = Object.keys(files)
      .filter(file => file.endsWith('.eligian'))
      .map(file => path.normalize(`${root}${file}`));
    const isUnused = unusedNames(others[0], read, { others });
    expect(['used', 'elsewhere'].filter(isUnused)).toEqual(['elsewhere']);
  });

  it('reads a layout with a space in its name', () => {
    const files = {
      'main.eligian': "layout './my layout.html'",
      'my layout.html': '<div class="panel-wide"></div>',
    };
    expect(unused(files, ['panel-wide', 'gone'])).toEqual(['gone']);
  });

  it('knows a name that code puts together by its fixed part', () => {
    const files = {
      'main.eligian': 'extensions "./host.ts" { setup }\nfor (i in 1..3) { addClass("card-" + i) }',
      // biome-ignore lint/suspicious/noTemplateCurlyInString: the text of a host module
      'host.ts': 'const a = `is-${state}`; const b = `${animal}-lane`;',
    };
    expect(unused(files, ['card-1', 'is-open', 'hare-lane', 'deck-1', 'hare-track'])).toEqual([
      'deck-1',
      'hare-track',
    ]);
  });

  it('never reports what Eligius sets itself', () => {
    expect(
      unused({ 'main.eligian': '' }, ['eligius-video', 'eligius-canvas', 'current-menu-item'])
    ).toEqual([]);
  });
});

describe('css-unused-class', () => {
  const unused = (css: string) =>
    checkCss(css, 'x.css', name => name.startsWith('gone')).map(d => [
      d.code,
      d.line,
      d.column,
      d.endColumn,
    ]);

  it('is reported once per class, at its first name', () => {
    expect(unused('.a,\n  .b .gone { top: 0 }\n.gone:hover { top: 1px }')).toEqual([
      ['css-unused-class', 2, 6, 11],
    ]);
  });

  it('is found in nested rules and in a media query, and not in @supports', () => {
    expect(
      unused(
        '.a { &.gone-1 { top: 0 } }\n@media print { .gone-2 { top: 0 } }\n@supports (top: 0) { .gone-3 { top: 0 } }'
      )
    ).toEqual([
      ['css-unused-class', 1, 7, 14],
      ['css-unused-class', 2, 16, 23],
    ]);
  });

  it('is not checked without a way to know', () => {
    expect(checkCss('.gone { top: 0 }', 'x.css')).toEqual([]);
  });

  it('is not checked in a stylesheet outside the directory of the program', () => {
    const root = process.platform === 'win32' ? 'C:\\p\\' : '/p/';
    const read = (file: string) =>
      file.endsWith('.css')
        ? '.gone { colr: red }'
        : file.endsWith('main.eligian')
          ? ''
          : undefined;
    const codes = (css: string) =>
      checkProgramCss(`${root}main.eligian`, [css], { read }).map(d => d.code);
    expect(codes('../shared/s.css')).toEqual(['css-unknown-property']);
    expect(codes('./s.css')).toEqual(['css-unused-class', 'css-unknown-property']);
  });
});
