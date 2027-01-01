/**
 * checkFiles (`eligian check`): every diagnostic of every file, with severity,
 * where compile() stops at the first error.
 */
import * as fs from 'node:fs';
import * as os from 'node:os';
import * as path from 'node:path';
import { Effect } from 'effect';
import { afterEach, beforeEach, describe, expect, it, test } from 'vitest';
import {
  createEmitError,
  createParseError,
  createTransformError,
  createTypeError,
  createValidationError,
} from '../../__tests__/compile-errors.js';
import { createTestContext } from '../../__tests__/test-helpers.js';
import { selectElementFix } from '../../lsp/select-element-fix.js';
import { isDiagnosticCode } from '../../validators/codes.js';
import { compileErrorCode } from '../compile-diagnostic.js';
import { checkFiles } from '../pipeline/check.js';
import { getOrCreateServices } from '../pipeline/services.js';
import { type CompileError, compile } from '../pipeline.js';

describe('checkFiles', () => {
  let dir: string;
  const write = (name: string, content: string) => {
    const file = path.join(dir, name);
    fs.writeFileSync(file, content);
    return file;
  };

  beforeEach(() => {
    dir = fs.mkdtempSync(path.join(os.tmpdir(), 'eligian-check-'));
    write('s.css', '.c {} .on {} #a {}');
  });

  afterEach(() => {
    fs.rmSync(dir, { recursive: true, force: true });
  });

  const check = (...files: string[]) => Effect.runPromise(checkFiles(files));

  test('reports every error in a file, not only the first, with 1-based positions', async () => {
    const file = write(
      'many.eligian',
      `styles "./s.css"
action a() [ selectElement("#a") addClass("nope") ]
action b() [ selectElement("#a") addClass("missing") ]
timeline "t" in ".c" using raf { at 0s..1s a() at 1s..2s b() }
`
    );

    const [result] = await check(file);

    expect(result.file).toBe(file);
    const errors = result.diagnostics.filter(d => d.severity === 'error');
    expect(errors.map(e => [e.line, e.message.slice(0, 22)])).toEqual([
      [2, "Unknown CSS class: 'no"],
      [3, "Unknown CSS class: 'mi"],
    ]);
    expect(errors[0].column).toBe(43);
    expect(errors[0].endColumn).toBe(49);
  });

  test('keeps warnings separate from errors, and a clean program has none', async () => {
    const clean = write(
      'clean.eligian',
      `styles "./s.css"
timeline "t" in ".c" using raf { at 0s..1s [ selectElement("#a") addClass("on") ] [] }
`
    );
    const warned = write('warned.eligian', `styles "./s.css"\ntimeline "t" in ".c" using raf {}\n`);

    const [cleanResult, warnedResult] = await check(clean, warned);

    expect(cleanResult.diagnostics).toEqual([]);
    expect(warnedResult.diagnostics.map(d => d.severity)).toEqual(['warning']);
    expect(warnedResult.diagnostics[0].message).toContain('Timeline has no events');
  });

  test('links imports of libraries that are not in the checked set, and checks library files', async () => {
    const lib = write('lib.eligian', 'library lib\n\naction highlight() [ addClass("on") ]\n');
    const main = write(
      'main.eligian',
      `styles "./s.css"
import { highlight } from "./lib.eligian"
timeline "t" in ".c" using raf { at 0s..1s highlight() }
`
    );

    const [mainOnly] = await check(main);
    const [libResult, mainResult] = await check(lib, main);

    // The import resolves, so the dataflow contract is checked at the call site
    expect(mainOnly.diagnostics.map(d => d.code)).toEqual(['missing-action-dependency']);
    expect(mainOnly.diagnostics[0].line).toBe(3);
    expect(mainResult.diagnostics).toEqual(mainOnly.diagnostics);
    expect(libResult.diagnostics).toEqual([]);
  });

  test('reports parse errors and unreadable files as errors of that file', async () => {
    const broken = write('broken.eligian', 'timeline "t" in ".c" using raf { at 0s..1s [ \n');
    const missing = path.join(dir, 'missing.eligian');

    const [brokenResult, missingResult] = await check(broken, missing);

    expect(brokenResult.diagnostics.some(d => d.severity === 'error')).toBe(true);
    expect(missingResult.diagnostics).toHaveLength(1);
    expect(missingResult.diagnostics[0].message).toMatch(/^Cannot read file: /);
    expect(missingResult.diagnostics[0].code).toBe('file-unreadable');
  });

  test('leaves no documents behind in the shared compiler workspace', async () => {
    const file = write('one.eligian', `styles "./s.css"\ntimeline "t" in ".c" using raf {}\n`);
    const documents = getOrCreateServices().shared.workspace.LangiumDocuments;
    const before = documents.all.count();

    await check(file);

    expect(documents.all.count()).toBe(before);
  });

  it('copies data.suggestions', async () => {
    const file = write(
      'interaction.eligian',
      `styles "./s.css"
timeline "t" in ".c" using raf {
  on enter [ on clik "#a" play ]
  at 0s..1s [ selectElement("#a") addClass("on") ] []
}
`
    );

    const [result] = await check(file);

    const diagnostic = result.diagnostics.find(d => d.code === 'unknown_dom_event');
    expect(diagnostic).toBeDefined();
    const suggestions = diagnostic!.data?.suggestions;
    expect(Array.isArray(suggestions)).toBe(true);
    expect(suggestions!.length).toBeGreaterThan(0);
    expect(suggestions!.every(s => typeof s === 'string')).toBe(true);
    expect(suggestions).toContain('click');
  });

  it('adds a 1-based quickFix', async () => {
    const source = `styles "./s.css"
timeline "t" in ".c" using raf {
  at 0s..1s [ ] [
    addClass("on")
  ]
}
`;
    const file = write('missing-select.eligian', source);

    const [result] = await check(file);

    const diagnostic = result.diagnostics.find(d => d.code === 'missing-dependency');
    expect(diagnostic).toBeDefined();
    const quickFix = diagnostic!.data?.quickFix;
    expect(quickFix).toBeDefined();
    expect(quickFix!.line).toBe(quickFix!.endLine);
    expect(quickFix!.column).toBe(quickFix!.endColumn);
    expect(quickFix!.line).toBeGreaterThanOrEqual(1);
    expect(quickFix!.column).toBeGreaterThanOrEqual(1);
    expect(quickFix!.newText).toContain('selectElement(');

    // The same edit as the IDE quick fix, shifted from 0-based to 1-based
    const { document, diagnostics } = await createTestContext().parseAndValidate(source);
    const fix = selectElementFix(document, diagnostics.find(d => d.code === 'missing-dependency')!);
    expect(fix).toBeDefined();
    expect(quickFix).toEqual({
      line: fix!.range.start.line + 1,
      column: fix!.range.start.character + 1,
      endLine: fix!.range.end.line + 1,
      endColumn: fix!.range.end.character + 1,
      newText: fix!.newText,
    });
  });

  it('no data key when there is nothing', async () => {
    const file = write(
      'warned.eligian',
      `styles "./s.css"
timeline "t" in ".c" using raf {}
`
    );

    const [result] = await check(file);

    expect(result.diagnostics).toHaveLength(1);
    expect('data' in result.diagnostics[0]).toBe(false);
  });

  describe('importer-driven diagnostics of an imported library (spec 061 phase 2)', () => {
    // `go` runs from a click, so only route-unknown applies: a timeline event would also give
    // route-navigation-reruns
    const writeMain = () =>
      write(
        'main.eligian',
        `styles "./s.css"
import { go } from "./lib.eligian"
timeline "t" in ".c" using raf {
  route "y" at 0s
  on enter [ on click "#a" run go() ]
  at 0s..1s [ selectElement("#a") ] []
}
`
      );
    const goTo = (route: string) => `action go() [\n  navigateToRoute("${route}")\n]\n`;

    it("a program's library gets its importer-driven route-unknown (spec 061 phase 2)", async () => {
      write('lib.eligian', `library lib\n\n${goTo('nope')}`);
      const main = writeMain();

      const results = await check(main);

      expect(results).toHaveLength(2);
      expect(results[0].file).toBe(main);
      expect(results[0].diagnostics.filter(d => d.severity === 'error')).toEqual([]);
      const library = results[1];
      expect(library.file.endsWith('lib.eligian')).toBe(true);
      expect(library.diagnostics.map(d => [d.file, d.code, d.severity, d.line])).toEqual([
        [library.file, 'route-unknown', 'error', 4],
      ]);
    });

    it('a library with only warnings of its own adds no result', async () => {
      const lib = write(
        'lib.eligian',
        `library lib\n\n${goTo('y')}\naction mark() [ selectElement("#a") addClss("on") ]`
      );
      const main = writeMain();

      expect((await check(main)).map(r => r.file)).toEqual([main]);
      const [checkedItself] = await check(lib);
      expect(checkedItself.diagnostics.map(d => d.severity)).toEqual(['warning']);
    });

    it('errors of the library are reported once, and its programs are not compiled', async () => {
      const lib = write(
        'lib.eligian',
        `library lib\n\n${goTo('y')}\naction pause() [ wait("long") ]`
      );
      const main = writeMain();
      const outcome = await Effect.runPromise(
        Effect.result(compile(fs.readFileSync(main, 'utf-8'), { sourceUri: main }))
      );

      const results = await check(main);

      expect(results.map(r => [r.file, r.diagnostics.map(d => [d.code, d.line])])).toEqual([
        [main, []],
        [lib, [['parameter_type', 7]]],
      ]);
      expect(outcome).toMatchObject({
        _tag: 'Failure',
        failure: { _tag: 'ValidationError', location: { file: lib, line: 7 } },
      });
    });

    it('a library that is checked itself keeps its one result', async () => {
      const lib = write('lib.eligian', `library lib\n\n${goTo('nope')}`);
      const main = writeMain();

      const results = await check(lib, main);

      expect(results.map(r => r.file)).toEqual([lib, main]);
      expect(results[0].diagnostics.map(d => d.code)).toEqual(['route-unknown']);
    });
  });
});

describe('compileErrorCode', () => {
  const location = { line: 1, column: 1, length: 0 };
  const TAGS: readonly (readonly [CompileError['_tag'], CompileError, string])[] = [
    ['ParseError', createParseError({ message: 'm', location }), 'compile-parse-error'],
    [
      'ValidationError',
      createValidationError({ kind: 'SemanticValidation', message: 'm', location }),
      'compile-validation-error',
    ],
    [
      'TypeError',
      createTypeError({ message: 'm', location, expected: 'string', actual: 'number' }),
      'compile-type-error',
    ],
    [
      'TransformError',
      createTransformError({ kind: 'InvalidEvent', message: 'm', location }),
      'compile-transform-error',
    ],
    ['EmitError', createEmitError({ message: 'm' }), 'compile-emit-error'],
  ];

  it.each(TAGS)('%s → its code', (_tag, error, code) => {
    expect(error._tag).toBe(_tag);
    expect(compileErrorCode(error)).toBe(code);
    expect(isDiagnosticCode(compileErrorCode(error))).toBe(true);
  });

  it('5 distinct codes', () => {
    expect(new Set(TAGS.map(([, error]) => compileErrorCode(error))).size).toBe(5);
  });

  it('kind does not change the code', () => {
    const validation = (['UndefinedReference', 'DuplicateDefinition'] as const).map(kind =>
      compileErrorCode(createValidationError({ kind, message: 'm', location }))
    );
    const transform = (['UnknownNode', 'InvalidImport'] as const).map(kind =>
      compileErrorCode(createTransformError({ kind, message: 'm', location }))
    );
    expect(validation).toEqual(['compile-validation-error', 'compile-validation-error']);
    expect(transform).toEqual(['compile-transform-error', 'compile-transform-error']);
  });
});
