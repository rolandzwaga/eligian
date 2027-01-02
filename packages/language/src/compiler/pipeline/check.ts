/**
 * `eligian check`: every diagnostic for a set of files.
 *
 * Unlike compile(), which stops at the first error, this loads all files (and
 * the libraries they import) into one workspace, validates them the way the
 * compiler and the IDE do, and returns every lexer, parser and validation
 * diagnostic with its severity. Programs without validation errors are also
 * compiled, so errors only the compiler finds (asset loading, transformation)
 * are reported too.
 */
import { readFileSync } from 'node:fs';
import * as path from 'node:path';
import { Effect } from 'effect';
import type { LangiumDocument } from 'langium';
import { URI } from 'langium';
import type { Diagnostic } from 'vscode-languageserver-protocol';
import { analyze, rulesRun } from '../../analysis/analyze.js';
import {
  type FindingKind,
  IMPORTER_DRIVEN_CODES,
  type ProgramCheck,
} from '../../analysis/codes.js';
import { ignoreFindings, ignoresIn, silencedBy } from '../../analysis/ignore.js';
import type { EligianServices } from '../../eligian-module.js';
import { isLibrary, isProgram, type Program } from '../../generated/ast.js';
import { selectElementFix } from '../../lsp/select-element-fix.js';
import { messageText } from '../../utils/diagnostic-message.js';
import { codeOf, severityOf } from '../../utils/diagnostic-record.js';
import { readFromDisk } from '../../utils/program-files.js';
import { diagnosticCode } from '../../validators/codes.js';
import { compileDiagnostic } from '../compile-diagnostic.js';
import { type CompiledWithMap, compileProgramWithMap } from '../pipeline.js';
import { getSourceLocation } from '../transformers/source-location.js';
import {
  checkLibraryDocument,
  libraryImports,
  loadLibraryFile,
  loadLibraryRecursive,
  type OpenLibrary,
} from './library-loader.js';
import { resolveLibraryPath } from './library-path.js';
import { loadCssImports, releaseWorkspaceDocuments, resolveAllReferences } from './parser.js';
import { exclusively, getOrCreateServices } from './services.js';

export type CheckSeverity = 'error' | 'warning' | 'info' | 'hint';

/**
 * An edit that fixes a diagnostic: replace the range with `newText`. 1-based,
 * like the diagnostic; start = end is an insertion.
 */
export interface QuickFix {
  readonly line: number;
  readonly column: number;
  readonly endLine: number;
  readonly endColumn: number;
  readonly newText: string;
}

/** What a diagnostic carries besides its message. */
export interface CheckDiagnosticData {
  /** The names a "Did you mean" hint offers */
  readonly suggestions?: readonly string[];
  readonly quickFix?: QuickFix;
}

/** One problem in one file. Lines and columns are 1-based. */
export interface CheckDiagnostic {
  readonly file: string;
  readonly severity: CheckSeverity;
  readonly message: string;
  readonly line: number;
  readonly column: number;
  readonly endLine: number;
  readonly endColumn: number;
  /** Diagnostic code (e.g. `missing-action-dependency`). */
  readonly code: string;
  /** Absent when there is nothing, so such a record is the same as before `data` existed. */
  readonly data?: CheckDiagnosticData;
}

/** A finding that an `eligian-ignore` comment hides, and why its author says so */
export type SilencedDiagnostic = Pick<
  CheckDiagnostic,
  'severity' | 'code' | 'message' | 'line' | 'column'
> & { readonly reason?: string };

export interface CheckFileResult {
  /** Absolute path of the checked file. */
  readonly file: string;
  /** In document order. */
  readonly diagnostics: readonly CheckDiagnostic[];
  /** What a comment in the file silences (spec 072, D18); absent without any */
  readonly silenced?: readonly SilencedDiagnostic[];
}

/**
 * Check `filePaths` (absolute or relative to the cwd). Never fails: unreadable
 * files and unexpected crashes are reported as error diagnostics of that file.
 *
 * One result per file, in order, then one per imported library that is not in
 * `filePaths` and has an error or a diagnostic its importers cause (IMPORTER_DRIVEN_CODES), and one per
 * other file with a finding: locales with translations that nothing uses, a picture.
 */
export interface CheckOptions {
  /** `eligian.validation.types` for this check (default: on) */
  readonly types?: boolean;
  /** Also run the analysis of the files together (spec 069) */
  readonly analysis?: {
    /**
     * `file`: what a file can tell by itself; `project`: the files are all there are, so also what
     * only the whole of them can tell.
     */
    readonly scope: 'file' | 'project';
    /** Default: all */
    readonly kinds?: readonly FindingKind[];
    /** Directories of which every file belongs to the project, also what is not Eligian */
    readonly folders?: readonly string[];
  };
  /**
   * The checks of one program (`@eligian/language/program-checks`), for every program without
   * errors. Libraries are checked through the programs that import them.
   */
  readonly programs?: {
    readonly checks: readonly ProgramCheck[];
    /** The findings, which can be in another file; what it throws is a `compile-failed` error */
    readonly find: (
      file: string,
      compiled: CompiledWithMap & { readonly program: Program }
    ) => Promise<readonly CheckDiagnostic[]>;
  };
}

const byLine = (a: CheckDiagnostic, b: CheckDiagnostic) => a.line - b.line || a.column - b.column;

export const checkFiles = (
  filePaths: readonly string[],
  options: CheckOptions = {}
): Effect.Effect<readonly CheckFileResult[], never> =>
  Effect.promise(async () => {
    const files = [...new Set(filePaths.map(p => path.resolve(p)))];
    const results = new Map<string, CheckDiagnostic[]>(files.map(f => [f, []]));
    const validated = await validateFiles(files, results, options);

    const checked = [
      ...files.map(file => ({ file, diagnostics: results.get(file)! })),
      ...[...validated.libraries, ...validated.others].map(([file, diagnostics]) => ({
        file,
        diagnostics,
      })),
    ];
    const all = options.programs
      ? await withProgramChecks(checked, validated.compiled, options.programs.find)
      : checked;
    return all.map(result =>
      withoutIgnored(result, files.includes(result.file), validated, options)
    );
  });

/** Without what a comment in the file silences; of a file that is checked also what is wrong with the comments. */
function withoutIgnored(
  result: CheckFileResult,
  isChecked: boolean,
  { programs, rules }: ValidatedFiles,
  { programs: programChecks, types = true }: CheckOptions
): CheckFileResult {
  const { file, diagnostics } = result;
  const text = path.extname(file) === '.eligian' ? (readFromDisk(file) ?? '') : '';
  const ignores = ignoresIn(text);
  if (ignores.length === 0) return result;
  const kept = diagnostics.filter(diagnostic => !silencedBy(ignores, diagnostic));
  const silenced = diagnostics.flatMap((diagnostic): SilencedDiagnostic[] => {
    const ignore = silencedBy(ignores, diagnostic);
    if (!ignore) return [];
    const { severity, code, message, line, column } = diagnostic;
    const { reason } = ignore;
    return [{ severity, code, message, line, column, ...(reason ? { reason } : {}) }];
  });
  const isComplete = !kept.some(({ severity }) => severity === 'error');
  const comments = ignoreFindings(file, text, diagnostics, {
    isProgram: programs.has(file),
    checks: programChecks?.checks ?? [],
    rules,
    types,
    isComplete,
  });
  return {
    file,
    diagnostics: isChecked ? [...kept, ...comments].sort(byLine) : kept,
    ...(silenced.length > 0 ? { silenced } : {}),
  };
}

/**
 * With what the program checks find. A finding in an imported library or in a stylesheet goes to
 * the result of that file, which is added when it was not checked itself.
 */
async function withProgramChecks(
  results: readonly CheckFileResult[],
  programs: ValidatedFiles['compiled'],
  find: NonNullable<CheckOptions['programs']>['find']
): Promise<readonly CheckFileResult[]> {
  const extra = new Map<string, CheckDiagnostic[]>();
  const add = (diagnostic: CheckDiagnostic) => {
    // Library locations come from document URIs (a lower-case drive on Windows)
    const owner =
      [...results.map(r => r.file), ...extra.keys()].find(
        file => path.relative(file, diagnostic.file) === ''
      ) ?? diagnostic.file;
    const own = extra.get(owner) ?? [];
    // Two programs with the same layout, library or stylesheet both find what is wrong in it
    const known = own.some(
      ({ code, line, column, message }) =>
        (code.startsWith('a11y-') ||
          (code.startsWith('asset-') && message === diagnostic.message)) &&
        code === diagnostic.code &&
        line === diagnostic.line &&
        column === diagnostic.column
    );
    if (!known) extra.set(owner, [...own, { ...diagnostic, file: owner }]);
  };
  for (const [file, compiled] of programs) {
    try {
      for (const diagnostic of await find(file, compiled)) add(diagnostic);
    } catch (error) {
      add({
        file,
        severity: 'error',
        message: `checks clean but does not compile: ${error instanceof Error ? error.message : String(error)}`,
        line: 1,
        column: 1,
        endLine: 1,
        endColumn: 2,
        code: 'compile-failed',
      });
    }
  }
  const merged = results.map(result => {
    const added = extra.get(result.file);
    return added
      ? {
          ...result,
          diagnostics: [...result.diagnostics, ...withoutReported(added, result.diagnostics)].sort(
            byLine
          ),
        }
      : result;
  });
  const unchecked = [...extra.entries()]
    .filter(([file]) => !results.some(r => r.file === file))
    .map(([file, diagnostics]) => ({ file, diagnostics: [...diagnostics].sort(byLine) }));
  return [...merged, ...unchecked];
}

/** The documents {@link withLoadedDocuments} loaded, while its callback runs. */
export interface LoadedDocuments {
  /** The shared compiler services: the singleton checkFiles and compileFile use */
  readonly services: EligianServices;
  /** The files and every library they import (transitively), by URI string */
  readonly documents: ReadonlyMap<string, LangiumDocument>;
  /** The document of one of `files`, by absolute path */
  readonly documentOf: (file: string) => LangiumDocument | undefined;
}

/**
 * Load `files` and their libraries into the shared workspace, link them, load their CSS
 * imports into the CSS registry, run `use`, then clear the CSS and locales registrations and release
 * every loaded document (also when `use` throws). No validation is run.
 *
 * Nothing else is loaded or compiled meanwhile, so `use` must not compile a source, check or load
 * itself. A loaded program it can compile with `compileProgramWithMap`, which loads nothing.
 *
 * A file that cannot be read is skipped and reported through `onUnreadable`.
 */
export function withLoadedDocuments<T>(
  files: readonly string[],
  use: (loaded: LoadedDocuments) => Promise<T> | T,
  onUnreadable?: (file: string, error: unknown) => void
): Promise<T> {
  // What `use` throws comes out as it is
  return Effect.runPromise(
    exclusively(Effect.promise(() => loadDocuments(files, use, onUnreadable)))
  );
}

async function loadDocuments<T>(
  files: readonly string[],
  use: (loaded: LoadedDocuments) => Promise<T> | T,
  onUnreadable?: (file: string, error: unknown) => void
): Promise<T> {
  const services = getOrCreateServices();
  const { LangiumDocumentFactory, LangiumDocuments, DocumentBuilder } = services.shared.workspace;
  const cssRegistry = services.Eligian.css.CSSRegistry;
  const labelRegistry = services.Eligian.labels.LabelRegistry;
  const documents = new Map<string, LangiumDocument>();

  const addDocument = (fsPath: string): LangiumDocument | undefined => {
    const uri = URI.file(fsPath);
    const key = uri.toString();
    const existing = documents.get(key);
    if (existing) return existing;
    let content: string;
    try {
      content = readFileSync(fsPath, 'utf-8');
    } catch (error) {
      onUnreadable?.(fsPath, error);
      return undefined;
    }
    const document = LangiumDocumentFactory.fromString(content, uri);
    // Registered so the import validator and the scope provider find libraries
    if (LangiumDocuments.hasDocument(uri)) LangiumDocuments.deleteDocument(uri);
    LangiumDocuments.addDocument(document);
    documents.set(key, document);
    return document;
  };

  try {
    for (const file of files) addDocument(file);

    // Pull in imported libraries (transitively), so imports link as in the compiler
    const pending = [...documents.values()];
    await DocumentBuilder.build(pending, { validation: false });
    while (pending.length > 0) {
      const document = pending.pop()!;
      const root = document.parseResult.value;
      const imports = isLibrary(root) || isProgram(root) ? libraryImports(root) : [];
      for (const { path: importPath } of imports) {
        const libraryUri = resolveLibraryPath(document.uri, importPath);
        if (documents.has(libraryUri.toString())) continue;
        const library = addDocument(libraryUri.fsPath);
        if (!library) continue; // missing files are reported by the import validator
        await DocumentBuilder.build([library], { validation: false });
        pending.push(library);
      }
    }

    // Relink everything together now that every library is indexed
    const all = [...documents.values()];
    for (const document of all) DocumentBuilder.resetToState(document, 1); // Parsed
    await DocumentBuilder.build(all, { validation: false });

    for (const document of all) {
      cssRegistry.clearDocument(document.uri.toString());
      labelRegistry.clearDocument(document.uri.toString());
      if (isProgram(document.parseResult.value)) loadCssImports(document, cssRegistry);
    }

    return await use({
      services: services.Eligian,
      documents,
      documentOf: file => documents.get(URI.file(file).toString()),
    });
  } finally {
    for (const document of documents.values()) {
      cssRegistry.clearDocument(document.uri.toString());
      labelRegistry.clearDocument(document.uri.toString());
    }
    releaseWorkspaceDocuments([...documents.values()].map(d => d.uri));
  }
}

interface ValidatedFiles {
  /** The programs among the files (library files are validated but not compiled) */
  readonly programs: ReadonlySet<string>;
  /** What the programs without an error compile to */
  readonly compiled: ReadonlyMap<string, CompiledWithMap & { readonly program: Program }>;
  /** Of the imported libraries that are not among the files: errors and what their importers cause, by path */
  readonly libraries: ReadonlyMap<string, readonly CheckDiagnostic[]>;
  /** What the analysis found in files that are not Eligian */
  readonly others: ReadonlyMap<string, readonly CheckDiagnostic[]>;
  /** The codes of the analysis rules that ran */
  readonly rules: ReadonlySet<string>;
}

/**
 * Load, link and validate the files plus every library they import, recording
 * the diagnostics of `files` in `results`. Of a library that is only imported,
 * its errors and the diagnostics its importers cause are returned; its other ones
 * are reported when the library itself is checked.
 */
function validateFiles(
  files: readonly string[],
  results: Map<string, CheckDiagnostic[]>,
  options: CheckOptions
): Promise<ValidatedFiles> {
  return withLoadedDocuments(
    files,
    async loaded => {
      const { DocumentValidator: validator, Settings: settings } = loaded.services.validation;
      // The services are shared: set the option for this check only
      const { types } = settings;
      settings.types = options.types ?? true;
      try {
        return await validateLoaded(files, results, loaded, validator, options.analysis);
      } finally {
        settings.types = types;
      }
    },
    (file, error) => {
      results.get(file)?.push({
        file,
        severity: 'error',
        message: `Cannot read file: ${error instanceof Error ? error.message : String(error)}`,
        line: 1,
        column: 1,
        endLine: 1,
        endColumn: 1,
        code: diagnosticCode('file-unreadable'),
      });
    }
  );
}

async function validateLoaded(
  files: readonly string[],
  results: Map<string, CheckDiagnostic[]>,
  loaded: LoadedDocuments,
  validator: LoadedDocuments['services']['validation']['DocumentValidator'],
  analysis: CheckOptions['analysis']
): Promise<ValidatedFiles> {
  const programs = new Set<string>();
  for (const file of files) {
    const document = loaded.documentOf(file);
    if (!document) continue;
    const target = results.get(file)!;
    for (const diagnostic of await validateAll(validator, document)) {
      target.push(checkDiagnostic(file, document, diagnostic));
    }
    if (isProgram(document.parseResult.value)) programs.add(file);
  }

  const libraries = new Map<string, readonly CheckDiagnostic[]>();
  // By URI: library paths come from URIs, which lower-case the drive letter on Windows
  const checked = new Set(files.map(file => URI.file(file).toString()));
  for (const [uri, document] of loaded.documents) {
    if (checked.has(uri) || !isLibrary(document.parseResult.value)) continue;
    const file = document.uri.fsPath;
    const diagnostics = (await validateAll(validator, document))
      .filter(
        diagnostic =>
          severityOf(diagnostic) === 'error' || IMPORTER_DRIVEN_CODES.has(codeOf(diagnostic))
      )
      .map(diagnostic => checkDiagnostic(file, document, diagnostic));
    if (diagnostics.length > 0) libraries.set(file, diagnostics);
  }

  const others = new Map<string, CheckDiagnostic[]>();
  const analyzed = {
    documents: [...loaded.documents.values()],
    wholeProject: analysis?.scope === 'project',
    kinds: analysis?.kinds,
    folders: analysis?.folders,
  };
  if (analysis) {
    const targets = files.flatMap(file => loaded.documentOf(file) ?? []);
    const fileOf = new Map(files.map(file => [URI.file(file).fsPath, file]));
    const failed = new Set(
      files
        .filter(file => results.get(file)!.some(({ severity }) => severity === 'error'))
        .map(file => loaded.documentOf(file))
    );
    const found = analyze({
      ...analyzed,
      targets,
      hasErrors: document => failed.has(document),
    });
    for (const diagnostic of found) {
      const file = fileOf.get(diagnostic.file);
      if (file) results.get(file)!.push({ ...diagnostic, file });
      else others.set(diagnostic.file, [...(others.get(diagnostic.file) ?? []), diagnostic]);
    }
    for (const file of files) results.get(file)!.sort(byLine);
  }
  const withErrors = new Set(
    [...results, ...libraries]
      .filter(([, diagnostics]) => diagnostics.some(({ severity }) => severity === 'error'))
      .map(([file]) => URI.file(file).toString())
  );
  const hasErrors = (library: LangiumDocument) => withErrors.has(library.uri.toString());
  const compiled: [string, CompiledWithMap & { readonly program: Program }][] = [];
  for (const file of files) {
    const own = results.get(file)!;
    if (!programs.has(file) || own.some(({ severity }) => severity === 'error')) continue;
    const document = loaded.documentOf(file) as LangiumDocument<Program>;
    const program = document.parseResult.value;
    const exit = await Effect.runPromise(
      Effect.result(
        Effect.andThen(checkLibraries(document, loaded), used =>
          // Its errors are reported in the library; what the program compiles to is wrong then
          used.some(hasErrors) ? Effect.succeed(undefined) : compileProgramWithMap(program, file)
        )
      )
    );
    if (exit._tag === 'Success') {
      if (!exit.success) continue;
      compiled.push([file, { ...exit.success, program }]);
      continue;
    }
    const { hint: _hint, ...failure } = compileDiagnostic(exit.failure, file);
    const owner = files.find(f => path.relative(f, failure.file) === '') ?? failure.file;
    const known = results.get(owner) ?? libraries.get(owner) ?? [];
    // Of a library whose errors are reported already, also by an other program that imports it
    if (known.some(({ severity }) => severity === 'error')) continue;
    const diagnostic: CheckDiagnostic = { ...failure, file: owner, severity: 'error' };
    if (results.has(owner)) results.get(owner)!.push(diagnostic);
    else libraries.set(owner, [...known, diagnostic]);
  }
  // A program is compiled while its libraries are loaded; its references outlive them
  resolveAllReferences(loaded.documents.values());
  return {
    programs,
    compiled: new Map(compiled),
    libraries,
    others,
    rules: new Set(analysis ? rulesRun(analyzed) : []),
  };
}

/**
 * The libraries of the program, also those that they import. Fails as the compiler does when one
 * cannot be read or parsed, or imports itself. The documents are the ones that are loaded.
 */
const checkLibraries = (document: LangiumDocument<Program>, { documents }: LoadedDocuments) => {
  const known = new Map<string, LangiumDocument[]>();
  const open: OpenLibrary = (uri, site) => {
    const library = documents.get(uri.toString());
    // Not loaded: it could not be read, and then this fails with the reason
    return library
      ? Effect.as(checkLibraryDocument(library), library)
      : Effect.andThen(
          loadLibraryFile(uri, site),
          Effect.die(new Error(`${uri.fsPath} is not loaded`))
        );
  };
  return Effect.forEach(libraryImports(document.parseResult.value), library =>
    loadLibraryRecursive(
      resolveLibraryPath(document.uri, library.path),
      getSourceLocation(library),
      known,
      open
    )
  ).pipe(Effect.map(loadedLibraries => loadedLibraries.flat()));
};

/** Also what a comment silences: that is taken out at the end, with the findings of the other checks */
const validateAll = async (
  validator: LoadedDocuments['services']['validation']['DocumentValidator'],
  document: LangiumDocument
): Promise<readonly Diagnostic[]> => [
  ...(await validator.validateDocument(document)),
  ...validator.silencedIn(document),
];

/** A validation diagnostic of `document` as a 1-based record of `file`. */
function checkDiagnostic(
  file: string,
  document: LangiumDocument,
  diagnostic: Diagnostic
): CheckDiagnostic {
  const data = dataOf(document, diagnostic);
  return {
    file,
    severity: severityOf(diagnostic),
    message: messageText(diagnostic.message),
    line: diagnostic.range.start.line + 1,
    column: diagnostic.range.start.character + 1,
    endLine: diagnostic.range.end.line + 1,
    endColumn: diagnostic.range.end.character + 1,
    code: codeOf(diagnostic),
    ...(data && { data }),
  };
}

/**
 * The review warnings minus the container warnings the validation already
 * reports (spec 058 FR-050, I-4): `selector_not_in_layout` and
 * `timeline-container-not-in-layout` both range the timeline's `in` selector.
 */
function withoutReported(
  added: readonly CheckDiagnostic[],
  validated: readonly CheckDiagnostic[]
): CheckDiagnostic[] {
  return added.filter(
    d =>
      d.code !== 'timeline-container-not-in-layout' ||
      !validated.some(
        v => v.code === 'selector_not_in_layout' && v.line === d.line && v.column === d.column
      )
  );
}

/** `data.suggestions` (a `string[]`) and the selectElement quick fix; undefined when neither exists. */
function dataOf(
  document: LangiumDocument,
  diagnostic: Diagnostic
): CheckDiagnosticData | undefined {
  const raw = (diagnostic.data as { suggestions?: unknown } | undefined)?.suggestions;
  const suggestions =
    Array.isArray(raw) && raw.every(s => typeof s === 'string') ? (raw as string[]) : undefined;
  const fix = selectElementFix(document, diagnostic);
  const quickFix: QuickFix | undefined = fix && {
    line: fix.range.start.line + 1,
    column: fix.range.start.character + 1,
    endLine: fix.range.end.line + 1,
    endColumn: fix.range.end.character + 1,
    newText: fix.newText,
  };
  if (!suggestions && !quickFix) return undefined;
  return { ...(suggestions && { suggestions }), ...(quickFix && { quickFix }) };
}
