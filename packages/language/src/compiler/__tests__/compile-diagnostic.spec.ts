/**
 * One compile error has one place (audit 2027-01-01, batch 15), and a program is validated once
 * (batch 16).
 */
import { mkdtempSync, rmSync, writeFileSync } from 'node:fs';
import * as os from 'node:os';
import * as path from 'node:path';
import { Effect } from 'effect';
import { afterAll, beforeAll, describe, expect, it, vi } from 'vitest';
import { createTransformError } from '../../__tests__/compile-errors.js';
import { compileDiagnostic } from '../compile-diagnostic.js';
import { formatError } from '../error-reporter.js';
import { checkFiles } from '../pipeline/check.js';
import { getOrCreateServices } from '../pipeline/services.js';
import { compileWithMap } from '../pipeline.js';

const TEXT = 'one\n  call({\n    a: 1\n  })\n';
const error = (file?: string) =>
  createTransformError({
    kind: 'InvalidExpression',
    message: 'm',
    location: { ...(file ? { file } : {}), line: 2, column: 8, length: 12 },
  });

describe('compileDiagnostic', () => {
  it('ends where the marked text ends, also on another line', () => {
    expect(compileDiagnostic(error(), '/p.eligian', () => TEXT)).toEqual({
      file: '/p.eligian',
      line: 2,
      column: 8,
      endLine: 4,
      endColumn: 2,
      code: 'compile-transform-error',
      message: 'm',
    });
  });

  it('is in the library that the location names', () => {
    expect(compileDiagnostic(error('/lib.eligian'), '/p.eligian', () => undefined)).toMatchObject({
      file: '/lib.eligian',
      line: 2,
      endLine: 2,
      endColumn: 20,
    });
  });

  it('the carets stop at the end of the line', () => {
    expect(formatError(error(), TEXT).codeSnippet).toMatch(/^ +\^$/m);
  });
});

describe('an error in a library', () => {
  let dir: string;
  const write = (name: string, text: string) => {
    writeFileSync(path.join(dir, name), text);
    return path.join(dir, name);
  };
  const program = (library: string) => `layout "./l.html"
import { act } from "./${library}"
timeline "t" in "#a" using raf {
  at 0s..1s [ act(2) ] []
}
`;

  beforeAll(() => {
    dir = mkdtempSync(path.join(os.tmpdir(), 'eligian-compile-diagnostic-'));
    write('l.html', '<div id="a"></div>');
  });
  afterAll(() => rmSync(dir, { recursive: true, force: true }));

  it('is reported once, in the library, for all programs that import it', async () => {
    const library = write(
      'broken.eligian',
      'library broken\n\naction act(n: number) [\n  setData({ "globaldata.x": n * true })\n]\n'
    );
    const files = [
      write('one.eligian', program('broken.eligian')),
      write('two.eligian', program('broken.eligian')),
    ];
    const results = await Effect.runPromise(checkFiles(files));
    expect(
      results
        .filter(r => r.diagnostics.length > 0)
        .map(r => [r.file, r.diagnostics.map(d => [d.file, d.line, d.code])])
    ).toEqual([
      [
        library,
        [
          [library, 4, 'invalid_setdata_target'],
          [library, 4, 'runtime_operator_operand'],
        ],
      ],
    ]);
  });

  it('a library that is missing is reported at its import', async () => {
    const middle = write(
      'middle.eligian',
      'library middle\nimport { x } from "./none.eligian"\naction act(n: number) [ log(n) ]\n'
    );
    const main = write('main.eligian', program('middle.eligian'));
    const site = { file: middle, line: 2, column: 1 };
    const failure = await Effect.runPromise(
      Effect.flip(compileWithMap(program('middle.eligian'), { sourceUri: main }))
    );
    expect(failure).toMatchObject({ _tag: 'ParseError', location: site });
    const results = await Effect.runPromise(checkFiles([main]));
    expect(
      results.flatMap(r => r.diagnostics).map(d => [d.file, d.line, d.code, d.severity])
    ).toEqual([
      [middle, 2, 'unresolved-reference', 'error'],
      [middle, 2, 'import_file_not_found', 'error'],
    ]);
  });

  it('a clean program is validated once, and its checks get what it compiles to', async () => {
    write('fine.eligian', 'library fine\naction act(n: number) [ log(n) ]\n');
    const main = write('clean.eligian', program('fine.eligian'));
    const validate = vi.spyOn(
      getOrCreateServices().Eligian.validation.DocumentValidator,
      'validateDocument'
    );
    const find = vi.fn(async () => []);
    const results = await Effect.runPromise(
      checkFiles([main], { programs: { checks: ['lint'], find } })
    );
    const validated = validate.mock.calls.filter(([document]) => document.uri.fsPath === main);
    validate.mockRestore();
    expect(results[0].diagnostics).toEqual([]);
    expect(validated).toHaveLength(1);
    expect(find).toHaveBeenCalledExactlyOnceWith(
      main,
      expect.objectContaining({ config: expect.anything(), program: expect.anything() })
    );
  });
});
