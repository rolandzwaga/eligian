/**
 * A compile error with its place: the one form that `eligian check`, `smoke`, the command line and
 * the preview share. Each of them only decides how to print it.
 */
import type { CompilerError, FormattedError } from '../errors/index.js';
import { readFromDisk } from '../utils/program-files.js';
import type { DiagnosticCode } from '../validators/codes.js';
import { formatErrors } from './error-reporter.js';

/** Lines and columns are 1-based. */
export interface CompileDiagnostic {
  /** The program, or the library that the error is in */
  readonly file: string;
  readonly line: number;
  readonly column: number;
  readonly endLine: number;
  readonly endColumn: number;
  readonly code: DiagnosticCode;
  readonly message: string;
  readonly hint?: string;
}

/** An error of `compileFile`: its text with the kind and the place in it, and the place by itself. */
export type FormattedCompileError = Pick<FormattedError, 'message' | 'codeSnippet' | 'hint'> & {
  readonly diagnostic: CompileDiagnostic;
};

const CODES: Record<CompilerError['_tag'], DiagnosticCode> = {
  ParseError: 'compile-parse-error',
  ValidationError: 'compile-validation-error',
  TypeError: 'compile-type-error',
  TransformError: 'compile-transform-error',
  OptimizationError: 'compile-emit-error',
  EmitError: 'compile-emit-error',
};

/** One registry code per compile-error `_tag`; `kind` is ignored. */
export const compileErrorCode = (error: Pick<CompilerError, '_tag'>): DiagnosticCode =>
  CODES[error._tag];

/** Where `length` characters from a place end: a location can span several lines. */
function endOf(text: string | undefined, line: number, column: number, length: number) {
  const marked = text
    ?.split('\n')
    .slice(line - 1)
    .join('\n')
    .slice(column - 1, column - 1 + length)
    .split('\n');
  return marked && marked.length > 1
    ? { endLine: line + marked.length - 1, endColumn: marked[marked.length - 1].length + 1 }
    : { endLine: line, endColumn: column + length };
}

/**
 * The place, code, text and hint of a compile error of `program` (its path). An error without a
 * place is at the start of the program.
 */
export function compileDiagnostic(
  error: CompilerError,
  program: string,
  read: (file: string) => string | undefined = readFromDisk
): CompileDiagnostic {
  const location = 'location' in error ? error.location : undefined;
  const { line = 1, column = 1, length = 0 } = location ?? {};
  const file = location?.file ?? program;
  const hint = 'hint' in error ? error.hint : undefined;
  return {
    file,
    line,
    column,
    ...endOf(length > 0 ? read(file) : undefined, line, column, length),
    code: compileErrorCode(error),
    message: error.message,
    ...(hint === undefined ? {} : { hint }),
  };
}

/** The same error as text for a terminal, with its place next to it. */
export function formatCompileError(
  error: CompilerError,
  sourceCode: string,
  program: string
): FormattedCompileError {
  const [{ message, codeSnippet, hint }] = formatErrors([error], sourceCode, program);
  return { message, codeSnippet, hint, diagnostic: compileDiagnostic(error, program) };
}
