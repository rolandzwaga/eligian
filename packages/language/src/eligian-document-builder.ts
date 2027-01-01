/**
 * Document builder that loads imported library files on demand.
 *
 * Langium's workspace manager only loads the files inside the workspace
 * folders (plus open editors). A library imported from outside them, e.g.
 * `import { x } from "../shared/lib.eligian"` with only `app/` open, was never
 * loaded, so the import and every call to its actions stayed unresolved in the
 * IDE while `eligian compile` (which loads libraries itself) succeeded.
 *
 * Loading happens during the build, never during scope resolution (the scope
 * provider is synchronous and only reads `LangiumDocuments`):
 *
 * 1. After the parse phase of a build, the library imports of every parsed
 *    Program / Library are resolved (same path logic as the compiler). Each
 *    one that is not loaded yet but exists on disk is read with
 *    `LangiumDocuments.getOrCreateDocument`, and its own imports are followed
 *    the same way. A library already in `LangiumDocuments` is never loaded
 *    again, which also stops import cycles.
 * 2. Linking of the importing documents then runs in the same build and finds
 *    the freshly parsed libraries.
 * 3. When that build completes, the loaded libraries are built themselves
 *    (indexed, linked, validated) with the same build options, so they take
 *    part in the index like any workspace document.
 *
 * No nested `update()` call is made and nothing blocks: every step is awaited
 * inside the running build and honours its cancellation token. A build that
 * is cancelled leaves the loaded documents unbuilt; Langium's next update
 * rebuilds every document whose build did not complete.
 *
 * Enabled for the language server only (see `createEligianServices`): the
 * compiler loads libraries through its own library loader.
 *
 * Relinking also follows library imports transitively (see {@link shouldRelink}):
 * diagnostics such as `circular_library_import` depend on libraries a document
 * only reaches through other libraries, which Langium's reference-based check misses.
 *
 * The other direction too: a library gets diagnostics from the programs that import
 * it (`route-unknown`), so when a program changes or is deleted, the libraries it
 * imported (`shouldRelink`) and the ones it imports now
 * ({@link EligianDocumentBuilder.revalidateImportedLibraries}) are validated again.
 */

import {
  type BuildOptions,
  type Cancellation,
  DefaultDocumentBuilder,
  DocumentState,
  interruptAndCheck,
  isOperationCancelled,
  type LangiumDocument,
  type LangiumSharedCoreServices,
  URI,
} from 'langium';
import { resolveLibraryPath } from './compiler/pipeline/library-path.js';
import { isLibrary, isOperationCall, isProgram } from './generated/ast.js';
import { loadHostTypes } from './typing/host-types.js';
import { getLibraryImportsOf } from './utils/action-scope.js';

type CancellationToken = Cancellation.CancellationToken;

export class EligianDocumentBuilder extends DefaultDocumentBuilder {
  /** Libraries loaded during a build that still need building themselves. */
  private readonly loadedLibraries: LangiumDocument[] = [];

  constructor(services: LangiumSharedCoreServices, loadImportedLibraries: boolean) {
    super(services);
    this.onBuildPhase(DocumentState.Parsed, loadHostTypes);
    if (loadImportedLibraries) {
      this.onBuildPhase(DocumentState.Parsed, (documents, cancelToken) =>
        this.loadImportedLibraries(documents, cancelToken)
      );
    }
  }

  protected override async buildDocuments(
    documents: LangiumDocument[],
    options: BuildOptions,
    cancelToken: CancellationToken
  ): Promise<void> {
    await super.buildDocuments(documents, options, cancelToken);
    const built = new Set(documents);

    // Build the libraries loaded by that build. Building them runs the parse
    // phase listener again, which only loads libraries not loaded yet, so this
    // ends once no new library file is found.
    while (this.loadedLibraries.length > 0) {
      const libraries = this.loadedLibraries
        .splice(0)
        .filter(
          library =>
            library.state < DocumentState.Validated &&
            this.langiumDocuments.getDocument(library.uri) === library
        );
      if (libraries.length > 0) {
        await super.buildDocuments(libraries, options, cancelToken);
        for (const library of libraries) {
          built.add(library);
        }
      }
    }

    if (options.validation) {
      await this.revalidateImportedLibraries(documents, built, options, cancelToken);
    }
  }

  /**
   * Validate again the libraries that the programs among `documents` import, directly
   * or through other libraries, and that this build did not validate itself (`built`).
   * Only programs seed it, so building a library does not cascade.
   */
  private async revalidateImportedLibraries(
    documents: readonly LangiumDocument[],
    built: ReadonlySet<LangiumDocument>,
    options: BuildOptions,
    cancelToken: CancellationToken
  ): Promise<void> {
    const libraries = new Set<LangiumDocument>();
    for (const document of documents) {
      if (!isProgram(document.parseResult?.value)) {
        continue;
      }
      for (const uri of this.importedLibraryUris(document)) {
        const library = this.langiumDocuments.getDocument(uri);
        if (
          library?.state === DocumentState.Validated &&
          isLibrary(library.parseResult.value) &&
          !built.has(library)
        ) {
          libraries.add(library);
        }
      }
    }
    if (libraries.size === 0) {
      return;
    }
    for (const library of libraries) {
      this.resetToState(library, DocumentState.IndexedReferences);
    }
    await super.buildDocuments([...libraries], options, cancelToken);
  }

  /**
   * Also relink (and so revalidate) a document when a library it imports directly or
   * through other libraries changed or was deleted. Langium only relinks documents with
   * linking errors or references into the changed documents, so e.g. a program importing
   * `a`, where `a → b → a` is a cycle, kept its `circular_library_import` error after
   * `b` dropped its import of `a`.
   *
   * A library is also relinked when a program that imported it changed or was deleted.
   *
   * Langium relinks every document with a linking error, since a change elsewhere may resolve
   * it. The name of a built-in operation never links ({@link hasOpenReference}), so that would
   * be every program at every change.
   */
  protected override shouldRelink(document: LangiumDocument, changedUris: Set<string>): boolean {
    return (
      this.hasOpenReference(document) ||
      this.indexManager.isAffected(document, changedUris) ||
      this.importsAny(document, changedUris) ||
      this.importedByChangedProgram(document, changedUris)
    );
  }

  /**
   * Whether a reference of `document` has a linking error that a change elsewhere may resolve.
   * Not the name in an operation call: it only links to an action of the document itself or of
   * a library it imports, and {@link importsAny} covers a change of those.
   */
  private hasOpenReference(document: LangiumDocument): boolean {
    return document.references.some(
      ({ error }) =>
        error !== undefined &&
        !(isOperationCall(error.info.container) && error.info.property === 'operationName')
    );
  }

  /** Whether `document` imports, directly or through other libraries, one of `uris`. */
  private importsAny(document: LangiumDocument, uris: ReadonlySet<string>): boolean {
    for (const uri of this.importedLibraryUris(document)) {
      if (uris.has(uri.toString())) {
        return true;
      }
    }
    return false;
  }

  /**
   * Whether `document` is a library that a program in `changedUris` imported before
   * the change: a changed document keeps its old AST until the build parses it again.
   * The imports of a deleted document are gone with it, so a deletion counts for
   * every library.
   */
  private importedByChangedProgram(
    document: LangiumDocument,
    changedUris: ReadonlySet<string>
  ): boolean {
    if (!isLibrary(document.parseResult?.value)) {
      return false;
    }
    const self = new Set([document.uri.toString()]);
    for (const changedUri of changedUris) {
      const changed = this.langiumDocuments.getDocument(URI.parse(changedUri));
      if (!changed) {
        return true;
      }
      if (isProgram(changed.parseResult?.value) && this.importsAny(changed, self)) {
        return true;
      }
    }
    return false;
  }

  /**
   * The URIs of the libraries `document` imports, directly or through other loaded
   * libraries, each once and whether it is loaded or not.
   */
  private *importedLibraryUris(document: LangiumDocument): Generator<URI> {
    const visited = new Set<string>([document.uri.toString()]);
    const queue: LangiumDocument[] = [document];
    for (let current = queue.shift(); current; current = queue.shift()) {
      const root = current.parseResult?.value;
      if (!isProgram(root) && !isLibrary(root)) {
        continue;
      }
      for (const libraryImport of getLibraryImportsOf(root)) {
        if (!libraryImport.path) {
          continue; // Partial AST while typing `import { a } from`
        }
        const uri = resolveLibraryPath(current.uri, libraryImport.path);
        const key = uri.toString();
        if (visited.has(key)) {
          continue;
        }
        visited.add(key);
        yield uri;
        const library = this.langiumDocuments.getDocument(uri);
        if (library) {
          queue.push(library);
        }
      }
    }
  }

  /**
   * Load the libraries that `documents` import, directly or through other
   * libraries, that are not in `LangiumDocuments` yet.
   */
  protected async loadImportedLibraries(
    documents: readonly LangiumDocument[],
    cancelToken: CancellationToken
  ): Promise<void> {
    const queue = [...documents];
    for (let document = queue.shift(); document; document = queue.shift()) {
      const root = document.parseResult?.value;
      if (!isProgram(root) && !isLibrary(root)) {
        continue;
      }
      for (const libraryImport of getLibraryImportsOf(root)) {
        if (!libraryImport.path) {
          continue; // Partial AST while typing `import { a } from`
        }
        const library = await this.loadLibrary(
          resolveLibraryPath(document.uri, libraryImport.path),
          cancelToken
        );
        if (library) {
          this.loadedLibraries.push(library);
          queue.push(library);
        }
      }
    }
  }

  /**
   * Read and parse the library at `uri` if it is not loaded yet and exists.
   * Returns the new document, or `undefined` when nothing was loaded (already
   * loaded, missing, not an Eligian file, or unreadable: the import validator
   * reports a missing library).
   */
  private async loadLibrary(
    uri: LangiumDocument['uri'],
    cancelToken: CancellationToken
  ): Promise<LangiumDocument | undefined> {
    if (this.langiumDocuments.hasDocument(uri) || !this.serviceRegistry.hasServices(uri)) {
      return undefined;
    }
    await interruptAndCheck(cancelToken);
    try {
      if (!(await this.fileSystemProvider.exists(uri))) {
        return undefined;
      }
      // Another document of this build may have loaded it meanwhile.
      if (this.langiumDocuments.hasDocument(uri)) {
        return undefined;
      }
      return await this.langiumDocuments.getOrCreateDocument(uri, cancelToken);
    } catch (error) {
      if (isOperationCancelled(error)) {
        throw error;
      }
      return undefined;
    }
  }
}
