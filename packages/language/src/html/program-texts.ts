/**
 * What a program says that can end up in the page (spec 071): its strings, those of its libraries,
 * and the HTML, JSON and code that it reaches. Without its selectors, its stylesheets and its
 * layout: those say what is there, or what it looks for.
 */
import { AstUtils, URI } from 'langium';
import { cssStringsOf } from '../css/css-strings.js';
import type { EligianServices } from '../eligian-module.js';
import {
  isArrayLiteral,
  isDefaultImport,
  isLibrary,
  isObjectProperty,
  isOperationCall,
  isProgram,
  isStringLiteral,
  type Library,
  type Program,
} from '../generated/ast.js';
import { argumentTextKind } from '../typing/parameter-uses.js';
import { getOperationCallName } from '../utils/operation-call-utils.js';
import { resolveImportPathToUri } from '../utils/path-utils.js';
import { programFiles, readFromDisk } from '../utils/program-files.js';

/** The strings of a source file that are no selector, translation key or route, and the field names */
function stringsOf(root: Program | Library): string[] {
  const looksUp = new Set(
    AstUtils.streamAst(root)
      .flatMap(cssStringsOf)
      .filter(({ role }) => role === 'selector')
      .map(({ token }) => token)
  );
  return AstUtils.streamAst(root)
    .flatMap(node => {
      if (isObjectProperty(node)) return [String(node.key)];
      if (!isStringLiteral(node) || (node.$cstNode && looksUp.has(node.$cstNode))) return [];
      // `["#a", "#b"]` in a list that is not followed
      if (/^[#.][\w-]+$/.test(node.value)) return [];
      const { $container: call, $containerIndex: index } = node;
      // `getAttributesFromElement(["title"])` only reads it
      const list = isArrayLiteral(call) ? call.$container : undefined;
      if (isOperationCall(list) && getOperationCallName(list) === 'getAttributesFromElement') {
        return [];
      }
      const kind =
        isOperationCall(call) && index !== undefined ? argumentTextKind(call, index) : undefined;
      return kind === undefined || kind === 'selector' || kind === 'className' ? [node.value] : [];
    })
    .toArray();
}

/** Each on its own, between quotes: `"item-" + i` can be `item-1` */
const quoted = (root: Program | Library) => stringsOf(root).map(text => `"${text}"`);

export function programTexts(
  services: EligianServices,
  program: Program,
  documentUri: string
): readonly string[] {
  const documents = services.shared.workspace.LangiumDocuments;
  const layouts = program.statements.flatMap(statement =>
    isDefaultImport(statement) && statement.type === 'layout'
      ? [URI.parse(resolveImportPathToUri(documentUri, statement.path)).fsPath]
      : []
  );
  const files = programFiles(URI.parse(documentUri).fsPath, file => {
    // What is open in the editor can differ from the file
    const uri = URI.file(file);
    return documents.hasDocument(uri)
      ? documents.getDocument(uri)?.textDocument.getText()
      : readFromDisk(file);
  });
  const others = [...files].flatMap(([file, text]) => {
    if (text === undefined || /\.css$/i.test(file) || layouts.includes(file)) return [];
    const root = documents.getDocument(URI.file(file))?.parseResult.value;
    if (root === program) return [];
    return isProgram(root) || isLibrary(root) ? quoted(root) : [text];
  });

  return [...quoted(program), ...others];
}
