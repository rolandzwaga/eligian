/**
 * Compiler Integration for Asset Loading
 *
 * This module provides integration points for connecting asset validation
 * to the compiler pipeline. It's designed to be used by external code
 * (CLI, LSP, etc.) that has access to source file paths.
 *
 * @module asset-loading/compiler-integration
 */

import { dirname, resolve } from 'node:path';
import { parseJsonFile } from '@eligian/shared-utils';
import type { ILocalesConfiguration } from 'eligius';
import type { AssetError, SourceLocation } from '../errors/index.js';
import {
  createCssImportError,
  createHtmlImportError,
  createLocalesImportError,
  createMediaImportError,
  createShaderImportError,
} from '../errors/index.js';
import type { Program } from '../generated/ast.js';
import { layoutForProgram } from '../html/layout-base.js';
import { inferAssetType } from '../utils/asset-type-inference.js';
import { isDefaultImport, isNamedImport } from '../utils/ast-helpers.js';
import { getImports } from '../utils/program-helpers.js';
import { validateLocalesJSON } from '../validators/locale-import-validator.js';
import { AssetValidationService } from './asset-validation-service.js';
import { CssValidator } from './css-validator.js';
import { HtmlValidator } from './html-validator.js';
import type { IAssetLoader } from './index.js';
import { MediaValidator } from './media-validator.js';
import { NodeAssetLoader } from './node-asset-loader.js';

/**
 * Asset loading result
 *
 * Contains loaded asset content and any validation errors.
 */
export interface AssetLoadingResult {
  /**
   * Loaded layout HTML (from 'layout' import), its addresses relative to the program, or
   * undefined if not present
   */
  layoutTemplate?: string;

  /**
   * CSS file paths (relative) from 'styles' and named CSS imports
   */
  cssFiles: string[];

  /**
   * Loaded locales JSON (from 'locales' import), or undefined if not present
   */
  locales?: ILocalesConfiguration;

  /**
   * Import map containing all loaded assets
   * - layout: HTML content
   * - styles: CSS content
   * - provider: Media file path
   * - locales: Locales JSON content
   * - named imports: Content or paths
   */
  importMap: Record<string, string>;

  /** Spec 060 FR-010: shader texts as read, keyed by the import's path string; present only when a shader loaded. */
  shaderTexts?: Record<string, string>;

  /**
   * Validation errors encountered during asset loading
   */
  errors: AssetError[];
}

/**
 * Import information extracted from AST
 */
interface ImportInfo {
  type: 'layout' | 'styles' | 'provider' | 'locales' | 'named';
  keyword?: 'layout' | 'styles' | 'provider' | 'locales';
  name?: string;
  path: string;
  assetType: 'html' | 'css' | 'media' | 'json' | 'shader';
  sourceLocation: SourceLocation;
}

/**
 * Create default asset validation service
 *
 * @returns Configured AssetValidationService with all validators
 */
export function createAssetValidationService(): AssetValidationService {
  return new AssetValidationService(
    new NodeAssetLoader(),
    new HtmlValidator(),
    new CssValidator(),
    new MediaValidator()
  );
}

/**
 * Build the discriminated-union member for an unexpected asset-load failure,
 * keyed on the import's inferred asset type so consumers can branch on `_tag`.
 */
function buildLoadError(importInfo: ImportInfo, absolutePath: string, message: string): AssetError {
  const params = {
    filePath: importInfo.path,
    absolutePath,
    location: importInfo.sourceLocation,
    message: `Failed to load asset: ${message}`,
    hint: 'Check file path and permissions',
  };

  switch (importInfo.assetType) {
    case 'html':
      return createHtmlImportError(params);
    case 'css':
      return createCssImportError(params);
    case 'json':
      return createLocalesImportError(params);
    case 'shader':
      return createShaderImportError(params);
    default:
      return createMediaImportError(params);
  }
}

/**
 * Load and validate assets from an Eligian program
 *
 * This function:
 * 1. Extracts import statements from the AST
 * 2. Resolves relative paths to absolute paths
 * 3. Loads and validates each asset
 * 4. Returns loaded content and any errors
 *
 * @param program - Parsed Langium AST
 * @param sourceFilePath - Absolute path to the source .eligian file
 * @param service - Optional AssetValidationService (creates default if not provided)
 * @param assetLoader - Optional IAssetLoader (creates NodeAssetLoader if not provided)
 * @returns Asset loading result with content and errors
 *
 * @example
 * ```typescript
 * const program = parseSource(source);
 * const result = loadProgramAssets(program, '/path/to/main.eligian');
 *
 * if (result.errors.length > 0) {
 *   // Handle validation errors
 *   for (const error of result.errors) {
 *     console.error(error.message);
 *   }
 * }
 *
 * // Use loaded assets in compilation
 * const config = {
 *   layoutTemplate: result.layoutTemplate,
 *   cssFiles: result.cssFiles,
 *   // ... rest of config
 * };
 * ```
 */
export function loadProgramAssets(
  program: Program,
  sourceFilePath: string,
  service?: AssetValidationService,
  assetLoader?: IAssetLoader
): AssetLoadingResult {
  // Create service if not provided
  const validationService = service || createAssetValidationService();

  // Initialize result
  const result: AssetLoadingResult = {
    layoutTemplate: undefined,
    cssFiles: [],
    locales: undefined,
    importMap: {},
    errors: [],
  };

  // Extract import information from AST
  const imports = extractImports(program, sourceFilePath);

  // Get source directory for resolving relative paths
  const sourceDir = dirname(sourceFilePath);
  const loader = assetLoader || new NodeAssetLoader();

  // Process each import
  for (const importInfo of imports) {
    try {
      // Resolve relative path to absolute
      const absolutePath = resolve(sourceDir, importInfo.path);

      // Validate asset
      const errors = validationService.validateAsset(
        importInfo.assetType,
        absolutePath,
        sourceFilePath,
        importInfo.path
      );

      // Collect errors
      result.errors.push(...errors);

      // If validation passed, load content
      if (errors.length === 0) {
        // B37: provider imports only need the relative path; reading the
        // (potentially large, binary) media file into memory as a UTF-8 string
        // is wasteful and the content is immediately discarded. The same applies
        // to named media imports (video/audio/image): only the path is recorded.
        if (importInfo.type === 'provider') {
          result.importMap.provider = importInfo.path;
        } else if (
          importInfo.type === 'named' &&
          importInfo.name &&
          importInfo.assetType === 'media'
        ) {
          result.importMap[importInfo.name] = importInfo.path;
        } else {
          const content = loader.loadFile(absolutePath);

          // Store based on import type
          if (importInfo.type === 'layout') {
            result.layoutTemplate = layoutForProgram(content, importInfo.path);
            result.importMap.layout = content;
          } else if (importInfo.type === 'styles') {
            // CSS paths stay relative
            result.cssFiles.push(importInfo.path);
            result.importMap.styles = content;
          } else if (importInfo.type === 'locales') {
            // B39: validate against the locales JSON schema (locale-code format,
            // required fields, minProperties) — not just JSON.parse — so that
            // structurally invalid-but-parseable files are rejected.
            const localeError = validateLocalesJSON(content, importInfo.path);
            if (localeError) {
              result.errors.push(
                createLocalesImportError({
                  filePath: importInfo.path,
                  absolutePath,
                  location: importInfo.sourceLocation,
                  message: localeError.message,
                  hint: localeError.hint,
                  ...(localeError.details ? { details: localeError.details } : {}),
                })
              );
            } else {
              // Schema validation guarantees this parses successfully.
              result.locales = parseJsonFile(content) as ILocalesConfiguration;
              result.importMap.locales = content;
            }
          } else if (importInfo.type === 'named' && importInfo.name) {
            // Named imports
            if (importInfo.assetType === 'css') {
              result.cssFiles.push(importInfo.path);
            }
            result.importMap[importInfo.name] = content;
            // Spec 060 C-6: keyed by path, so a default import cannot overwrite it
            if (importInfo.assetType === 'shader') {
              (result.shaderTexts ??= {})[importInfo.path] = content;
            }
          }
        }
      }
    } catch (error) {
      // Handle unexpected errors
      const errorMessage = error instanceof Error ? error.message : 'Unknown error';
      result.errors.push(
        buildLoadError(importInfo, resolve(sourceDir, importInfo.path), errorMessage)
      );
    }
  }

  return result;
}

/**
 * Infer asset type from import statement
 *
 * Uses a combination of:
 * 1. Explicit `as type` clause (if present)
 * 2. Default import keyword (layout → html, styles → css, provider → media)
 * 3. File extension inference (fallback)
 *
 * @param importStmt - Import statement AST node
 * @returns Inferred asset type
 */
function inferImportAssetType(
  importStmt: import('../generated/ast.js').ImportStatement
): 'html' | 'css' | 'media' | 'json' | 'shader' {
  // Default imports: infer from keyword
  if (isDefaultImport(importStmt)) {
    if (importStmt.type === 'layout') return 'html';
    if (importStmt.type === 'styles') return 'css';
    if (importStmt.type === 'provider') return 'media';
    if (importStmt.type === 'locales') return 'json';
  }

  // Named imports: use explicit type or infer from extension
  if (isNamedImport(importStmt)) {
    // Explicit type override
    if (importStmt.assetType) {
      return importStmt.assetType;
    }

    // Infer from file extension (D25: single source of truth shared with the
    // import validators, via the EXTENSION_MAP in asset-type-inference).
    const inferred = inferAssetType(importStmt.path);
    if (inferred) return inferred;
  }

  // Default to media (safest assumption for unknown)
  return 'media';
}

/**
 * Extract import information from Program AST
 *
 * Traverses the AST to collect all import statements with their metadata,
 * including path, type, and source location.
 *
 * @param program - Parsed Program AST
 * @param sourceFilePath - Source file path for error reporting
 * @returns Array of import information
 */
function extractImports(program: Program, sourceFilePath: string): ImportInfo[] {
  const imports: ImportInfo[] = [];
  const importStatements = getImports(program);

  for (const importStmt of importStatements) {
    // Get source location
    const sourceLocation: SourceLocation = {
      file: sourceFilePath,
      // Langium CST ranges are 0-based; SourceLocation is 1-indexed (matches
      // getSourceLocation in ast-transformer.ts). Add 1, defaulting to line/col 1
      // when no CST node is available.
      line: (importStmt.$cstNode?.range.start.line ?? 0) + 1,
      column: (importStmt.$cstNode?.range.start.character ?? 0) + 1,
    };

    // Process default imports (layout, styles, provider, locales)
    if (isDefaultImport(importStmt)) {
      const keyword = importStmt.type; // 'layout' | 'styles' | 'provider' | 'locales'
      const assetType = inferImportAssetType(importStmt);

      imports.push({
        type: keyword,
        keyword,
        path: importStmt.path,
        assetType,
        sourceLocation,
      });
    }
    // Process named imports
    else if (isNamedImport(importStmt)) {
      const assetType = inferImportAssetType(importStmt);

      imports.push({
        type: 'named',
        name: importStmt.name,
        path: importStmt.path,
        assetType,
        sourceLocation,
      });
    }
  }

  return imports;
}

/**
 * Check if a Program has any import statements
 *
 * @param program - Parsed Program AST
 * @returns true if program contains imports
 */
export function hasImports(program: Program): boolean {
  return getImports(program).length > 0;
}
