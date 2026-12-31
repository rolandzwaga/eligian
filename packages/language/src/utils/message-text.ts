/**
 * Where the text of a message ends up as HTML (spec 067, D5).
 *
 * Who sends a message decides what is in it, and `setElementContent` reads HTML: a text such as
 * `<img onerror=…>` runs a script in the page that receives it. So the handler of a message may
 * not pass its text there, also not through a constant, a concatenation or an action.
 * `setElementText` writes it as plain text. Text that is first stored in global data is not
 * followed.
 */

import { type AstNode, AstUtils } from 'langium';
import { getOperationSignature } from '../compiler/operations/index.js';
import {
  type ActionDefinition,
  type EventActionDefinition,
  type Expression,
  isBinaryExpression,
  isOperationCall,
  isParameterReference,
  isPropertyChainReference,
  isVariableDeclaration,
  isVariableReference,
} from '../generated/ast.js';
import { getOperationCallName } from './operation-call-utils.js';
import { operationListsOf } from './operation-lists.js';

/** The operation and the parameter of it that reads HTML. */
const HTML_OPERATION = 'setElementContent';
const HTML_PARAMETER = 'template';

/** An argument in a handler whose text ends up as HTML. */
export interface MessageTextAsHtml {
  readonly argument: Expression;
  /** The actions between the argument and `setElementContent`; none when it is a direct one. */
  readonly through: readonly string[];
}

/** Whether `expression` has text of one of the parameters `names` in it. */
function hasTextOf(
  expression: AstNode | undefined,
  names: ReadonlySet<string>,
  visiting: ReadonlySet<AstNode> = new Set()
): boolean {
  if (expression === undefined) return false;
  if (isParameterReference(expression)) return names.has(expression.parameter?.$refText);
  if (isPropertyChainReference(expression)) {
    return expression.scope === 'operationdata' && names.has(expression.properties[0]);
  }
  if (isVariableReference(expression)) {
    const declaration = expression.variable?.ref;
    if (!isVariableDeclaration(declaration) || visiting.has(declaration)) return false;
    return hasTextOf(declaration.value, names, new Set([...visiting, declaration]));
  }
  if (isBinaryExpression(expression) && ['+', '&&', '||'].includes(expression.op)) {
    return [expression.left, expression.right].some(side => hasTextOf(side, names, visiting));
  }
  return false;
}

/**
 * The arguments in `owner` that bring the text of its parameters `names` into HTML.
 * `findAction` resolves a call in the scope of the document it is written in.
 */
function argumentsAsHtml(
  owner: ActionDefinition | EventActionDefinition,
  names: ReadonlySet<string>,
  findAction: (name: string, call: AstNode) => ActionDefinition | undefined,
  visited: ReadonlySet<string>
): MessageTextAsHtml[] {
  const calls = operationListsOf(owner)
    .flatMap(({ statements }) => statements)
    .flatMap(statement => [...AstUtils.streamAst(statement)])
    .filter(isOperationCall);
  return calls.flatMap(call => {
    const name = getOperationCallName(call);
    const args = call.args.map((argument, index) => ({ argument, index }));
    const texts = args.filter(({ argument }) => hasTextOf(argument, names));
    if (!name || texts.length === 0) return [];
    const action = findAction(name, call);
    if (!action) {
      const html = getOperationSignature(name, call)?.parameters.findIndex(
        parameter => parameter.name === HTML_PARAMETER
      );
      return name === HTML_OPERATION
        ? texts
            .filter(({ index }) => index === html)
            .map(({ argument }) => ({ argument, through: [] }))
        : [];
    }
    return texts.flatMap(({ argument, index }) => {
      const parameter = action.parameters[index]?.name;
      const key = `${AstUtils.getDocument(action).uri}#${action.name}.${parameter}`;
      if (!parameter || visited.has(key)) return [];
      const [inside] = argumentsAsHtml(
        action,
        new Set([parameter]),
        findAction,
        new Set([...visited, key])
      );
      return inside ? [{ argument, through: [action.name, ...inside.through] }] : [];
    });
  });
}

/** The arguments in the handler of a message that end up as HTML; `texts` are its text parameters. */
export const messageTextAsHtml = (
  handler: EventActionDefinition,
  texts: readonly string[],
  findAction: (name: string, call: AstNode) => ActionDefinition | undefined
): MessageTextAsHtml[] =>
  texts.length === 0 ? [] : argumentsAsHtml(handler, new Set(texts), findAction, new Set());
