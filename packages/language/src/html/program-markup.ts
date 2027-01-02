/** The layout and the HTML imports of a program, and a finding at its place in such a file. */
import * as path from 'node:path';
import type { CheckDiagnostic } from '../compiler/pipeline/check.js';
import type { Program } from '../generated/ast.js';
import { isDefaultImport } from '../utils/ast-helpers.js';
import { stripImportQuotes } from '../utils/path-utils.js';
import type { ReadText } from '../utils/program-files.js';
import { getHTMLImports, getImports } from '../utils/program-helpers.js';
import { type Markup, parseMarkup } from './markup.js';

/** `file`: the program */
export function programMarkups(program: Program, file: string, read: ReadText): readonly Markup[] {
  const markup = (raw: string, layout: boolean): Markup[] => {
    const from = path.resolve(path.dirname(file), stripImportQuotes(raw));
    const html = read(from);
    return html === undefined ? [] : [parseMarkup(from, html, layout)];
  };
  return [
    ...getImports(program).flatMap(statement =>
      isDefaultImport(statement) && statement.type === 'layout' ? markup(statement.path, true) : []
    ),
    ...getHTMLImports(program).flatMap(statement => markup(statement.path, false)),
  ];
}

/** By its place in the text of the file */
export interface FileFinding {
  readonly code: string;
  readonly message: string;
  readonly file: string;
  readonly start: number;
  readonly end: number;
  /** What to write there instead, when there is one right answer */
  readonly newText?: string;
}

export function diagnosticInFile(
  { code, message, file, start, end, newText }: FileFinding,
  read: ReadText
): CheckDiagnostic {
  const text = read(file) ?? '';
  const place = (offset: number): readonly [line: number, column: number] => {
    const before = text.slice(0, offset);
    return [before.split('\n').length, offset - before.lastIndexOf('\n')];
  };
  const [line, column] = place(start);
  const [endLine, endColumn] = place(end);
  const range = { line, column, endLine, endColumn };
  return {
    file,
    severity: 'warning',
    message,
    ...range,
    code,
    ...(newText === undefined ? {} : { data: { quickFix: { ...range, newText } } }),
  };
}
