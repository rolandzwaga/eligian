/**
 * Pipeline: Source parsing
 *
 * Parses DSL source into a Langium AST, loading imported libraries and CSS
 * files into the shared services before validation so the compiler and IDE
 * produce identical results. Also exposes the (no-op) AST semantic-validation
 * stage that exists for pipeline completeness.
 */

import { readFileSync } from 'node:fs';
import * as path from 'node:path';
import { Effect } from 'effect';
import { AstUtils, type LangiumDocument, URI } from 'langium';
import { getCssImportPaths } from '../../css/css-import-paths.js';
import { createEmptyCSSMetadata, parseCSS } from '../../css/css-parser.js';
import type { ParseError, ValidationError } from '../../errors/index.js';
import { isLibrary, type Program } from '../../generated/ast.js';
import { resolveImportRelativePath } from '../../utils/path-utils.js';
import { getSourceLocation } from '../transformers/source-location.js';
import { extractDocumentErrors } from './document-errors.js';
import { checkLibraryDocument, libraryImports, loadLibraryRecursive } from './library-loader.js';
import { resolveLibraryPath } from './library-path.js';
import { exclusively, getOrCreateServices } from './services.js';

/**
 * Document counter for generating unique URIs
 *
 * Each parse call needs a unique URI to avoid conflicts in Langium's
 * document manager. We use a counter to ensure uniqueness.
 */
let documentCounter = 0;

/**
 * Converts a document location to a Langium URI.
 *
 * Callers pass either a URI string (`file:///...`, `memory:...`) or a plain
 * filesystem path: the CLI and the VS Code extension pass `fsPath`s such as
 * `C:\proj\a.eligian`. `URI.parse` would read the drive letter `C` as the URI
 * scheme and drop it from `fsPath`, so every relative import would then
 * resolve against the process's current drive. Filesystem paths (Windows
 * drive-letter paths, or anything without a `scheme:` prefix of 2+ chars) are
 * therefore converted with `URI.file`.
 */
export function toDocumentUri(location: string): URI {
  const isWindowsDrivePath = /^[a-zA-Z]:([\\/]|$)/.test(location);
  const hasScheme = /^[a-zA-Z][a-zA-Z0-9+.-]+:/.test(location);
  return isWindowsDrivePath || !hasScheme ? URI.file(location) : URI.parse(location);
}

/**
 * T076: Parse DSL source → Langium AST
 *
 * Uses Langium parser to convert source string to AST.
 * Returns ParseError if syntax is invalid.
 *
 * Note: Reuses a shared Langium service instance for better performance
 * and to prevent memory exhaustion during testing. Each parse gets a unique
 * URI to avoid document conflicts. The main document is removed from the shared
 * workspace and index once parsing finishes, so a long-running host does not
 * accumulate one document per call. Library documents stay loaded: the
 * transformer reads them from the workspace. They are keyed by URI and replaced
 * on every reload, so they are bounded by the number of distinct library files.
 * The compile pipeline uses {@link parseSourceTracked} to release them too, once
 * the compilation is done. The returned AST stays fully linked and usable.
 */
export const parseSource = (
  source: string,
  uri?: string
): Effect.Effect<Program, ParseError | ValidationError> =>
  exclusively(
    parseSourceTracked(source, uri).pipe(
      Effect.map(({ program, releaseMain }) => {
        releaseMain();
        return program;
      })
    )
  );

/**
 * A parsed program together with the means to release the workspace documents
 * that were loaded for it.
 */
export interface TrackedParse {
  readonly program: Program;
  /** Remove the main document from the workspace/index */
  readonly releaseMain: () => void;
  /** Remove the main document and every library document loaded for it */
  readonly release: () => void;
}

/** Workspace documents loaded by one parse, split so they can be released separately. */
interface TouchedDocuments {
  readonly main: Map<string, URI>;
  readonly libraries: Map<string, URI>;
}

/**
 * Like {@link parseSource}, but keeps the main and library documents in the
 * workspace until the caller invokes `release()` (the transformer needs the
 * libraries). On a failed parse everything is released automatically. The caller
 * holds the workspace meanwhile (`exclusively`).
 */
export const parseSourceTracked = (
  source: string,
  uri?: string
): Effect.Effect<TrackedParse, ParseError | ValidationError> =>
  Effect.suspend(() => {
    const touched: TouchedDocuments = { main: new Map(), libraries: new Map() };
    const release = () => {
      releaseDocuments(touched.main);
      releaseDocuments(touched.libraries);
    };
    return parseSourceInner(source, uri, touched).pipe(
      Effect.onError(() => Effect.sync(release)),
      Effect.map(program => ({
        program,
        releaseMain: () => releaseDocuments(touched.main),
        release,
      }))
    );
  });

/**
 * Resolve every cross-reference in the given documents. References link lazily
 * (on first `.ref` access) through the shared index, so this must run before
 * the documents are released: a reference first touched afterwards (by the
 * transformer) would no longer find library actions and fail to resolve.
 */
export function resolveAllReferences(documents: Iterable<LangiumDocument>): void {
  for (const document of documents) {
    for (const node of AstUtils.streamAst(document.parseResult.value)) {
      for (const reference of AstUtils.streamReferences(node)) {
        const resolved = reference.reference;
        void ('items' in resolved ? resolved.items : resolved.ref);
      }
    }
  }
}

/**
 * Remove documents from the shared workspace: drops them from the index (so
 * they stop being visible to scoping) and from the LangiumDocuments map.
 */
function releaseDocuments(documents: Map<string, URI>): void {
  const services = getOrCreateServices();
  const { IndexManager, LangiumDocuments } = services.shared.workspace;
  for (const documentUri of documents.values()) {
    IndexManager.remove(documentUri);
    if (LangiumDocuments.hasDocument(documentUri)) {
      LangiumDocuments.deleteDocument(documentUri);
    }
  }
}

const parseSourceInner = (
  source: string,
  uri: string | undefined,
  touched: TouchedDocuments
): Effect.Effect<Program, ParseError | ValidationError> =>
  Effect.gen(function* () {
    // Generate unique URI if not provided
    const documentUri = toDocumentUri(uri ?? `file:///memory/source-${documentCounter++}.eligian`);
    // Registry key: must match the `document.uri.toString()` the validators use
    const uriString = documentUri.toString();
    touched.main.set(uriString, documentUri);

    // T017: Load library files BEFORE parsing/validation if URI is provided
    // This ensures libraries are in the workspace when scope provider runs
    let mainDocument: LangiumDocument<Program> | undefined;
    const libraryDocuments: LangiumDocument[] = [];
    if (uri) {
      // Pre-parse to extract library imports, then load all documents
      const services = getOrCreateServices();

      // Create main document
      mainDocument = yield* Effect.sync(() =>
        services.shared.workspace.LangiumDocumentFactory.fromString<Program>(source, documentUri)
      );

      // Quick parse to extract imports (no linking/validation yet)
      yield* Effect.promise(() =>
        services.shared.workspace.DocumentBuilder.build([mainDocument!], {
          validation: false,
        })
      );

      const tempProgram = mainDocument.parseResult.value;

      // Check if user tried to compile a library file directly
      if (isLibrary(tempProgram as any)) {
        return yield* Effect.fail({
          _tag: 'ParseError' as const,
          message: 'Cannot compile library files directly',
          location: { line: 1, column: 1, length: 0 },
          hint: 'Library files must be imported by a main program. Create a .eligian file with an "import" statement to use this library.',
        });
      }

      // Feature 032 US3: Load each library recursively (including nested dependencies).
      // Shared across imports so a library reached twice is loaded once.
      const loadedLibraries = new Map<string, LangiumDocument[]>();
      const trackLibraries = (docs: Iterable<LangiumDocument>) => {
        for (const libDoc of docs) {
          touched.libraries.set(libDoc.uri.toString(), libDoc.uri);
        }
      };
      for (const libraryImport of libraryImports(tempProgram)) {
        // Recursively load library and all its dependencies with cycle detection
        const nestedLibraries = yield* loadLibraryRecursive(
          resolveLibraryPath(documentUri, libraryImport.path),
          getSourceLocation(libraryImport),
          loadedLibraries
        );

        trackLibraries(nestedLibraries);
        // Add all nested libraries to the collection (avoiding duplicates)
        for (const libDoc of nestedLibraries) {
          if (!libraryDocuments.some(doc => doc.uri.toString() === libDoc.uri.toString())) {
            libraryDocuments.push(libDoc);
          }
        }
      }

      // CRITICAL: Reset all documents to Parsed state before final build
      // Why: We already built them once to extract their imports (reached state 5)
      // Now we need to re-link them with their libraries available, so reset to Parsed
      // This forces them to go through IndexedContent → Linked again
      for (const document of [mainDocument, ...libraryDocuments]) {
        services.shared.workspace.DocumentBuilder.resetToState(document, 1); // DocumentState.Parsed
      }

      // CRITICAL: Build ALL documents together in ONE call
      // This ensures proper linking order:
      // 1. All docs reach IndexedContent (exports visible)
      // 2. Then all docs reach Linked (imports resolved)
      // Without this, main doc tries to link before libraries are indexed
      yield* Effect.promise(() =>
        services.shared.workspace.DocumentBuilder.build([mainDocument!, ...libraryDocuments], {
          validation: false,
        })
      );
    }

    // Wrap Langium parsing in Effect.tryPromise
    const result = yield* Effect.tryPromise({
      try: async () => {
        // Reuse shared Langium services (singleton pattern)
        const services = getOrCreateServices();

        // EXPLICIT STATE RESET: Clear the CSS and label registries for this document before parsing
        // Why: Singleton service retains state between compilations (state pollution)
        // Effect: Ensures each compilation is independent and deterministic
        if (uri) {
          services.Eligian.css.CSSRegistry.clearDocument(uriString);
          services.Eligian.labels.LabelRegistry.clearDocument(uriString);
        }

        // Reuse main document if libraries were loaded, otherwise create new one
        const document =
          mainDocument ||
          services.shared.workspace.LangiumDocumentFactory.fromString<Program>(source, documentUri);

        // Build document (will be a no-op if already built from library loading)
        await services.shared.workspace.DocumentBuilder.build([document], {
          validation: false,
        });

        // CRITICAL: CSS files MUST be loaded BEFORE validateDocument() call
        // Why: Validators (e.g., CSS class validation) require CSS registry to be populated
        // Order: parse → load CSS → validate (no race condition, synchronous execution)
        // This synchronous ordering ensures IDE and compiler validation produce identical results
        // Accept both file:// URIs and absolute file paths

        const cssRegistry = services.Eligian.css.CSSRegistry;

        // For test documents (no URI provided), CSS imports are automatically registered
        // by ensureCSSImportsRegistered in the validator, which resolves "./styles.css"
        // to "file:///memory/styles.css" based on the document's directory.
        // No manual registration needed here.

        if (uri) {
          loadCssImports(document, cssRegistry);
        }

        // Now run validation with CSS loaded
        document.diagnostics =
          await services.Eligian.validation.DocumentValidator.validateDocument(document);
        for (const library of libraryDocuments) {
          library.diagnostics =
            await services.Eligian.validation.DocumentValidator.validateDocument(library);
        }

        return document;
      },
      catch: error => ({
        _tag: 'ParseError' as const,
        message: error instanceof Error ? error.message : String(error),
        location: { line: 1, column: 1, length: 0 },
      }),
    });

    const document = result;

    // Pin all references while the libraries are still in the shared index
    resolveAllReferences([document, ...libraryDocuments]);

    // Check for lexer / parser / semantic-validation errors
    yield* extractDocumentErrors(document, {
      lexerMessagePrefix: 'Lexer error: ',
    });
    yield* Effect.forEach(libraryDocuments, checkLibraryDocument, { discard: true });

    // Return parsed AST
    return document.parseResult.value;
  });

/**
 * Parse the CSS files a document imports (`styles` default imports and named
 * CSS imports) into the CSS registry and register the document→CSS mapping.
 * Must run before validation: the CSS class/selector validators read the
 * registry, so the IDE and the compiler validate against the same classes.
 */
export function loadCssImports(
  document: LangiumDocument,
  cssRegistry: ReturnType<typeof getOrCreateServices>['Eligian']['css']['CSSRegistry']
): void {
  const root = document.parseResult.value as Program;
  const cssFiles = getCssImportPaths(root).map(p => p.replace(/^["']|["']$/g, ''));

  const docDir = path.dirname(document.uri.fsPath);
  const cssFileUris: string[] = [];
  for (const cssRelativePath of cssFiles) {
    // D4: shared resolution (path.join handles ./, ., ../)
    const cssFilePath = resolveImportRelativePath(cssRelativePath, docDir);
    // Absolute URI: must match the validator's format
    const cssFileUri = URI.file(cssFilePath).toString();
    cssFileUris.push(cssFileUri);

    try {
      const cssContent = readFileSync(cssFilePath, 'utf-8');
      cssRegistry.updateCSSFile(cssFileUri, parseCSS(cssContent, cssFilePath));
    } catch (error) {
      cssRegistry.updateCSSFile(
        cssFileUri,
        createEmptyCSSMetadata([
          {
            message: error instanceof Error ? error.message : 'Unknown error',
            filePath: cssFileUri,
            line: 0,
            column: 0,
          },
        ])
      );
    }
  }

  // Register document→CSS mapping (without it getClassesForDocument() is empty)
  cssRegistry.registerImports(document.uri.toString(), cssFileUris);
}

/**
 * Remove documents from the shared compiler workspace (index and document map).
 */
export function releaseWorkspaceDocuments(uris: Iterable<URI>): void {
  const map = new Map<string, URI>();
  for (const uri of uris) map.set(uri.toString(), uri);
  releaseDocuments(map);
}

/**
 * T077: Validate AST semantics
 *
 * Note: Semantic validation is already performed by Langium during parsing
 * via eligian-validator.ts. This function is a no-op that exists for
 * pipeline completeness and potential future custom validations.
 */
export const validateAST = (program: Program): Effect.Effect<Program, never> =>
  Effect.succeed(program);
