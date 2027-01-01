/**
 * Eligius DSL Compiler
 *
 * Entry point for the @eligian/compiler package.
 * Provides programmatic API for compiling Eligius DSL to JSON.
 *
 * @packageDocumentation
 */

import { ELIGIAN_VERSION } from './version.js';

// Error formatting exports
export {
  type CompileDiagnostic,
  compileDiagnostic,
  type FormattedCompileError,
  formatCompileError,
} from './compile-diagnostic.js';
// Idea #14: compiled JSON → .eligian source (runtime errors, live playhead)
export {
  activeTimelineActions,
  buildEligianMap,
  type EligianMap,
  type EligianMapAction,
  type EligianMapMark,
  type EligianMapOperation,
  type EligianMapRoute,
  type EngineErrorCandidate,
  type EngineErrorInfo,
  type InitFailureInfo,
  type LocatedEngineError,
  locateConfigPath,
  locateEngineError,
  locateInitFailure,
  locateOperationPath,
  type OperationPathQuery,
} from './eligian-map.js';
export { formatErrors } from './error-reporter.js';
// Operation registry exports
export {
  type ConstantValue,
  type DependencyInfo,
  findOperationsWithDependency,
  findOperationsWithOutput,
  getAllOperationNames,
  getAllOperations,
  getDefaultConstantValue,
  getOperationSignature,
  getOperationsByCategory,
  hasOperation,
  isConstantValueArray,
  isParameterTypeArray,
  OPERATION_REGISTRY,
  type OperationParameter,
  type OperationRegistry,
  type OperationSignature,
  type OutputInfo,
  type ParameterType,
  searchOperations,
  suggestSimilarOperations,
  validateRegistry,
} from './operations/index.js';
// Operation parameter mapping exports
// BUG-001 FIX (T323): resolvePropertyChain removed - no longer needed
export {
  type MappingError,
  type MappingResult,
  mapParameters,
  mapPositionalToNamed,
  wrapParameters,
} from './operations/mapper.js';
// Operation validation exports (renamed to avoid conflict with ValidationError from types)
export {
  type MissingDependencyError,
  type ParameterCountError,
  type UnknownOperationError,
  type ValidationError as OperationValidationErrorBase,
  type ValidationResult,
  validateOperation,
  validateOperationExists,
  validateParameterCount,
  validateParameterTypes,
} from './operations/validator.js';
// Spec 058 phase 2 (A1): workspace helpers on the root singleton (`eligian_project`)
export {
  type CheckDiagnostic,
  type CheckDiagnosticData,
  type CheckFileResult,
  type CheckOptions,
  type CheckSeverity,
  checkFiles,
  type LoadedDocuments,
  type QuickFix,
  withLoadedDocuments,
} from './pipeline/check.js';
export {
  parseSourceTracked,
  releaseWorkspaceDocuments,
  type TrackedParse,
} from './pipeline/parser.js';
export { getOrCreateServices, resetServices } from './pipeline/services.js';
// Compilation pipeline exports
export {
  type CompileError,
  type CompileOptions,
  compile,
  compileProgramWithMap,
  compileString,
  compileToIR,
  compileToJSON,
  compileWithDefaults,
  compileWithMap,
  compileWithProgram,
  type DocumentWarning,
  emitJSON,
  getCompilerVersion,
  getProgramWarnings,
  optimize,
  parseSource,
  transformAST,
  tryCompileProgramWithMap,
  typeCheck,
  validateAST,
} from './pipeline.js';
// Utility functions
export {
  createSourceLocation,
  formatSourceLocation,
} from './types/common.js';
// Type exports
export type {
  // Our IR types
  EligiusIR,
  IActionConfiguration,
  IDuration,
  IEndableActionConfiguration,
  // Eligius types (from eligius package)
  IEngineConfiguration,
  IEventActionConfiguration,
  IOperationConfiguration,
  IResolvedEngineConfiguration,
  ITimelineActionConfiguration,
  ITimelineConfiguration,
  JsonObject,
  JsonValue,
  TimelineTypes,
} from './types/index.js';
// Spec 058 Phase 3 (FR-040): operation provenance
export { OPERATION_ORIGINS, type OperationOrigin } from './types/operation-origin.js';

/**
 * Compiler version
 */
export const VERSION: string = ELIGIAN_VERSION;

// Idea #24: host operations, controllers and functions (extensions import)
export {
  controllerMetadata,
  type HostModule,
  hostModuleOf,
  hostOperations,
  isKnownController,
} from './operations/host-operations.js';
