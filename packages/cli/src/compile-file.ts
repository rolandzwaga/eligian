/**
 * Eligian Compiler - Library API
 *
 * Pure compilation function for programmatic use.
 * Does not call process.exit() or write to console.
 */

import * as fs from 'node:fs/promises';
import * as path from 'node:path';
import {
  type CompilerError,
  compileWithProgram,
  type EligianMap,
  type FormattedCompileError,
  formatCompileError,
  getProgramWarnings,
  type HostModule,
  hostModuleOf,
  type IEngineConfiguration,
  type Program,
} from '@eligian/language';
import { Cause, Effect, Exit, Option } from 'effect';

/**
 * Options for compiling an Eligian file
 */
export interface CompileOptions {
  /** Minify JSON output (no whitespace) */
  minify?: boolean;
  /** Enable optimization passes (default: true) */
  optimize?: boolean;
}

/**
 * A non-fatal diagnostic (warning / info / hint) reported for a successfully
 * compiled file. Only Error-severity diagnostics fail compilation.
 */
export interface CompileWarning {
  severity: 'warning' | 'info' | 'hint';
  message: string;
  /** Path of the file the diagnostic belongs to (as passed to compileFile) */
  file: string;
  /** 1-based line */
  line: number;
  /** 1-based column */
  column: number;
}

/**
 * Result of a successful compilation
 */
export interface CompileResult {
  /** The compiled Eligius configuration */
  config: IEngineConfiguration;
  /** JSON string representation */
  json: string;
  /** Idea #14: compiled JSON → source locations (written with `--eligian-map`) */
  map: EligianMap;
  /** Number of assets validated (if any imports) */
  assetCount: number;
  /** Non-fatal diagnostics (warnings / info / hints), in document order */
  warnings: CompileWarning[];
  /** Idea #24: the program's extensions module (absolute path) and its declared names */
  host?: HostModule;
  /** Spec 060 FR-010: the shader templates (`shader/<path>` → text); absent without shader imports */
  templates?: Readonly<Record<string, string>>;
  /** The parsed program the configuration was compiled from */
  readonly program: Program;
}

/**
 * Base class for compilation errors
 */
export class CompileError extends Error {
  constructor(
    message: string,
    public readonly phase: 'parse' | 'compile' | 'io',
    public readonly details?: unknown
  ) {
    super(message);
    this.name = 'CompileError';
  }
}

/**
 * Error thrown when parsing fails
 */
export class ParseError extends CompileError {
  constructor(
    message: string,
    public readonly formatted: readonly FormattedCompileError[]
  ) {
    super(message, 'parse', formatted);
    this.name = 'ParseError';
  }
}

/**
 * Error thrown when compilation fails
 */
export class CompilationError extends CompileError {
  constructor(
    message: string,
    public readonly formatted: readonly FormattedCompileError[]
  ) {
    super(message, 'compile', formatted);
    this.name = 'CompilationError';
  }
}

/**
 * Error thrown for I/O operations (file not found, permission denied, etc.)
 */
export class IOError extends CompileError {
  constructor(message: string, cause?: unknown) {
    super(message, 'io', cause);
    this.name = 'IOError';
  }
}

/**
 * Recover the underlying error from an Effect failure Cause.
 *
 * Prefers the typed failure (Cause.findErrorOption); for defects/interruptions it
 * falls back to Cause.squash, which surfaces the original thrown value. This
 * replaces a fragile JSON.stringify round-trip that relied on FiberFailure's
 * undocumented serialization and silently dropped defects.
 */
function causeToError<E>(cause: Cause.Cause<E>): E {
  return Option.getOrElse(Cause.findErrorOption(cause), () => Cause.squash(cause) as E);
}

/**
 * Compile an Eligian file to Eligius JSON configuration.
 *
 * This is a pure library function that:
 * - Does NOT call process.exit()
 * - Does NOT write to console
 * - Returns the result or throws typed errors
 * - Returns non-fatal diagnostics (warnings / info / hints) in `result.warnings`
 *
 * @param inputPath - Path to the .eligian file
 * @param options - Compilation options
 * @returns The compiled configuration and JSON string
 * @throws {ParseError} If the source cannot be parsed
 * @throws {CompilationError} If compilation fails
 * @throws {IOError} If file cannot be read
 *
 * @example
 * ```typescript
 * import { compileFile } from './compile-file.js';
 *
 * try {
 *   const result = await compileFile('my-timeline.eligian');
 *   console.log(result.json);
 * } catch (error) {
 *   if (error instanceof ParseError) {
 *     console.error('Parse failed:', error.formatted);
 *   }
 * }
 * ```
 */
export async function compileFile(
  inputPath: string,
  options: CompileOptions = {}
): Promise<CompileResult> {
  const { minify = false, optimize = true } = options;

  // Read source file
  let sourceCode: string;
  try {
    sourceCode = await fs.readFile(inputPath, 'utf-8');
  } catch (error) {
    const message = error instanceof Error ? error.message : String(error);
    throw new IOError(`Failed to read file '${inputPath}': ${message}`, error);
  }

  // Get absolute path for URI resolution
  const absoluteInputPath = path.resolve(inputPath);

  const exit = await Effect.runPromiseExit(
    compileWithProgram(sourceCode, { optimize, minify, sourceUri: absoluteInputPath })
  );
  if (Exit.isFailure(exit)) {
    const error = causeToError(exit.cause) as CompilerError;
    const formatted = [formatCompileError(error, sourceCode, absoluteInputPath)];
    if (error._tag === 'ParseError') {
      throw new ParseError('Failed to parse Eligian source', formatted);
    }
    throw new CompilationError(
      error._tag === 'ValidationError' ? 'Validation failed' : 'Compilation failed',
      formatted
    );
  }
  const { config, map, templates, program, assets } = exit.value;

  // Non-error diagnostics never fail the build; collect them for the caller.
  const warnings: CompileWarning[] = getProgramWarnings(program).map(w => ({
    severity: w.severity,
    message: w.message,
    file: inputPath,
    line: w.location.line,
    column: w.location.column,
  }));

  const assetCount = assets
    ? (assets.layoutTemplate ? 1 : 0) +
      assets.cssFiles.length +
      Object.keys(assets.importMap).length
    : 0;

  // Generate output JSON
  const json = minify ? JSON.stringify(config) : JSON.stringify(config, null, 2);

  const declared = hostModuleOf(program);
  const host = declared
    ? { ...declared, path: path.resolve(path.dirname(absoluteInputPath), declared.path) }
    : undefined;

  return {
    config,
    json,
    map: { ...map, source: absoluteInputPath },
    assetCount,
    warnings,
    ...(host ? { host } : {}),
    ...(templates ? { templates } : {}),
    program,
  };
}
