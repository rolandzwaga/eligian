/**
 * The project that the analysis (spec 069) looks at: linked documents, and who names what in them.
 */
import * as path from 'node:path';
import { type AstNode, AstUtils, type LangiumDocument } from 'langium';
import { resolveLibraryPath } from '../compiler/pipeline/library-path.js';
import {
  isEventActionDefinition,
  isExtensionsImport,
  isLibrary,
  isLibraryImport,
  isMessageCall,
  isObjectProperty,
  isOperationCall,
  isProgram,
  isPropertyChainReference,
  isStringLiteral,
  isVariableReference,
  type Library,
  type LibraryImport,
  type Program,
} from '../generated/ast.js';
import { programFiles, type ReadText, readFromDisk } from '../utils/program-files.js';
import { namesStartedBy } from '../utils/started-actions.js';

/** The names that a file uses. By name and not by reference: an import has a name of its own. */
export interface Names {
  /** Actions, operations and messages that it calls */
  readonly calls: ReadonlySet<string>;
  /** `@name` */
  readonly values: ReadonlySet<string>;
  /** Whole texts: an action, a controller or a renderer can be named in one */
  readonly texts: ReadonlySet<string>;
  /** Words after a dot, in `$operationdata.a.b` and in texts such as `"$globaldata.a"` */
  readonly properties: ReadonlySet<string>;
}

export interface ProjectFile {
  readonly document: LangiumDocument;
  readonly root: Program | Library;
  readonly nodes: readonly AstNode[];
  readonly names: Names;
  readonly imports: readonly LibraryImport[];
}

export interface Project {
  /** By URI */
  readonly files: ReadonlyMap<string, ProjectFile>;
  readonly read: ReadText;
  /** The library that an import names, when it is in the project */
  readonly libraryOf: (from: ProjectFile, libraryImport: LibraryImport) => ProjectFile | undefined;
  /** The file and every library it reaches */
  readonly reached: (from: ProjectFile) => readonly ProjectFile[];
  /** Whether the code of a host module has the word, in one of the programs that reach the file */
  readonly inHostCode: (file: ProjectFile, word: string) => boolean;
}

const SCRIPT = /\.[cm]?[jt]sx?$/i;

/** The names in `nodes`: a file, or a part of one. */
export function namesIn(nodes: readonly AstNode[]): Names {
  const calls = new Set<string>();
  const values = new Set<string>();
  const texts = new Set<string>();
  const properties = new Set<string>();
  const text = (value: string) => {
    texts.add(value);
    for (const [, name] of value.matchAll(/\.([A-Za-z_]\w*)/g)) properties.add(name);
  };
  // After a syntax error a call or a reference can be there without its name
  const add = (names: Set<string>, name: string | undefined) => {
    if (name) names.add(name);
  };
  for (const node of nodes) {
    if (isOperationCall(node)) for (const name of namesStartedBy(node)) calls.add(name);
    else if (isMessageCall(node)) add(calls, node.message?.$refText);
    else if (isEventActionDefinition(node)) add(calls, node.message?.$refText);
    else if (isVariableReference(node)) add(values, node.variable?.$refText);
    else if (isStringLiteral(node)) text(node.value ?? '');
    else if (isObjectProperty(node)) text(node.key ?? '');
    else if (isPropertyChainReference(node)) {
      for (const property of node.properties) properties.add(property);
    }
  }
  return { calls, values, texts, properties };
}

function projectFile(document: LangiumDocument): ProjectFile | undefined {
  const root = document.parseResult.value;
  if (!isProgram(root) && !isLibrary(root)) return undefined;
  const nodes = AstUtils.streamAst(root).toArray();
  const names = namesIn(nodes);
  return { document, root, nodes, names, imports: nodes.filter(isLibraryImport) };
}

export function openProject(
  documents: Iterable<LangiumDocument>,
  read: ReadText = readFromDisk
): Project {
  const files = new Map<string, ProjectFile>();
  for (const document of documents) {
    const file = projectFile(document);
    if (file) files.set(document.uri.toString(), file);
  }

  const libraryOf: Project['libraryOf'] = (from, { path: written }) =>
    written ? files.get(resolveLibraryPath(from.document.uri, written).toString()) : undefined;

  const reached = (from: ProjectFile): readonly ProjectFile[] => {
    const found = new Set([from]);
    for (const file of found) {
      for (const libraryImport of file.imports) {
        const library = libraryOf(file, libraryImport);
        if (library) found.add(library);
      }
    }
    return [...found];
  };

  const scripts = new Map<ProjectFile, readonly string[]>();
  const scriptsOf = (program: ProjectFile): readonly string[] => {
    const known = scripts.get(program);
    if (known) return known;
    const hosted = program.nodes.some(isExtensionsImport);
    const texts = hosted
      ? [...programFiles(program.document.uri.fsPath, read)].flatMap(([file, text]) =>
          SCRIPT.test(path.extname(file)) && text !== undefined ? [text] : []
        )
      : [];
    scripts.set(program, texts);
    return texts;
  };
  const inHostCode: Project['inHostCode'] = (file, word) =>
    [...files.values()].some(
      program =>
        isProgram(program.root) &&
        (program === file || reached(program).includes(file)) &&
        scriptsOf(program).some(text => new RegExp(`\\b${word}\\b`).test(text))
    );

  return { files, read, libraryOf, reached, inHostCode };
}
