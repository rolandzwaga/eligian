/**
 * What is known while the steps of an event are followed into the actions that it calls (spec 071):
 * which expression of the program an expression in an action stands for.
 */
import {
  type ActionDefinition,
  type Expression,
  type IfStatement,
  isEndableActionDefinition,
  isObjectLiteral,
  isParameterReference,
  isPropertyChainReference,
  isVariableDeclaration,
  isVariableReference,
  type OperationCall,
  type OperationStatement,
  type VariableDeclaration,
} from '../generated/ast.js';
import { changedNames, conditionOf, fillingOf } from './branch-conditions.js';
import { all, type Condition, canHold, type Filling, fillIn, not, sameName } from './conditions.js';
import { implicitArguments } from './parameter-uses.js';

/** An expression, and the event or action that it is written in */
interface Written {
  readonly expression: Expression;
  readonly scope: Scope;
}

/** What is known inside an action that is called, or in the event itself */
export interface Scope {
  readonly given: ReadonlyMap<string, Written>;
  /** The names that the action itself gives another value */
  readonly changed: ReadonlySet<string>;
  /** The actions that are being followed, the last one around this */
  readonly actions: readonly ActionDefinition[];
}

export const EVENT: Scope = { given: new Map(), changed: new Set(), actions: [] };

/** Where `expression` was written, or what it has at `fields`; undefined when that is not known */
export function writtenAt(
  expression: Expression,
  scope: Scope,
  fields: readonly string[] = [],
  constants: ReadonlySet<VariableDeclaration> = new Set()
): Written | undefined {
  const given = ([name, ...inner]: readonly string[]) => {
    const argument = scope.changed.has(name) ? undefined : scope.given.get(name);
    return argument && writtenAt(argument.expression, argument.scope, [...inner, ...fields]);
  };
  if (isParameterReference(expression)) return given([expression.parameter?.$refText ?? '']);
  if (isPropertyChainReference(expression)) {
    return expression.scope === 'operationdata' ? given(expression.properties) : undefined;
  }
  const [field, ...rest] = fields;
  if (field === undefined) return { expression, scope };
  if (isVariableReference(expression)) {
    const constant = expression.variable?.ref;
    return isVariableDeclaration(constant) && !constants.has(constant)
      ? writtenAt(constant.value, scope, fields, new Set([...constants, constant]))
      : undefined;
  }
  const property = isObjectLiteral(expression)
    ? expression.properties.find(({ key }) => key === field)
    : undefined;
  return property && writtenAt(property.value, scope, rest, constants);
}

/** The condition of an `if` in `scope`, about what is written there and about `$globaldata` */
const conditionIn = (condition: Expression, scope: Scope): Condition =>
  fillIn(conditionOf(condition), (name): Filling | undefined => {
    if (name.startsWith('$globaldata.')) return sameName(name);
    const [parameter, ...fields] = name.split('.');
    const argument = scope.changed.has(parameter) ? undefined : scope.given.get(parameter);
    const written = argument && writtenAt(argument.expression, argument.scope, fields);
    const filling = written && fillingOf(written.expression);
    const isOpen = filling && 'sum' in filling && filling.sum.names.size > 0;
    return isOpen ? undefined : filling;
  });

/** An `if` inside the other ways that are taken: which of its blocks can be reached, and when */
export const waysOf = (
  { condition, thenOps, elseOps }: IfStatement,
  scope: Scope,
  facts: Condition
): readonly { readonly steps: readonly OperationStatement[]; readonly facts: Condition }[] => {
  const when = conditionIn(condition, scope);
  return [
    { steps: thenOps, facts: all(facts, when) },
    { steps: elseOps, facts: all(facts, not(when)) },
  ].filter(way => canHold(way.facts) !== 'impossible');
};

export const stepsOf = (action: ActionDefinition): readonly OperationStatement[] =>
  isEndableActionDefinition(action) ? action.startOperations : action.operations;

/** What is known in `action` when `call`, which is in `scope`, starts it. `item`: what a `stagger` gives the first parameter */
export function scopeOf(
  action: ActionDefinition,
  call: OperationCall,
  scope: Scope,
  item?: Expression
): Scope {
  const implicit = implicitArguments(call);
  const given = action.parameters.flatMap(({ name }, index) => {
    const expression = index < implicit ? item : call.args[index - implicit];
    return expression ? [[name, { expression, scope }] as const] : [];
  });
  return {
    given: new Map(given),
    changed: changedNames(action),
    actions: [...scope.actions, action],
  };
}
