/**
 * Error Reporter
 *
 * Formats compilation errors for display in CLI and VS Code.
 * Provides user-friendly error messages with source locations and the hint of the error itself.
 *
 * @module error-reporter
 */

import type {
  CompilerError,
  FormattedError,
  ParseError,
  TransformError,
  TypeError,
  ValidationError,
} from '../errors/index.js';
import { formatSourceLocation, type SourceLocation } from './types/common.js';

/**
 * Normalize a file path or file URI for comparison (scheme, separators, case).
 */
function normalizePath(filePath: string): string {
  let normalized = filePath;
  if (/^file:/i.test(normalized)) {
    normalized = decodeURIComponent(normalized.replace(/^file:\/*/i, '/'));
  }
  return normalized
    .replace(/\\/g, '/')
    .replace(/^\/(?=[a-zA-Z]:)/, '')
    .toLowerCase();
}

/**
 * True when a location points into the main source (the `sourceCode` passed to
 * the formatter). A location without a `file` is in the main source; one with a
 * `file` (e.g. an imported library action) is only when it equals `sourcePath`.
 * Rendering another file's line/column against the main source would show an
 * unrelated snippet.
 */
function isInMainSource(location: SourceLocation, sourcePath: string | undefined): boolean {
  if (!location?.file) {
    return true;
  }
  return sourcePath !== undefined && normalizePath(location.file) === normalizePath(sourcePath);
}

/** What kind of error it is, in front of the message */
function prefixOf(error: LocatedError): string {
  switch (error._tag) {
    case 'ParseError':
      return 'Parse Error';
    case 'ValidationError':
      return 'Validation Error';
    case 'TypeError':
      return 'Type Error';
    case 'TransformError':
      return `Transform Error (${error.kind})`;
  }
}

type LocatedError = ParseError | ValidationError | TypeError | TransformError;

/**
 * Format a compilation error: its message and place, a snippet of the source, and the error's own
 * hint, if it has one.
 *
 * @param error - Compilation error to format
 * @param sourceCode - Optional source code for context snippet
 * @param sourcePath - Optional path of `sourceCode`; a location in another file gets no snippet
 * @returns Formatted error message
 *
 * @example
 * const formatted = formatError(error, sourceCode);
 * console.error(formatted.message);
 */
export function formatError(
  error: CompilerError,
  sourceCode?: string,
  sourcePath?: string
): FormattedError {
  switch (error._tag) {
    case 'ParseError':
    case 'ValidationError':
    case 'TypeError':
    case 'TransformError': {
      const { location } = error;
      const place = location ? `\n  at ${formatSourceLocation(location)}` : '';
      return {
        severity: 'error',
        message: `${prefixOf(error)}: ${error.message}${place}`,
        location,
        hint: 'hint' in error ? error.hint : undefined,
        codeSnippet:
          sourceCode && isInMainSource(location, sourcePath)
            ? extractCodeSnippet(sourceCode, location)
            : undefined,
      };
    }

    case 'EmitError':
    case 'OptimizationError':
      // Emit and optimization errors don't have location information
      return {
        severity: 'error',
        message: `Compilation Error: ${error.message}`,
        location: { line: 1, column: 1, length: 0 },
        hint: error.hint,
        codeSnippet: undefined,
      };

    default:
      // Fallback for unknown error types
      return {
        severity: 'error',
        message: `Unknown Error: ${JSON.stringify(error)}`,
        location: { line: 1, column: 1, length: 0 },
        hint: undefined,
        codeSnippet: undefined,
      };
  }
}

/**
 * Format multiple compilation errors.
 *
 * @param errors - Array of compilation errors to format
 * @param sourceCode - Optional source code for context snippets
 * @returns Array of formatted error messages
 */
export function formatErrors(
  errors: CompilerError[],
  sourceCode?: string,
  sourcePath?: string
): FormattedError[] {
  return errors.map(error => formatError(error, sourceCode, sourcePath));
}

/**
 * Extract a code snippet showing the error location.
 *
 * Shows 2 lines before and after the error for context.
 *
 * @param sourceCode - Full source code
 * @param location - Error location
 * @returns Formatted code snippet with error indicator, or undefined if not possible
 */
function extractCodeSnippet(sourceCode: string, location: SourceLocation): string | undefined {
  if (location.line === undefined) {
    return undefined;
  }

  const lines = sourceCode.split('\n');
  const errorLine = location.line - 1; // Convert to 0-based

  if (errorLine < 0 || errorLine >= lines.length) {
    return undefined;
  }

  const contextBefore = 2;
  const contextAfter = 2;

  const startLine = Math.max(0, errorLine - contextBefore);
  const endLine = Math.min(lines.length - 1, errorLine + contextAfter);

  let snippet = '';

  // Build snippet with line numbers
  for (let i = startLine; i <= endLine; i++) {
    const lineNum = i + 1; // Convert back to 1-based
    const isErrorLine = i === errorLine;
    const prefix = isErrorLine ? '> ' : '  ';
    snippet += `${prefix}${lineNum} | ${lines[i]}\n`;

    // Add error indicator on the error line
    if (isErrorLine && location.column !== undefined) {
      const padding = ' '.repeat(
        prefix.length + String(lineNum).length + 3 + Math.max(0, location.column - 1)
      );
      // A location can span several lines: only the rest of this one is marked
      const rest = lines[i].trimEnd().length - Math.max(0, location.column - 1);
      const underline = '^'.repeat(Math.max(1, Math.min(location.length || 1, rest)));
      snippet += `${padding}${underline}\n`;
    }
  }

  return snippet.trimEnd();
}
