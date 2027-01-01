/**
 * Pipeline: Library import resolution and recursive loading
 *
 * Extracts library imports from program/library AST nodes, resolves their
 * relative paths to absolute URIs, reads and parses library files, and loads
 * libraries recursively with circular-dependency detection (Feature 032 US3).
 */

import { readFileSync } from 'node:fs';
import { Effect } from 'effect';
import type { AstNode, LangiumDocument, URI } from 'langium';
import type { ParseError, SourceLocation, ValidationError } from '../../errors/index.js';
import {
  isLibrary,
  isLibraryImport,
  type Library,
  type LibraryImport,
  type Program,
} from '../../generated/ast.js';
import { getSourceLocation } from '../transformers/source-location.js';
import { extractDocumentErrors } from './document-errors.js';
import { libraryPathKey, resolveLibraryPath } from './library-path.js';
import { getOrCreateServices } from './services.js';

/**
 * The library imports of a program or a library (Feature 032 US3: libraries can import libraries),
 * one per file: several statements can import from the same one. `path` is undefined in a partial
 * AST (`import { a } from`); the parse error is reported later, so such an import is left out.
 */
export function libraryImports(root: Program | Library): LibraryImport[] {
  const statements = isLibrary(root) ? (root.imports ?? []) : root.statements;
  const byPath = new Map<string, LibraryImport>();
  for (const statement of statements) {
    if (isLibraryImport(statement) && statement.path && !byPath.has(statement.path)) {
      byPath.set(statement.path, statement);
    }
  }
  return [...byPath.values()];
}

/**
 * T014: Load library file content
 *
 * Reads a library file from the file system and returns its content as a string.
 *
 * What goes wrong is reported at `site`, the import.
 */
export function loadLibraryFile(
  libraryUri: URI,
  site: SourceLocation
): Effect.Effect<string, ParseError> {
  return Effect.try({
    try: () => {
      const content = readFileSync(libraryUri.fsPath, 'utf-8');
      return content;
    },
    catch: error => {
      return {
        _tag: 'ParseError' as const,
        message: `Failed to load library file: ${(error as Error).message}`,
        location: site,
        hint: `Check that the file exists at: ${libraryUri.fsPath}`,
      };
    },
  });
}

/**
 * T015: Parse library document
 *
 * Parses library file content into a Langium document and validates it's a Library node.
 *
 * Returns Effect with typed errors:
 * - ParseError: Syntax errors in library file
 * - InvalidLibraryError: File is not a library (e.g., it's a Program)
 */
export function parseLibraryDocument(
  content: string,
  libraryUri: URI
): Effect.Effect<LangiumDocument, ParseError | ValidationError> {
  return Effect.gen(function* () {
    // Reuse the shared Langium services
    const services = getOrCreateServices();

    // Check if document already exists in workspace
    const existingDoc = services.shared.workspace.LangiumDocuments.getDocument(libraryUri);
    if (existingDoc) {
      // Remove cached document to force re-parse (handles library file edits)
      // This ensures we always get the latest file content
      services.shared.workspace.LangiumDocuments.deleteDocument(libraryUri);
    }

    // Parse library content
    const document = services.shared.workspace.LangiumDocumentFactory.fromString<Library>(
      content,
      libraryUri
    );

    // Build document (parse only, NO validation yet)
    // Feature 032 US3: Validation happens later after all nested libraries are loaded
    yield* Effect.tryPromise({
      try: async () => {
        await services.shared.workspace.DocumentBuilder.build([document], {
          validation: false,
        });

        // CRITICAL: Add document to workspace so it's accessible for cross-references
        // This ensures the scope provider can find actions from this library
        services.shared.workspace.LangiumDocuments.addDocument(document);

        return document;
      },
      catch: error => ({
        _tag: 'ParseError' as const,
        message: `Failed to parse library document: ${error instanceof Error ? error.message : String(error)}`,
        location: { line: 1, column: 1, length: 0 },
      }),
    });

    yield* checkLibraryDocument(document);
    return document;
  });
}

/** Fail with the first lexer, parser or validation error of a library, or when it is a program. */
export function checkLibraryDocument(
  document: LangiumDocument
): Effect.Effect<void, ParseError | ValidationError> {
  return Effect.gen(function* () {
    const libraryUri = document.uri;
    // Check for lexer / parser / semantic-validation errors. The library's file
    // goes on each location so it is not rendered against the main program.
    const libraryFile = libraryUri.scheme === 'file' ? libraryUri.fsPath : libraryUri.toString();
    yield* extractDocumentErrors(document, {
      file: libraryFile,
      lexerMessagePrefix: 'Lexer error in library: ',
      lexerHint: `In library file: ${libraryUri.fsPath}`,
      parserHint: `In library file: ${libraryUri.fsPath}`,
      diagnosticHint: `In library file: ${libraryUri.fsPath}`,
    });

    // Validate that parsed content is a Library, not a Program
    const root: AstNode = document.parseResult.value;
    if (!isLibrary(root)) {
      return yield* Effect.fail({
        _tag: 'ParseError' as const,
        message: `File is not a library (found ${root.$type} instead)`,
        location: { file: libraryFile, line: 1, column: 1, length: 0 },
        hint: `Library files must start with "library <name>". File: ${libraryUri.fsPath}`,
      });
    }
  });
}

/** Gives the document of a library that is imported at `site`. */
export type OpenLibrary = (
  libraryUri: URI,
  site: SourceLocation
) => Effect.Effect<LangiumDocument, ParseError | ValidationError>;

const openFromDisk: OpenLibrary = (libraryUri, site) =>
  loadLibraryFile(libraryUri, site).pipe(
    Effect.flatMap(content => parseLibraryDocument(content, libraryUri))
  );

/**
 * Feature 032 US3: Recursively load library and all its dependencies
 *
 * Loads a library file and all libraries it imports, with circular dependency detection.
 *
 * Algorithm:
 * 1. Check if library is already being loaded (circular dependency)
 * 2. Load the library file content
 * 3. Parse the library document
 * 4. Extract library imports from the library
 * 5. Recursively load each imported library
 * 6. Return all loaded library documents
 *
 * @param libraryUri - URI of library file to load
 * @param site - Where it is imported: a missing file and a cycle are reported there
 * @param open - Gives the document of a library (default: read and parse the file)
 * @param loadingStack - Libraries currently being loaded, keyed by
 *   {@link libraryPathKey} with the display path as value (for cycle detection)
 * @param loaded - Libraries already loaded in this compilation, keyed by
 *   {@link libraryPathKey}. A library reached twice (imported directly AND
 *   through another library, or by two libraries) is loaded once: re-parsing
 *   it would delete the document the first importer was linked against.
 * @returns Effect with array of all library documents (self + dependencies)
 */
export function loadLibraryRecursive(
  libraryUri: URI,
  site: SourceLocation,
  loaded: Map<string, LangiumDocument[]> = new Map(),
  open: OpenLibrary = openFromDisk,
  loadingStack: ReadonlyMap<string, string> = new Map()
): Effect.Effect<LangiumDocument[], ParseError | ValidationError> {
  return Effect.gen(function* () {
    const uriPath = libraryUri.fsPath;
    const key = libraryPathKey(libraryUri);

    // T029: Circular dependency detection, on the canonical key so routes
    // through `..` or differently-cased spellings cannot evade it
    if (loadingStack.has(key)) {
      return yield* Effect.fail({
        _tag: 'ParseError' as const,
        message: `Circular dependency detected: ${[...loadingStack.values(), uriPath].join(' → ')}`,
        location: site,
        hint: 'Remove circular import to break the cycle',
      });
    }

    // Already loaded in this compilation (diamond import): reuse it
    const alreadyLoaded = loaded.get(key);
    if (alreadyLoaded) return alreadyLoaded;

    const document = yield* open(libraryUri, site);
    const stack = new Map(loadingStack).set(key, uriPath);
    const documents: LangiumDocument[] = [document];
    for (const nested of libraryImports(document.parseResult.value as Library)) {
      documents.push(
        ...(yield* loadLibraryRecursive(
          resolveLibraryPath(libraryUri, nested.path),
          getSourceLocation(nested),
          loaded,
          open,
          stack
        ))
      );
    }

    loaded.set(key, documents);
    return documents;
  });
}
