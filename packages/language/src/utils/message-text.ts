/**
 * Where the text of a message ends up as HTML (spec 067, D5).
 *
 * Who sends a message decides what is in it, and `setElementContent` reads HTML: a text such as
 * `<img onerror=…>` runs a script in the page that receives it. So the handler of a message may
 * not pass its text there, also not through a constant, a concatenation, the operation data, a
 * loop or an action. `setElementText` writes it as plain text. What is not followed: text that is
 * first stored in global data, that is broadcast to another event action, or that a host operation
 * or a custom function gives back.
 */

import { type AstNode, AstUtils } from 'langium';
import { getOperationSignature } from '../compiler/operations/index.js';
import {
  type ActionDefinition,
  type EventActionDefinition,
  type Expression,
  isArrayLiteral,
  isBinaryExpression,
  isBooleanLiteral,
  isForStatement,
  isIfStatement,
  isObjectLiteral,
  isOperationCall,
  isParameterReference,
  isPropertyChainReference,
  isSystemPropertyReference,
  isVariableDeclaration,
  isVariableReference,
  isWithStatement,
  type OperationCall,
  type OperationStatement,
} from '../generated/ast.js';
import { getOperationCallName } from './operation-call-utils.js';
import { operationListsOf } from './operation-lists.js';

/** The operation and the parameter of it that reads HTML. */
const HTML_OPERATION = 'setElementContent';
const HTML_PARAMETER = 'template';

/** An argument in a handler whose text ends up as HTML. */
export interface MessageTextAsHtml {
  /** The argument; the call when it takes the text from the operation data */
  readonly argument: Expression | OperationCall;
  /** The actions between the argument and `setElementContent`; none when it is a direct one. */
  readonly through: readonly string[];
}

/** The operations whose output has the text of their arguments in it. */
const TEXT_OPERATIONS: ReadonlySet<string> = new Set([
  'concatenateStrings',
  'formatText',
  'replaceString',
  'replaceText',
  'splitString',
  'substringText',
]);

/** Where the text of a message is, at one place in a list of operations. */
interface TextPlaces {
  /** The parameters that have it */
  readonly parameters: ReadonlySet<string>;
  /** The properties of the operation data that have it */
  readonly data: ReadonlySet<string>;
  /** The loops around the place whose item has it, by the name of the item */
  readonly items: ReadonlySet<string>;
  /** The constants of the action that have it */
  readonly constants: ReadonlySet<AstNode>;
}

const NOWHERE: ReadonlySet<never> = new Set();

/** `set` with or without `names`; the same set when that changes nothing. */
function put<T>(set: ReadonlySet<T>, names: readonly T[], present: boolean): ReadonlySet<T> {
  if (names.every(name => set.has(name) === present)) return set;
  return new Set(present ? [...set, ...names] : [...set].filter(name => !names.includes(name)));
}

/** Whether `expression` has text of a message in it. */
function hasText(expression: AstNode | undefined, places: TextPlaces): boolean {
  if (expression === undefined) return false;
  const inside = (node: AstNode | undefined) => hasText(node, places);
  if (isParameterReference(expression)) {
    return places.parameters.has(expression.parameter?.$refText);
  }
  if (isPropertyChainReference(expression)) {
    const [name] = expression.properties;
    if (expression.scope === 'scope') return name === CURRENT_ITEM && places.items.has(name);
    return (
      expression.scope === 'operationdata' && (places.parameters.has(name) || places.data.has(name))
    );
  }
  if (isSystemPropertyReference(expression)) return places.items.has(expression.name);
  if (isVariableReference(expression)) {
    const declaration = expression.variable?.ref;
    return declaration !== undefined && places.constants.has(declaration);
  }
  if (isBinaryExpression(expression) && ['+', '&&', '||'].includes(expression.op)) {
    return inside(expression.left) || inside(expression.right);
  }
  if (isArrayLiteral(expression)) return expression.elements.some(inside);
  if (isObjectLiteral(expression)) return expression.properties.some(({ value }) => inside(value));
  return false;
}

/** The item of the innermost loop, whatever its name. */
const CURRENT_ITEM = 'currentItem';

/** What a built-in or host operation leaves in the operation data. */
function afterOperation(call: OperationCall, name: string, places: TextPlaces): TextPlaces {
  const [first, second] = call.args;
  if (name === 'setOperationData') {
    if (!isObjectLiteral(first)) return places;
    const replaces = isBooleanLiteral(second) && second.value;
    return first.properties.reduce<TextPlaces>(
      (next, { key, value }) => ({ ...next, data: put(next.data, [key], hasText(value, places)) }),
      replaces ? { ...places, data: NOWHERE } : places
    );
  }
  const signature = getOperationSignature(name, call);
  const outputs = (signature?.outputs ?? []).map(output => output.name);
  // An input that is left out comes from the operation data
  const carries =
    TEXT_OPERATIONS.has(name) &&
    (call.args.some(argument => hasText(argument, places)) ||
      (signature?.parameters ?? []).some(input => places.data.has(input.name)));
  return { ...places, data: put(places.data, outputs, carries) };
}

/** The places after one of two ways was taken. */
const either = (one: TextPlaces, other: TextPlaces): TextPlaces => ({
  ...one,
  data: put(one.data, [...other.data], true),
});

type FindAction = (name: string, call: AstNode) => ActionDefinition | undefined;

/** The arguments in `owner` that bring the text of its parameters `names` into HTML. */
function argumentsAsHtml(
  owner: ActionDefinition | EventActionDefinition,
  names: readonly string[],
  findAction: FindAction,
  visited: ReadonlySet<string>
): MessageTextAsHtml[] {
  // A loop is walked twice
  const found = new Map<AstNode, MessageTextAsHtml>();

  const atCall = (call: OperationCall, places: TextPlaces): TextPlaces => {
    const name = getOperationCallName(call);
    if (!name) return places;
    const action = findAction(name, call);
    if (!action) {
      const html = getOperationSignature(name, call)?.parameters.findIndex(
        parameter => parameter.name === HTML_PARAMETER
      );
      const template = call.args[html ?? -1];
      const isText = template ? hasText(template, places) : places.data.has(HTML_PARAMETER);
      const argument = template ?? call;
      if (name === HTML_OPERATION && isText) found.set(argument, { argument, through: [] });
      return afterOperation(call, name, places);
    }
    for (const [index, argument] of call.args.entries()) {
      const parameter = action.parameters[index]?.name;
      const key = `${AstUtils.getDocument(action).uri}#${action.name}.${parameter}`;
      if (!parameter || visited.has(key) || !hasText(argument, places)) continue;
      const [inside] = argumentsAsHtml(action, [parameter], findAction, new Set([...visited, key]));
      if (inside) found.set(argument, { argument, through: [action.name, ...inside.through] });
    }
    return places;
  };

  const walk = (statements: readonly OperationStatement[], before: TextPlaces): TextPlaces =>
    statements.reduce((places, statement) => {
      if (isOperationCall(statement)) return atCall(statement, places);
      if (isVariableDeclaration(statement)) {
        const constants = put(places.constants, [statement], hasText(statement.value, places));
        return { ...places, constants };
      }
      if (isIfStatement(statement)) {
        return either(walk(statement.thenOps, places), walk(statement.elseOps, places));
      }
      if (isWithStatement(statement)) return walk(statement.body, places);
      if (isForStatement(statement)) {
        const carries = hasText(statement.collection, places);
        const items = put(places.items, [CURRENT_ITEM, statement.itemName], carries);
        // Again with what the first time left in the operation data
        const once = either(places, walk(statement.body, { ...places, items }));
        const twice = walk(statement.body, { ...once, items });
        return { ...either(once, twice), items: places.items };
      }
      for (const call of AstUtils.streamAst(statement).filter(isOperationCall)) {
        atCall(call, places);
      }
      return places;
    }, before);

  const parameters = new Set(names);
  const start = { parameters, data: NOWHERE, items: NOWHERE, constants: NOWHERE };
  for (const { statements } of operationListsOf(owner)) walk(statements, start);
  return [...found.values()];
}

/**
 * The arguments in the handler of a message that end up as HTML; `texts` are its text parameters.
 * `findAction` resolves a call in the scope of the document it is written in.
 */
export const messageTextAsHtml = (
  handler: EventActionDefinition,
  texts: readonly string[],
  findAction: FindAction
): MessageTextAsHtml[] =>
  texts.length === 0 ? [] : argumentsAsHtml(handler, texts, findAction, NOWHERE);
