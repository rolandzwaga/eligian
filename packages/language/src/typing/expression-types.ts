/** The type of an expression, as far as it is known before the presentation plays (spec 070). */
import { type AstNode, AstUtils } from 'langium';
import { constantsReferencedBy, evaluateExpression } from '../compiler/expression-evaluator.js';
import {
  type Expression,
  isActionDefinition,
  isArrayLiteral,
  isEventActionDefinition,
  isForStatement,
  isObjectLiteral,
  isOperationCall,
  isPropertyChainReference,
  isStaggerBlock,
  isSystemPropertyReference,
  isVariableReference,
  type OperationCall,
  type Parameter,
  type PropertyChainReference,
  type VariableDeclaration,
} from '../generated/ast.js';
import { handlerArguments } from '../utils/message-scope.js';
import { getOperationCallName } from '../utils/operation-call-utils.js';
import { engineScopeType } from '../utils/scope-names.js';
import { findSimilar } from '../utils/similar-names.js';
import { eventArguments } from './events.js';
import { type Store, sharedType } from './shared-data.js';
import { stepType } from './step-types.js';
import {
  ANY,
  annotated,
  base,
  fieldOf,
  itemType,
  jsonType,
  literal,
  named,
  type Type,
} from './types.js';

const COMPARISONS: ReadonlySet<string> = new Set(['==', '!=', '<', '<=', '>', '>=']);

/** The type a parameter is declared with: its annotation, or the event or message that its action handles. */
export function declaredType(parameter: Parameter | undefined): Type {
  if (!parameter) return ANY;
  if (parameter.type) return annotated(parameter.type);
  const handler = parameter.$container;
  if (!isEventActionDefinition(handler)) return ANY;
  const message = handler.message?.ref;
  const given = message ? handlerArguments(message) : eventArguments(handler.eventName ?? '');
  return given?.[parameter.$containerIndex ?? 0]?.type ?? ANY;
}

/**
 * The elements of the list that `expression` is, each with the place to report it: the element
 * itself, or the reference to the constant that has the list. Empty for what is no written list.
 */
export function itemsOf(
  expression: Expression
): readonly { readonly value: Expression; readonly node: Expression }[] {
  if (isArrayLiteral(expression)) {
    return expression.elements.map(value => ({ value, node: value }));
  }
  const constant = isVariableReference(expression) ? expression.variable?.ref?.value : undefined;
  return isArrayLiteral(constant)
    ? constant.elements.map(value => ({ value, node: expression }))
    : [];
}

/** What `@@item.a.b` and `$operationdata.parameter.a.b` read */
export type Read = {
  /** The names after the value that it starts with */
  readonly fields: readonly string[];
} & (
  | { readonly collection: Expression; readonly parameter?: undefined }
  | { readonly parameter: Parameter; readonly collection?: undefined }
);

/** The list whose item `@@name` is at `node` */
function collectionOf(node: AstNode, name: string): Expression | undefined {
  for (let at: AstNode | undefined = node; at?.$container; at = at.$container) {
    const container: AstNode = at.$container;
    const isLoop = isForStatement(container) && at.$containerProperty === 'body';
    if (isLoop && (name === container.itemName || name === 'currentItem')) {
      return container.collection;
    }
    if (isStaggerBlock(container) && at.$containerProperty !== 'items') {
      return name === 'item' || name === 'currentItem' ? container.items : undefined;
    }
  }
  return undefined;
}

/** The names that `setOperationData({ … })` and `setData({ "$operationdata.…": … })` write */
export function writtenNames(call: OperationCall): readonly string[] {
  const name = getOperationCallName(call);
  const [data] = call.args;
  if (!['setOperationData', 'setData', 'evaluate'].includes(name) || !isObjectLiteral(data))
    return [];
  return data.properties.map(({ key }) => String(key).replace(/^\$operationdata\./, ''));
}

/** Whether `action` gives its parameter `name` another value, or others of its fields */
const isWritten = (action: AstNode, name: string): boolean =>
  AstUtils.streamAllContents(action)
    .filter(isOperationCall)
    .some(call => writtenNames(call).some(written => written.split('.')[0] === name));

/** What `expression` reads; undefined when it reads something else, or what the action wrote. */
export function readOf(expression: Expression): Read | undefined {
  if (isSystemPropertyReference(expression)) {
    const collection = collectionOf(expression, expression.name);
    return collection && { collection, fields: expression.properties };
  }
  if (!isPropertyChainReference(expression)) return undefined;
  const [name, ...fields] = expression.properties;
  if (expression.scope === 'scope' && name === 'currentItem') {
    const collection = collectionOf(expression, name);
    return collection && { collection, fields };
  }
  if (expression.scope !== 'operationdata' || fields.length === 0) return undefined;
  const action = AstUtils.getContainerOfType(expression, isActionDefinition);
  const parameter = action?.parameters.find(each => each.name === name);
  return parameter && action && !isWritten(action, name) ? { parameter, fields } : undefined;
}

/** The name that `$globaldata.card.title` and `$scope.variables.card.title` read, and the fields of it */
export function sharedRead({
  scope,
  properties,
}: PropertyChainReference):
  | { readonly store: Store; readonly name: string; readonly fields: readonly string[] }
  | undefined {
  const isVariable = scope === 'scope' && properties[0] === 'variables';
  if (!isVariable && scope !== 'globaldata') return undefined;
  const [name, ...fields] = isVariable ? properties.slice(1) : properties;
  return name === undefined
    ? undefined
    : { store: isVariable ? 'variables' : 'globaldata', name, fields };
}

/** What a chain starts with, and the names after that; undefined when that is not known */
export function chainOf(
  expression: Expression,
  constants?: ReadonlySet<VariableDeclaration>
): { readonly start: Type; readonly fields: readonly string[] } | undefined {
  const read = readOf(expression);
  if (read) return { start: startOf(read, constants), fields: read.fields };
  if (isSystemPropertyReference(expression)) {
    return { start: named(engineScopeType(expression.name) ?? 'any'), fields: [] };
  }
  if (!isPropertyChainReference(expression)) return undefined;
  const [name] = expression.properties;
  const shared = sharedRead(expression);
  if (shared) {
    const start = sharedType(expression, shared.store, shared.name, value =>
      typeOf(value, constants)
    );
    return start && { start, fields: shared.fields };
  }
  if (expression.scope === 'scope') {
    return { start: named(engineScopeType(name) ?? 'any'), fields: [] };
  }
  const start = expression.scope === 'operationdata' ? stepType(expression) : undefined;
  return start && { start, fields: expression.properties.slice(1) };
}

const startOf = (read: Read, constants?: ReadonlySet<VariableDeclaration>): Type =>
  read.parameter ? declaredType(read.parameter) : itemType(typeOf(read.collection, constants));

/** The first field that `expression` reads and that is not there, with the fields that are */
export function unknownField(
  expression: Expression
): { readonly name: string; readonly names: readonly string[] } | undefined {
  const chain = chainOf(expression);
  if (!chain) return undefined;
  let type = chain.start;
  for (const name of chain.fields) {
    const field = fieldOf(type, name);
    if (!field.found) return { name, names: field.names };
    const names = type.kind === 'object' && type.isNamed ? Object.keys(type.fields ?? {}) : [];
    if (names.length > 0 && !names.includes(name) && findSimilar(name, names).length > 0) {
      return { name, names };
    }
    type = field.type;
  }
  return undefined;
}

/** The value of `300 * 2` and `-@step`, when it is written */
function knownValue(expression: Expression): Type | undefined {
  const { canEvaluate, value } = evaluateExpression(expression, constantsReferencedBy(expression));
  const isSimple = ['string', 'number', 'boolean'].includes(typeof value);
  return canEvaluate && isSimple ? literal(value as string | number | boolean) : undefined;
}

/**
 * `constants`: the constants that are being followed, because one that refers to itself has no type
 * (its own check reports it).
 */
export function typeOf(
  expression: Expression | undefined,
  constants: ReadonlySet<VariableDeclaration> = new Set()
): Type {
  const of = (part: Expression | undefined) => typeOf(part, constants);
  switch (expression?.$type) {
    case 'StringLiteral':
    case 'NumberLiteral':
      return literal(expression.value);
    case 'BooleanLiteral':
      return literal(String(expression.value) === 'true');
    // `2s` is a number of seconds
    case 'TimeValue':
      return base('number');
    case 'ObjectLiteral':
      return {
        kind: 'object',
        fields: Object.fromEntries(
          expression.properties.map(({ key, value }) => [key, { type: of(value) }])
        ),
      };
    case 'ArrayLiteral':
      return { kind: 'list', items: expression.elements.map(of) };
    case 'VariableReference': {
      const constant = expression.variable?.ref;
      if (!constant || constants.has(constant)) return ANY;
      return typeOf(constant.value, new Set([...constants, constant]));
    }
    case 'ParameterReference':
      return declaredType(expression.parameter?.ref);
    case 'SystemPropertyReference':
    case 'PropertyChainReference': {
      const chain = chainOf(expression, constants);
      if (!chain) return ANY;
      return chain.fields.reduce((type: Type, name) => {
        const field = fieldOf(type, name);
        return field.found ? field.type : ANY; // `unknownField` reports it
      }, chain.start);
    }
    case 'UnaryExpression':
      return knownValue(expression) ?? base(expression.op === '!' ? 'boolean' : 'number');
    case 'BinaryExpression': {
      const { op } = expression;
      const value = knownValue(expression);
      if (value) return value;
      if (COMPARISONS.has(op)) return base('boolean');
      if (op !== '+' && op !== '&&' && op !== '||') return base('number');
      const sides = [jsonType(of(expression.left)), jsonType(of(expression.right))];
      if (op === '+') {
        return base(sides.includes('string') ? 'string' : 'number');
      }
      // `&&` and `||` give one of their sides
      return sides.every(side => side === 'boolean') ? base('boolean') : ANY;
    }
    default:
      return ANY;
  }
}
