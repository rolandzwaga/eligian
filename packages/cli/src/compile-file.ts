/**
 * Eligian Compiler - Library API
 *
 * Pure compilation function for programmatic use.
 * Does not call process.exit() or write to console.
 */

import * as fs from 'node:fs/promises';
import * as path from 'node:path';
import {
  type AssetError as AssetValidationError,
  type CompilerError,
  compileWithMap,
  type EligianMap,
  formatErrors,
  getProgramWarnings,
  type HostModule,
  hasImports,
  hostModuleOf,
  type IEngineConfiguration,
  loadProgramAssets,
  type Program,
  parseSource,
} from '@eligian/language';
import { timelineNames } from '@eligian/language/mcp';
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
    public readonly phase: 'parse' | 'asset' | 'compile' | 'io',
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
    public readonly formatted: Array<{
      message: string;
      codeSnippet?: string;
      hint?: string;
    }>
  ) {
    super(message, 'parse', formatted);
    this.name = 'ParseError';
  }
}

/**
 * Error thrown when asset validation fails
 */
export class AssetError extends CompileError {
  constructor(
    message: string,
    public readonly errors: Array<{
      message: string;
      filePath: string;
      absolutePath: string;
      sourceLocation: { file: string; line: number; column: number };
      hint?: string;
      details?: string;
    }>
  ) {
    super(message, 'asset', errors);
    this.name = 'AssetError';
  }
}

/**
 * Adapt an asset-validation discriminated-union member ({@link AssetValidationError})
 * to the flat shape the CLI's {@link AssetError} class (and `printAssetErrors`)
 * consume. Centralizes all knowledge of the union's per-`_tag` shape so the CLI
 * error class and its formatter stay unchanged.
 */
function toCliAssetError(err: AssetValidationError): {
  message: string;
  filePath: string;
  absolutePath: string;
  sourceLocation: { file: string; line: number; column: number };
  hint?: string;
  details?: string;
} {
  // CssParseError carries its location as filePath + line/column (no separate
  // relative/absolute path or `location` object).
  if (err._tag === 'CssParseError') {
    return {
      message: err.message,
      filePath: err.filePath,
      absolutePath: err.absolutePath ?? err.filePath,
      sourceLocation: {
        file: err.absolutePath ?? err.filePath,
        line: err.line,
        column: err.column,
      },
      hint: err.hint,
      details: `Line ${err.line}, Column ${err.column}`,
    };
  }

  // Remaining members share FileImportErrorBase (filePath/absolutePath/location).
  let details: string | undefined;
  if (err._tag === 'LocalesImportError') {
    details = err.details;
  } else if (err._tag === 'HtmlImportError' && err.line !== undefined && err.column !== undefined) {
    details = `Line ${err.line}, Column ${err.column}`;
  }

  return {
    message: err.message,
    filePath: err.filePath,
    absolutePath: err.absolutePath,
    sourceLocation: {
      file: err.location.file ?? '',
      line: err.location.line,
      column: err.location.column,
    },
    hint: err.hint,
    details,
  };
}

/**
 * Error thrown when compilation fails
 */
export class CompilationError extends CompileError {
  constructor(
    message: string,
    public readonly formatted: Array<{
      message: string;
      codeSnippet?: string;
      hint?: string;
    }>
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
 * @throws {AssetError} If asset validation fails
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

  // Parse source to AST
  const parseExit = await Effect.runPromiseExit(parseSource(sourceCode, absoluteInputPath));
  if (Exit.isFailure(parseExit)) {
    const actualError = causeToError(parseExit.cause) as CompilerError;
    const formatted = formatErrors([actualError], sourceCode).map(err => ({
      message: err.message,
      codeSnippet: err.codeSnippet,
      hint: err.hint,
    }));
    // parseSource runs both parsing and Langium semantic validation. Surface
    // validation diagnostics as a CompilationError (not ParseError) so the error
    // category matches the message ("Validation Error", not "Parse failed").
    if (actualError._tag === 'ValidationError') {
      throw new CompilationError('Validation failed', formatted);
    }
    throw new ParseError('Failed to parse Eligian source', formatted);
  }
  const program: Program = parseExit.value;

  // Non-error diagnostics never fail the build; collect them for the caller.
  const warnings: CompileWarning[] = getProgramWarnings(program).map(w => ({
    severity: w.severity,
    message: w.message,
    file: inputPath,
    line: w.location.line,
    column: w.location.column,
  }));

  // Validate and load assets if imports exist
  let assetCount = 0;
  if (hasImports(program)) {
    const assetResult = loadProgramAssets(program, absoluteInputPath);

    if (assetResult.errors.length > 0) {
      throw new AssetError(
        `Asset validation failed with ${assetResult.errors.length} error(s)`,
        assetResult.errors.map(toCliAssetError)
      );
    }

    assetCount =
      (assetResult.layoutTemplate ? 1 : 0) +
      assetResult.cssFiles.length +
      Object.keys(assetResult.importMap).length;
  }

  // Run compiler pipeline
  const compileExit = await Effect.runPromiseExit(
    compileWithMap(sourceCode, {
      optimize,
      minify,
      sourceUri: absoluteInputPath,
    })
  );
  if (Exit.isFailure(compileExit)) {
    const actualError = causeToError(compileExit.cause) as CompilerError;
    const formatted = formatErrors([actualError], sourceCode);
    throw new CompilationError(
      'Compilation failed',
      formatted.map(err => ({
        message: err.message,
        codeSnippet: err.codeSnippet,
        hint: err.hint,
      }))
    );
  }
  const { config, map, templates } = compileExit.value;

  // Generate output JSON
  const json = minify ? JSON.stringify(config) : JSON.stringify(config, null, 2);

  const declared = hostModuleOf(program);
  const host = declared
    ? { ...declared, path: path.resolve(path.dirname(absoluteInputPath), declared.path) }
    : undefined;

  return {
    config,
    json,
    map: { ...map, source: absoluteInputPath, timelineNames: timelineNames(program) },
    assetCount,
    warnings,
    ...(host ? { host } : {}),
    ...(templates ? { templates } : {}),
    program,
  };
}
