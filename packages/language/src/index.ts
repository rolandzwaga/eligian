// Language core exports

// Re-export shared-utils error types for convenience (Feature 017 - Phase 2)
export type {
  FileNotFoundError,
  FileOperationError,
  PermissionError,
  ReadError,
  SecurityError,
} from '@eligian/shared-utils';
export {
  createFileNotFoundError,
  createPermissionError,
  createReadError,
  createSecurityError,
  isFileNotFoundError,
  isPermissionError,
  isReadError,
  isSecurityError,
} from '@eligian/shared-utils';
export { type CompiledProgram, checkProgramAccessibility } from './a11y/a11y-check.js';
export * from './a11y/a11y-codes.js';
// Asset loading exports (only for CLI use - minimal exports)
export { hasImports, loadProgramAssets } from './asset-loading/compiler-integration.js';
export {
  type ComputedAddress,
  type ConfigFile,
  type ConfigFileOrigin,
  configFiles,
  type MapConfigFile,
  mapConfigFiles,
} from './compiler/config-files.js';
// Compiler exports (all compiler functionality is now part of language package)
export * from './compiler/index.js';
export { type OperationList, operationLists } from './compiler/operation-lists.js';
export { isBuiltInOperation } from './compiler/operations/index.js';
export * from './css/css-addresses.js';
export * from './css/css-check-codes.js';
export { getCssImportPaths, isCssImport } from './css/css-import-paths.js';
export * from './css/css-parser.js';
export * from './css/css-registry.js';
// CSS service exports (Feature 017 - Phase 2)
export * from './css/css-service.js';
export * from './css/levenshtein.js';
export * from './css/selector-parser.js';
// LSP/Langium exports (only needed for extension language server)
export * from './eligian-module.js';
export * from './eligian-validator.js';
// Error type exports (Feature 018 - US3)
// All error types from unified namespace
// Old error locations have @deprecated warnings and re-export from here
// Migration complete - all old locations re-export from unified namespace
export * from './errors/index.js';
export {
  type EndableActionDefinition,
  type InlineEndableAction,
  isEndableActionDefinition,
  isInlineEndableAction,
  isProgram,
  type Program,
} from './generated/ast.js';
export { type RewriteHtmlAddress, rewriteHtmlAddresses } from './html/html-addresses.js';
// JSDoc exports (for template generation)
export { generateJSDocContent } from './jsdoc/jsdoc-template-generator.js';
// Labels exports (for label entry quick fix - Feature 041)
export {
  generateLocaleEntry,
  isSafeTranslationKey,
  mergeLocaleEntry,
  mergeLocaleEntryWithSkipped,
} from './labels/label-entry-generator.js';
export { type LocaleKeys, NO_LOCALE_KEYS, readLocaleKeys } from './locales/locales-file.js';
export { extractTranslationKeys } from './locales/translation-key-extractor.js';
// Eligius' configuration lint in the editor (the lint itself: @eligian/language/eligius-lint)
export * from './lsp/a11y-check-notifications.js';
// Shared asset notification base types (D7)
export * from './lsp/asset-notifications.js';
// Block-label detection (parse-free core + LSP request contract)
export * from './lsp/block-labels.js';
export * from './lsp/css-check-notifications.js';
// Idea #22: navigation between .eligian, CSS and the layout HTML
export {
  CSS_REFERENCE_LENSES_REQUEST,
  CSS_REFERENCES_REQUEST,
  type CssReferenceLens,
  type CssReferencesParams,
  cssReferenceLenses,
  cssReferences,
} from './lsp/css-navigation.js';
// CSS validation exports
export * from './lsp/css-notifications.js';
export * from './lsp/eligius-lint-notifications.js';
// Idea #15: format .eligian text headlessly (`eligian fmt`)
export {
  type FormatSourceOptions,
  type FormatSourceResult,
  formatSource,
} from './lsp/format-source.js';
// HTML validation exports
export * from './lsp/html-notifications.js';
// Locales validation exports (Feature 045: renamed from labels)
export * from './lsp/labels-notifications.js';
// Idea #20 phase 2: the timeline (Gantt) view
export * from './lsp/timeline-edit.js';
export * from './lsp/timeline-gantt.js';
// Idea #12: project starters for `eligian init` and 'Eligian: New Presentation…'
export {
  findStarter,
  packageNameFor,
  STARTER_ENTRY,
  STARTERS,
  type Starter,
  type StarterName,
  type StarterOptions,
  starterFiles,
} from './starters/starters.js';
export { extractLocaleMetadata } from './type-system-typir/utils/locale-metadata-extractor.js';
// AST helper exports (for language server)
export { isDefaultImport } from './utils/ast-helpers.js';
// AST navigation exports (for JSDoc generation)
export { findActionBelow } from './utils/ast-navigation.js';
export { messageText } from './utils/diagnostic-message.js';
// Path resolution utilities (shared import-path resolution - D4)
export {
  resolveImportPathToUri,
  resolveImportRelativePath,
  stripImportQuotes,
} from './utils/path-utils.js';
export { programFiles } from './utils/program-files.js';
// Spec 058 (FR-001a): the diagnostic code registry
export {
  DIAGNOSTIC_CODES,
  type DiagnosticCode,
  type DiagnosticCodeEntry,
  type DiagnosticSource,
  diagnosticCode,
  isDiagnosticCode,
} from './validators/codes.js';
export { validateLocalesJSON } from './validators/locale-import-validator.js';
// Idea #18: `eligian.validation.selectorNotInLayout` / `eligian check --selector-not-in-layout`
export {
  parseSelectorNotInLayout,
  type SelectorNotInLayout,
} from './validators/validation-settings.js';

// Re-export everything from AST except TimeExpression to avoid conflict
// Export AstTimeExpression explicitly to avoid conflict with compiler's TimeExpression
