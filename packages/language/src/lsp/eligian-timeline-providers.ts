/**
 * Go to Definition, Find References and Rename for timeline names (audit
 * feature idea #16): a `navigate "<name>"` target and the timeline of the
 * same program with that name are one symbol. Go to Definition on a shader
 * import's path opens the file (spec 060 FR-019). Everything else is handled by
 * Langium's default providers.
 */
import { stat } from 'node:fs/promises';
import {
  AstUtils,
  type CstNode,
  CstUtils,
  GrammarUtils,
  type LangiumDocument,
  type LangiumDocuments,
  type MaybePromise,
  URI,
} from 'langium';
import {
  DefaultDefinitionProvider,
  DefaultReferencesProvider,
  DefaultRenameProvider,
} from 'langium/lsp';
import type {
  CancellationToken,
  DefinitionParams,
  Location,
  LocationLink,
  Position,
  Range,
  ReferenceParams,
  RenameParams,
  TextDocumentPositionParams,
  WorkspaceEdit,
} from 'vscode-languageserver-protocol';
import type { EligianServices } from '../eligian-module.js';
import {
  type ActionImport,
  isLibraryImport,
  isNamedImport,
  isProgram,
  type NamedImport,
} from '../generated/ast.js';
import { resolveImportPathToUri, uriToFsPath } from '../utils/path-utils.js';
import { isShaderImport } from '../utils/shader-imports.js';
import { cssDefinitions } from './css-navigation.js';
import {
  innerRange,
  invalidTimelineName,
  renameTimelineEdits,
  timelineNamed,
  timelineNameTokens,
  timelineSymbolAt,
} from './timeline-symbols.js';

const symbolAt = (document: LangiumDocument, position: { line: number; character: number }) =>
  timelineSymbolAt(document, document.textDocument.offsetAt(position));

interface ShaderPath {
  readonly importNode: NamedImport;
  readonly pathNode: CstNode;
}

/** The shader NamedImport whose path string holds the position, with that string's CST node. */
function shaderPathAt(document: LangiumDocument, position: Position): ShaderPath | undefined {
  const root = document.parseResult.value.$cstNode;
  const leaf = root
    ? CstUtils.findLeafNodeAtOffset(root, document.textDocument.offsetAt(position))
    : undefined;
  const importNode = leaf && AstUtils.getContainerOfType(leaf.astNode, isNamedImport);
  if (!importNode || !isShaderImport(importNode)) return undefined;
  const pathNode = GrammarUtils.findNodeForProperty(importNode.$cstNode, 'path');
  return pathNode && pathNode === leaf ? { importNode, pathNode } : undefined;
}

const ZERO: Range = { start: { line: 0, character: 0 }, end: { line: 0, character: 0 } };

export class EligianDefinitionProvider extends DefaultDefinitionProvider {
  constructor(private readonly eligian: EligianServices) {
    super(eligian);
  }

  override getDefinition(
    document: LangiumDocument,
    params: DefinitionParams,
    cancelToken?: CancellationToken
  ): MaybePromise<LocationLink[] | undefined> {
    // Spec 060 FR-019: a shader import's path → the file at 0:0
    const shader = shaderPathAt(document, params.position);
    if (shader) return this.shaderDefinition(document, shader, params, cancelToken);
    const symbol = symbolAt(document, params.position);
    const timeline = symbol ? timelineNamed(symbol.program, symbol.name) : undefined;
    const declaration = timeline && timelineNameTokens(symbol!.program, symbol!.name).declaration;
    if (symbol && timeline?.$cstNode && declaration) {
      return [
        {
          originSelectionRange: symbol.token.range,
          targetUri: document.uri.toString(),
          targetRange: timeline.$cstNode.range,
          targetSelectionRange: declaration.range,
        },
      ];
    }
    // Idea #22: a class or id in a className / selector string → its CSS rule and layout element
    const css = cssDefinitions(this.eligian, document, params.position);
    if (css) return css;
    return super.getDefinition(document, params, cancelToken);
  }

  /** The shader file when it exists on disk; otherwise Langium's default. */
  private async shaderDefinition(
    document: LangiumDocument,
    shader: ShaderPath,
    params: DefinitionParams,
    cancelToken?: CancellationToken
  ): Promise<LocationLink[] | undefined> {
    const targetUri = resolveImportPathToUri(document.uri.toString(), shader.importNode.path);
    const isFile = await stat(uriToFsPath(targetUri)).then(
      s => s.isFile(),
      () => false
    );
    if (!isFile) return super.getDefinition(document, params, cancelToken);
    return [
      {
        originSelectionRange: shader.pathNode.range,
        targetUri,
        targetRange: ZERO,
        targetSelectionRange: ZERO,
      },
    ];
  }
}

export class EligianReferencesProvider extends DefaultReferencesProvider {
  override findReferences(
    document: LangiumDocument,
    params: ReferenceParams,
    cancelToken?: CancellationToken
  ): MaybePromise<Location[]> {
    const symbol = symbolAt(document, params.position);
    if (!symbol) return super.findReferences(document, params, cancelToken);
    const { declaration, references } = timelineNameTokens(symbol.program, symbol.name);
    const uri = document.uri.toString();
    return [
      ...(params.context.includeDeclaration && declaration ? [declaration] : []),
      ...references,
    ].map(token => ({ uri, range: token.range }));
  }
}

const nameNodeAt = (document: LangiumDocument, position: Position): CstNode | undefined => {
  const root = document.parseResult.value.$cstNode;
  return (
    root && CstUtils.findDeclarationNodeAtOffset(root, document.textDocument.offsetAt(position))
  );
};

const aliasedImports = (document: LangiumDocument): ActionImport[] => {
  const root = document.parseResult.value;
  const imports = isProgram(root) ? root.statements.filter(isLibraryImport) : [];
  return imports.flatMap(({ actions }) => actions).filter(({ alias }) => alias !== undefined);
};

const importAliases = (document: LangiumDocument): ReadonlySet<string> =>
  new Set(aliasedImports(document).map(({ alias }) => alias!));

/** With the cursor on an alias, at its import or where it is used: that name, in this file only. */
function renameImportAlias(
  document: LangiumDocument,
  { position, newName, textDocument }: RenameParams
): WorkspaceEdit | undefined {
  const root = document.parseResult.value;
  const leaf = nameNodeAt(document, position);
  if (!leaf) return undefined;
  const found = aliasedImports(document).find(({ alias }) => alias === leaf.text);
  const declared = found && GrammarUtils.findNodeForProperty(found.$cstNode, 'alias');
  if (!found || !declared) return undefined;
  const uses = AstUtils.streamAst(root)
    .flatMap(node => AstUtils.streamReferences(node))
    .filter(
      ({ reference }) =>
        reference.$refText === found.alias &&
        'ref' in reference &&
        reference.ref === found.action.ref &&
        reference !== found.action
    )
    .flatMap(({ reference }) => (reference.$refNode ? [reference.$refNode.range] : []))
    .toArray();
  const ranges = [declared.range, ...uses];
  const isHere = ranges.some(
    ({ start, end }) =>
      start.line === leaf.range.start.line &&
      start.character <= leaf.range.start.character &&
      end.character >= leaf.range.end.character
  );
  return isHere
    ? { changes: { [textDocument.uri]: ranges.map(range => ({ range, newText: newName })) } }
    : undefined;
}

export class EligianRenameProvider extends DefaultRenameProvider {
  private readonly documents: LangiumDocuments;

  constructor(services: EligianServices) {
    super(services);
    this.documents = services.shared.workspace.LangiumDocuments;
  }

  override async rename(
    document: LangiumDocument,
    params: RenameParams,
    cancelToken?: CancellationToken
  ): Promise<WorkspaceEdit | undefined> {
    const symbol = symbolAt(document, params.position);
    if (!symbol) {
      return (
        renameImportAlias(document, params) ??
        this.withoutAliases(
          await super.rename(document, params, cancelToken),
          nameNodeAt(document, params.position)?.text
        )
      );
    }
    const problem = invalidTimelineName(params.newName);
    if (problem) throw new Error(problem);
    if (params.newName !== symbol.name && timelineNamed(symbol.program, params.newName)) {
      throw new Error(`A timeline named '${params.newName}' already exists`);
    }
    return {
      changes: {
        [document.uri.toString()]: renameTimelineEdits(symbol.program, symbol.name, params.newName),
      },
    };
  }

  /** Langium writes the new name over every reference, also one that goes by the alias of an import. */
  private withoutAliases(
    edit: WorkspaceEdit | undefined,
    renamed: string | undefined
  ): WorkspaceEdit | undefined {
    if (!edit?.changes) return edit;
    const changes = Object.entries(edit.changes).map(([uri, edits]) => {
      const document = this.documents.getDocument(URI.parse(uri));
      const aliases = document ? importAliases(document) : new Set<string>();
      return [
        uri,
        edits.filter(({ range }) => {
          const name = document?.textDocument.getText(range);
          return name === renamed || name === undefined || !aliases.has(name);
        }),
      ] as const;
    });
    return { ...edit, changes: Object.fromEntries(changes) };
  }

  override prepareRename(
    document: LangiumDocument,
    params: TextDocumentPositionParams,
    cancelToken?: CancellationToken
  ): MaybePromise<Range | undefined> {
    const symbol = symbolAt(document, params.position);
    return symbol ? innerRange(symbol.token) : super.prepareRename(document, params, cancelToken);
  }
}
