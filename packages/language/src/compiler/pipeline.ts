/**
 * Pipeline: Main Compilation Orchestration
 *
 * This module wires together all compilation stages into a complete
 * DSL → Eligius JSON pipeline using Effect composition.
 *
 * Pipeline stages:
 * 1. Parse: DSL source → Langium AST
 * 2. Transform: AST → Eligius IR
 * 3. Type Check: Validate IR constraints
 * 4. Optimize: Apply optimization passes
 * 5. Emit: IR → Eligius JSON configuration
 *
 * Design:
 * - Pure functional pipeline using Effect.flatMap composition
 * - Typed errors at each stage
 * - Configurable via CompileOptions
 * - No side effects (parsing/file I/O handled externally)
 *
 * This file is the composition root: the parse / library-loading / service /
 * document-error concerns live in the sibling `pipeline/` directory and are
 * re-exported here so existing importers (and the `compiler/index.ts` barrel)
 * are unchanged.
 */

import { Effect } from 'effect';
import type { IEngineConfiguration } from 'eligius';
import {
  type AssetLoadingResult,
  loadProgramAssets,
} from '../asset-loading/compiler-integration.js';
import type {
  AssetError,
  EmitError,
  ParseError,
  TransformError,
  TypeError,
  ValidationError,
} from '../errors/index.js';
import { isLibrary, type Program } from '../generated/ast.js';
import { getImports } from '../utils/program-helpers.js';
import { transformAST } from './ast-transformer.js';
import { buildEligianMap, type EligianMap } from './eligian-map.js';
import { emitJSON } from './emitter.js';
import type { HostModule } from './operations/host-operations.js';
import { optimize } from './optimizer.js';
import { type DocumentWarning, extractDocumentWarnings } from './pipeline/document-errors.js';
import { parseSourceTracked, validateAST } from './pipeline/parser.js';
import { exclusively } from './pipeline/services.js';
import { getSourceLocation } from './transformers/source-location.js';
import { typeCheck } from './type-checker.js';
import type { SourceLocation } from './types/common.js';
import type { EligiusIR } from './types/eligius-ir.js';
import { ELIGIAN_VERSION, ELIGIUS_VERSION } from './version.js';

// Re-export the decomposed pipeline concerns so existing importers and the
// `compiler/index.ts` barrel keep their public surface unchanged.
export type { DocumentWarning } from './pipeline/document-errors.js';
export {
  libraryImports,
  loadLibraryFile,
  parseLibraryDocument,
} from './pipeline/library-loader.js';
export { resolveLibraryPath } from './pipeline/library-path.js';
export { parseSource, validateAST } from './pipeline/parser.js';

/**
 * Compilation options
 */
export interface CompileOptions {
  /**
   * Enable optimization passes (default: true)
   */
  optimize?: boolean;

  /**
   * Minify output JSON (default: false)
   */
  minify?: boolean;

  /**
   * Include source maps in output (default: false)
   * Note: Not yet implemented
   */
  sourcemap?: boolean;

  /**
   * Source file URI/path for resolving relative asset imports
   * Required for asset validation to resolve relative paths
   */
  sourceUri?: string;

  /**
   * Target Eligius version (default: '1.x')
   * Note: Currently only 1.x is supported
   */
  target?: string;
}

/**
 * Non-fatal diagnostics (warning / info / hint) of a program returned by
 * {@link parseSource}. Only Error-severity diagnostics abort compilation; these
 * are returned so callers (e.g. the CLI) can report them without failing.
 */
export const getProgramWarnings = (program: Program): ReadonlyArray<DocumentWarning> =>
  extractDocumentWarnings(program.$document);

/**
 * Turn the asset-loading errors of a program into the (single) ValidationError
 * compile() fails with: the first error's message, hint and import location,
 * plus a count of any further asset errors.
 *
 * Every asset error is located at the import statement whose path it names (the
 * asset validation service only fills in a placeholder 0:0 location, and a
 * CssParseError's line/column are in the CSS file). The location carries no
 * `file`: imports are always in the main program, and main-program locations
 * carry no `file` (see getSourceLocation), so the error reporter renders the
 * snippet against the main source.
 */
const assetErrorToValidationError = (
  errors: ReadonlyArray<AssetError>,
  program: Program
): ValidationError => {
  const [first] = errors;
  const more = errors.length - 1;
  const suffix = more > 0 ? ` (and ${more} more asset error${more === 1 ? '' : 's'})` : '';

  const baseMessage =
    first._tag === 'CssParseError'
      ? `CSS file '${first.filePath}' has syntax errors (line ${first.line}, column ${first.column}): ${first.message}`
      : first.message;

  const importStmt = getImports(program).find(imp => imp.path === first.filePath);
  let location: SourceLocation;
  if (importStmt) {
    const { line, column, length } = getSourceLocation(importStmt);
    location = { line, column, length };
  } else if (first._tag !== 'CssParseError' && first.location.line >= 1) {
    location = {
      line: first.location.line,
      column: Math.max(1, first.location.column),
      length: first.location.length ?? 0,
    };
  } else {
    location = { line: 1, column: 1, length: 0 };
  }

  return {
    _tag: 'ValidationError' as const,
    kind: 'SemanticValidation' as const,
    message: `${baseMessage}${suffix}`,
    location,
    ...(first.hint ? { hint: first.hint } : {}),
  };
};

/**
 * Union of all possible compilation errors
 */
export type CompileError = ParseError | ValidationError | TransformError | TypeError | EmitError;

/** An IR, the program it comes from, and the assets of that program */
interface LoadedIR {
  readonly ir: EligiusIR;
  readonly program: Program;
  readonly assets: AssetLoadingResult | undefined;
}

/**
 * Shared front end of compile() and compileToIR(): parse, reject library files,
 * validate, load assets when a `sourceUri` is provided, and transform to IR.
 * Keeping this in one place guarantees both entry points see identical programs
 * and assets.
 *
 * The workspace documents loaded for the program (main + libraries) are released
 * as soon as the transform is done, on success and failure alike, so repeated
 * compiles in one long-lived process do not accumulate documents in the shared
 * Langium index. Compiles that overlap wait for each other ({@link exclusively}).
 */
const sourceToIR = (
  source: string,
  options: CompileOptions
): Effect.Effect<LoadedIR, ParseError | ValidationError | TransformError> =>
  exclusively(
    Effect.acquireUseRelease(
      parseSourceTracked(source, options.sourceUri),
      ({ program }) =>
        Effect.gen(function* () {
          const loaded = yield* loadProgram(program, options);
          return { ...loaded, ir: yield* transformAST(loaded.program, loaded.assets) };
        }),
      ({ release }) => Effect.sync(release)
    )
  );

/**
 * Library-file rejection, validation and asset loading for an already parsed program.
 */
const loadProgram = (
  program: Program,
  options: CompileOptions
): Effect.Effect<
  { program: Program; assets: AssetLoadingResult | undefined },
  ParseError | ValidationError
> =>
  Effect.gen(function* () {
    // Check if user tried to compile a library file directly
    if (isLibrary(program as any)) {
      return yield* Effect.fail({
        _tag: 'ParseError' as const,
        message: 'Cannot compile library files directly',
        location: { line: 1, column: 1, length: 0 },
        hint: 'Library files must be imported by a main program. Create a .eligian file with an "import" statement to use this library.',
      });
    }

    // T077: Validate AST (no-op, done during parsing - libraries already loaded in parseSource)
    const validatedProgram = yield* validateAST(program);

    // Load assets (layout HTML, CSS files, media) if sourceUri is provided
    let assets: AssetLoadingResult | undefined;
    if (options.sourceUri) {
      assets = loadProgramAssets(validatedProgram, options.sourceUri);
      // Never compile with assets silently dropped (missing layout, invalid
      // locales, broken HTML/CSS, ...). The IDE validator reports these too, but
      // compile() must not depend on it having run or on it matching each error
      // to an import node.
      if (assets.errors.length > 0) {
        return yield* Effect.fail(assetErrorToValidationError(assets.errors, validatedProgram));
      }
    }

    return { program: validatedProgram, assets };
  });

/**
 * T078: Main compilation pipeline
 *
 * Composes all stages into a complete DSL → JSON pipeline:
 * source → parse → validate → transform → typecheck → optimize → emit → JSON
 */
export const compile = (
  source: string,
  options: CompileOptions = {}
): Effect.Effect<IEngineConfiguration, CompileError> =>
  Effect.gen(function* () {
    // T076 + T050-T059: Parse, validate, load assets, transform AST to IR
    const { ir } = yield* sourceToIR(source, options);

    // T060-T064: Type check IR
    const typedIR = yield* typeCheck(ir);

    // T065-T069: Optimize IR (if enabled)
    const optimizedIR = options.optimize !== false ? yield* optimize(typedIR) : typedIR;

    // T070-T075: Emit JSON configuration
    const config = yield* emitJSON(optimizedIR);

    return config;
  });

/** A configuration and where it comes from */
export interface CompiledWithMap {
  config: IEngineConfiguration;
  map: EligianMap;
  /** Idea #24: the extensions module, for the preview and the bundler */
  host?: HostModule;
  /** Spec 060 FR-010: the shader templates (`shader/<path>` → text); absent without shader imports or a source path */
  templates?: Readonly<Record<string, string>>;
}

/** The stages after the transformation, for every result with a map. */
const emitWithMap = (
  ir: EligiusIR,
  options: CompileOptions = {}
): Effect.Effect<CompiledWithMap, TypeError | EmitError> =>
  Effect.gen(function* () {
    const typed = yield* typeCheck(ir);
    const optimized = options.optimize === false ? typed : yield* optimize(typed);
    return {
      config: yield* emitJSON(optimized),
      map: buildEligianMap(optimized),
      ...(optimized.host ? { host: optimized.host } : {}),
      ...(optimized.templates ? { templates: optimized.templates } : {}),
    };
  });

/**
 * Idea #14: compile() plus the Eligian map (compiled JSON → .eligian source),
 * for tools that report runtime errors or follow the playhead (the preview,
 * `eligian --eligian-map`).
 */
export const compileWithMap = (
  source: string,
  options: CompileOptions = {}
): Effect.Effect<CompiledWithMap, CompileError> =>
  sourceToIR(source, options).pipe(Effect.flatMap(({ ir }) => emitWithMap(ir, options)));

/**
 * compileWithMap() with the program itself and its assets, from one parse, for the command line.
 * The warnings of the program are {@link getProgramWarnings}.
 */
export const compileWithProgram = (
  source: string,
  options: CompileOptions = {}
): Effect.Effect<CompiledWithMap & Omit<LoadedIR, 'ir'>, CompileError> =>
  Effect.gen(function* () {
    const { ir, program, assets } = yield* sourceToIR(source, options);
    return { ...(yield* emitWithMap(ir, options)), program, assets };
  });

/**
 * compileWithMap() for a program that is already parsed and linked, e.g. a
 * document of the language server, which lints it with Eligius' lint: no
 * parse and no workspace of its own. The libraries it imports must be in the
 * program's workspace (the language server loads them). Assets are loaded
 * from `sourcePath` (the file path of the program).
 */
export const compileProgramWithMap = (
  program: Program,
  sourcePath: string
): Effect.Effect<CompiledWithMap, CompileError> =>
  Effect.gen(function* () {
    const loaded = yield* loadProgram(program, { sourceUri: sourcePath });
    return yield* emitWithMap(yield* transformAST(loaded.program, loaded.assets));
  });

/**
 * {@link compileProgramWithMap}, run synchronously (every compiler stage is
 * synchronous), for callers outside Effect such as the language server:
 * undefined when the program does not compile.
 */
export const tryCompileProgramWithMap = (
  program: Program,
  sourcePath: string
): CompiledWithMap | undefined => {
  const exit = Effect.runSyncExit(compileProgramWithMap(program, sourcePath));
  return exit._tag === 'Success' ? exit.value : undefined;
};

/**
 * T080: Compile from string
 *
 * Alias for compile() for API consistency.
 */
export const compileString = (
  source: string,
  options: CompileOptions = {}
): Effect.Effect<IEngineConfiguration, CompileError> => compile(source, options);

/**
 * T081: Compile to JSON string
 *
 * Helper that compiles and serializes to JSON string.
 */
export const compileToJSON = (
  source: string,
  options: CompileOptions = {}
): Effect.Effect<string, CompileError> =>
  Effect.gen(function* () {
    const config = yield* compile(source, options);

    // Serialize to JSON (minified or pretty)
    const json = options.minify ? JSON.stringify(config) : JSON.stringify(config, null, 2);

    return json;
  });

/**
 * T082: Get intermediate IR (for debugging/tooling)
 *
 * Runs pipeline up to optimization and returns IR instead of JSON.
 * Useful for compiler debugging and IDE tooling.
 */
export const compileToIR = (
  source: string,
  options: CompileOptions = {}
): Effect.Effect<EligiusIR, ParseError | ValidationError | TransformError | TypeError> =>
  Effect.gen(function* () {
    // Same front end as compile(): sourceUri-aware parsing, library-file
    // rejection, and asset loading
    const { ir } = yield* sourceToIR(source, options);

    // Type check IR
    const typedIR = yield* typeCheck(ir);

    // Optimize IR (if enabled)
    const optimizedIR = options.optimize !== false ? yield* optimize(typedIR) : typedIR;

    return optimizedIR;
  });

/**
 * T083: Version information
 *
 * Returns compiler version and supported Eligius versions.
 */
export const getCompilerVersion = (): { compiler: string; eligius: string } => ({
  compiler: ELIGIAN_VERSION,
  eligius: ELIGIUS_VERSION,
});

/**
 * T084: Compile with default options
 *
 * Convenience export for common use case.
 */
export const compileWithDefaults = (source: string) =>
  compile(source, { optimize: true, minify: false });

/**
 * T085: Export all pipeline functions
 *
 * Re-export all compilation functions for external use.
 */
export { emitJSON, optimize, transformAST, typeCheck };
