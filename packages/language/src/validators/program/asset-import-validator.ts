import * as fs from 'node:fs';
import * as path from 'node:path';
import type { ValidationAcceptor } from 'langium';
import { URI } from 'vscode-uri';
import { hasImports, loadProgramAssets } from '../../asset-loading/compiler-integration.js';
import type { AssetError } from '../../errors/index.js';
import type { Program } from '../../generated/ast.js';
import { readLocaleKeys } from '../../locales/locales-file.js';
import type { MissingLabelsFileData } from '../../types/code-actions.js';
import { isDefaultImport, isNamedImport } from '../../utils/ast-helpers.js';
import { formatValidationMessage } from '../../utils/error-builder.js';
import {
  resolveImportPathToUri,
  resolveImportRelativePath,
  stripImportQuotes,
} from '../../utils/path-utils.js';
import { getImports } from '../../utils/program-helpers.js';
import { BaseValidator } from '../base-validator.js';
import { type DiagnosticCode, diagnosticCode, MISSING_LABELS_FILE_CODE } from '../codes.js';
import { validateLocalesJSON } from '../locale-import-validator.js';

/** The diagnostic code of each asset error (total over `AssetError['_tag']`). */
const ASSET_ERROR_CODES: Record<AssetError['_tag'], DiagnosticCode> = {
  HtmlImportError: 'html-import-error',
  CssImportError: 'css-import-error',
  CssParseError: 'css-parse-error',
  MediaImportError: 'media-import-error',
  LocalesImportError: 'locales-import-error',
  ShaderImportError: 'shader-import-error',
};

/**
 * Asynchronously check whether a file exists, without throwing.
 *
 * B25: used in place of the synchronous `fs.existsSync` inside validation
 * checks so the LSP event loop is not blocked on disk access.
 */
async function fileExistsAsync(absolutePath: string): Promise<boolean> {
  try {
    await fs.promises.access(absolutePath);
    return true;
  } catch {
    return false;
  }
}

/**
 * URIs of synthetic documents that have no file on disk, so their relative asset
 * imports cannot be resolved:
 * - `file:///<n>.eligian` — Langium's `parseHelper` default document URI
 * - `file:///memory/<name>.eligian` — the in-memory namespace: `parseSource`'s
 *   default (`file:///memory/source-<n>.eligian`) and the test parity helpers
 *
 * The whole URI must match: a root-level numeric name, or a file directly inside
 * the root-level `/memory` directory. Previously any path containing `/memory/`
 * (e.g. `/home/u/memory/talk/main.eligian`) or any file named `<digits>.eligian`
 * (e.g. a real `chapters/01.eligian`) skipped asset validation, silently
 * dropping its assets.
 */
const SYNTHETIC_DOCUMENT_URI = /^file:\/\/\/(?:\d+|memory\/[^/]+)\.eligian$/;

/** True for the generated URI of a synthetic, in-memory document (see above). */
export function isSyntheticDocumentUri(uri: string): boolean {
  return SYNTHETIC_DOCUMENT_URI.test(uri);
}

/**
 * Program-level asset-import validations: file existence + HTML/CSS syntax,
 * CSS import registration, and locales import loading/validation.
 */
export class ProgramAssetImportValidator extends BaseValidator {
  /**
   * Feature 010: Asset Loading & Validation - LSP Integration
   *
   * Loads and validates all assets referenced in import statements.
   * Reports file existence, HTML syntax, and CSS syntax errors.
   *
   * Constitution Principle X: Compiler-First Validation
   * - Uses loadProgramAssets() from asset-loading module
   * - Langium validator is thin adapter
   */
  checkAssetLoading(program: Program, accept: ValidationAcceptor): void {
    // Skip if no imports
    if (!hasImports(program)) {
      return;
    }

    // Get source file path from document URI
    const filePath = program.$document?.uri?.fsPath;
    if (!filePath) {
      // No file path available (e.g., in-memory document during tests)
      // Skip asset validation for in-memory documents
      return;
    }

    // Validate that filePath is a valid absolute path
    if (typeof filePath !== 'string' || filePath.trim() === '') {
      // Invalid file path - skip validation
      return;
    }

    // Skip asset validation only for synthetic (never-on-disk) documents, matched
    // by their exact generated URI, never by a file-name or directory heuristic.
    if (isSyntheticDocumentUri(program.$document?.uri?.toString() ?? '')) {
      return;
    }

    try {
      // Load and validate assets
      const result = loadProgramAssets(program, filePath);

      // Report validation errors
      for (const error of result.errors) {
        // Find the import statement that caused this error
        const imports = getImports(program);
        const importStmt = imports.find(
          imp =>
            (isDefaultImport(imp) && imp.path === error.filePath) ||
            (isNamedImport(imp) && imp.path === error.filePath)
        );

        // checkLocalesImports reports what is wrong with the locales
        if (importStmt && isDefaultImport(importStmt) && importStmt.type === 'locales') continue;

        // A CSS syntax error of a `styles` import that is in the CSS registry is
        // reported by validateCSSFileErrors (checkCSSImports) at the same node;
        // report it here only when the registry does not have it, so it appears once.
        if (
          error._tag === 'CssParseError' &&
          importStmt &&
          isDefaultImport(importStmt) &&
          importStmt.type === 'styles' &&
          this.cssRegistryHasErrors(program, importStmt.path)
        ) {
          continue;
        }

        // Never swallow an asset error: if it cannot be tied to an import node,
        // report it on the program itself.
        if (importStmt) {
          accept('error', formatValidationMessage(error.message, error.hint), {
            node: importStmt,
            property: 'path',
            code: ASSET_ERROR_CODES[error._tag],
          });
        } else {
          accept('error', formatValidationMessage(error.message, error.hint), {
            node: program,
            code: ASSET_ERROR_CODES[error._tag],
          });
        }
      }
    } catch (_err) {
      // Catch any errors from asset loading to prevent extension crash
      // Errors during asset loading should not crash the LSP
      // console.error('[Asset Validator] Error loading assets:', _err);
    }
  }

  /** True when the CSS registry holds parse errors for the CSS file a `styles` import names. */
  private cssRegistryHasErrors(program: Program, importPath: string): boolean {
    const documentUri = program.$document?.uri?.toString();
    if (!this.services || !documentUri) return false;
    return this.services.css.CSSRegistry.hasErrors(resolveImportPathToUri(documentUri, importPath));
  }

  /**
   * Feature 013 - T016: Extract CSS imports and register with CSS registry
   * Feature 013 - T026: Validate CSS file errors
   *
   * This validator runs on every Program node and:
   * 1. Extracts all CSS import statements (DefaultImport with type='styles')
   * 2. Resolves CSS file paths relative to document URI
   * 3. Registers imports with CSSRegistryService for className validation
   * 4. Validates that imported CSS files don't have syntax errors (T026)
   *
   * Note: Actual CSS file parsing happens via LSP notifications (see main.ts)
   */
  checkCSSImports(program: Program, accept: ValidationAcceptor): void {
    if (!this.services) return;

    const documentUri = program.$document?.uri?.toString();
    if (!documentUri) return;

    // Register CSS imports using the helper method
    this.ensureCSSImportsRegistered(program, documentUri);

    // T026: Validate CSS file errors
    this.validateCSSFileErrors(program, accept);
  }

  /**
   * Feature 013 - T026 [US4]: Validate that imported CSS files don't have syntax errors
   *
   * For each imported CSS file, check if it has parse errors and report them at the
   * import statement location.
   *
   * @param program - AST Program node
   * @param accept - Validation acceptor for reporting errors
   */
  private validateCSSFileErrors(program: Program, accept: ValidationAcceptor): void {
    if (!this.services) return;

    const cssRegistry = this.services.css.CSSRegistry;
    const documentUri = program.$document?.uri?.toString();
    if (!documentUri) return;

    // Get all CSS imports for this document
    const cssImports = getImports(program)
      .filter(isDefaultImport)
      .filter(imp => imp.type === 'styles');

    for (const cssImport of cssImports) {
      if (!cssImport.path) {
        continue;
      }
      const cssPath = stripImportQuotes(cssImport.path); // Unquoted path for display

      // Resolve to absolute URI to match registry keys (D4: shared resolution)
      const cssFileUri = resolveImportPathToUri(documentUri, cssImport.path);

      // Check if CSS file has errors (using absolute URI)
      if (cssRegistry.hasErrors(cssFileUri)) {
        const errors = cssRegistry.getErrors(cssFileUri);

        // Report error at the import statement
        if (errors.length > 0) {
          const firstError = errors[0];
          const errorMessage = `CSS file '${cssPath}' has syntax errors (line ${firstError.line}, column ${firstError.column}): ${firstError.message}`;

          accept('error', errorMessage, {
            node: cssImport,
            property: 'path',
            data: {
              code: diagnosticCode('invalid_css_file'),
            },
          });
        }
      }
    }
  }

  /**
   * Feature 045: Extract and register locales imports
   *
   * Detects locales imports in the program, loads the locales JSON file,
   * extracts translation key metadata, and populates the locale registry.
   * This enables translation key validation in operation parameters.
   *
   * The one place that reports what is wrong with a locales file. It runs before the checks of the
   * calls and routes that use the keys: Langium goes from the root of the program down.
   *
   * @param program - AST Program node
   * @param accept - Validation acceptor for reporting errors
   */
  async checkLocalesImports(program: Program, accept: ValidationAcceptor): Promise<void> {
    if (!this.services) return;

    const documentUri = program.$document?.uri?.toString();
    if (!documentUri) return;

    // Find locales imports (type='locales')
    const localesImports = getImports(program)
      .filter(isDefaultImport)
      .filter(imp => imp.type === 'locales');

    // If no locales imports, return early
    if (localesImports.length === 0) {
      return;
    }

    // Feature 045: Validate that languages block exists when locales are imported
    if (!program.languages) {
      for (const localesImport of localesImports) {
        accept(
          'error',
          'Locales import requires a languages block to declare available languages.',
          {
            node: localesImport,
            code: diagnosticCode('locales-without-languages'),
          }
        );
      }
    }

    // Resolve locales file path
    const docDir = path.dirname(URI.parse(documentUri).fsPath);

    for (const localesImport of localesImports) {
      if (!localesImport.path) continue;

      const localesPath = stripImportQuotes(localesImport.path); // Unquoted path for display
      // D4: shared resolution (path.join handles ./, ., ../)
      const absolutePath = resolveImportRelativePath(localesImport.path, docDir);

      // Until the file can be used its keys are not known: nothing is said about the keys that
      // the program uses, for they may well be right.
      const labelRegistry = this.services.labels.LabelRegistry;
      const fileUri = URI.file(absolutePath).toString();
      labelRegistry.updateLabelsFile(fileUri, [], false);
      labelRegistry.registerImports(documentUri, fileUri);

      // B25: probe existence asynchronously so the LSP validation cycle never
      // blocks the event loop on synchronous disk I/O.
      const exists = await fileExistsAsync(absolutePath);

      // Check if locales file exists
      if (!exists) {
        // Extract language codes from languages block if present
        const languageCodes = program.languages?.entries?.map(entry => entry.code) || [];
        const hasLanguagesBlock = !!program.languages;

        // Create diagnostic data for code action
        const diagnosticData: MissingLabelsFileData = {
          importPath: localesPath,
          resolvedPath: absolutePath,
          hasLanguagesBlock,
          languageCodes,
        };

        // Report missing file with diagnostic code for quick fix
        accept('error', `Locales file not found: ${localesPath}`, {
          node: localesImport,
          code: MISSING_LABELS_FILE_CODE, // Reuse existing code for now
          data: diagnosticData,
        });
        continue;
      }

      const report = (message: string, hint?: string) =>
        accept('error', formatValidationMessage(message, hint), {
          node: localesImport,
          property: 'path',
          code: ASSET_ERROR_CODES.LocalesImportError,
        });
      try {
        const content = await fs.promises.readFile(absolutePath, 'utf-8');
        const fault = validateLocalesJSON(content, localesPath);
        if (fault) {
          report(fault.message, fault.hint);
          continue;
        }
        const { keys, complete, dottedNames } = readLocaleKeys(content, absolutePath);
        labelRegistry.updateLabelsFile(fileUri, keys, complete);
        const codes = new Set(keys.flatMap(({ languageCodes }) => languageCodes));
        for (const entry of program.languages?.entries ?? []) {
          if (!complete || codes.size === 0 || codes.has(entry.code)) continue;
          if (!this.services.validation.Settings.types) continue;
          accept(
            'warning',
            `'${localesPath}' has no texts in "${entry.code}", so that language shows those of another`,
            { node: entry, property: 'code', code: diagnosticCode('translation-missing') }
          );
        }
        if (dottedNames.length > 0) {
          const [name] = dottedNames;
          const more = dottedNames.length > 1 ? ` (and ${dottedNames.length - 1} more)` : '';
          accept(
            'warning',
            `'${name}'${more} in '${localesPath}' has a dot in its name, and a translation key is split at its dots, so the text is never found. Nest the names: { ${name
              .split('.')
              .map(part => JSON.stringify(part))
              .join(': { ')}: "…"${' }'.repeat(name.split('.').length)}`,
            { node: localesImport, property: 'path', code: diagnosticCode('locale-name-with-dot') }
          );
        }
      } catch (e) {
        report(`Failed to load asset: ${e instanceof Error ? e.message : String(e)}`);
      }
    }
  }
}
