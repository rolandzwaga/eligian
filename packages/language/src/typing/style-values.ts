/**
 * What a program writes in the styles of elements (spec 071): the fields of `setStyle`, `animate`
 * and `tween`, also those that an action gets from a call. Whether CSS takes them is for
 * ../css/style-check.ts, which has css-tree.
 */
import { type AstNode, AstUtils } from 'langium';
import {
  type Expression,
  isArrayLiteral,
  isExpression,
  isObjectProperty,
  isOperationCall,
  isParameterReference,
  isStaggerBlock,
  type ObjectProperty,
  type Program,
} from '../generated/ast.js';
import { conditionsAround } from './branch-conditions.js';
import { canHold } from './conditions.js';
import { typeOf } from './expression-types.js';
import { askedAt, calledAction, type ParameterUse } from './parameter-uses.js';

export type StyleOperation = 'setStyle' | 'animate' | 'tween';

/** The parameters that are an object of styles */
const INPUTS: Readonly<Record<StyleOperation, readonly string[]>> = {
  setStyle: ['properties'],
  animate: ['animationProperties'],
  tween: ['from', 'to'],
};

export interface StyleValue {
  readonly operation: StyleOperation;
  /** The CSS property, as it is written: `fontSize`, `font-size` */
  readonly property: string;
  /** The field that names the property, when it is written in the same place */
  readonly field?: ObjectProperty;
  readonly expression: Expression;
  /** When it is known */
  readonly value?: string | number | boolean;
  /** The action that hands it over */
  readonly action?: string;
}

const isStyleOperation = (name: string): name is StyleOperation => name in INPUTS;

/** The property that a use is about: `to.opacity`, `to.keyframes.50%.opacity` */
function propertyOf({ receiver, input, depth }: ParameterUse): string | undefined {
  if (!isStyleOperation(receiver)) return undefined;
  const [parameter, ...fields] = input.split('.');
  if (!INPUTS[receiver].includes(parameter)) return undefined;
  // The first ones are fields of the value that the action got
  const own = fields.slice(depth);
  const inStep = receiver === 'tween' && own.length > 1 && own[0] === 'keyframes';
  const names = inStep ? own.slice(/^[\d.]+%$/.test(own[1]) ? 2 : 1) : own;
  return names.length === 1 ? names[0] : undefined;
}

/** The program, and the libraries whose actions it reaches */
function rootsOf(program: Program): readonly AstNode[] {
  const roots = new Set<AstNode>([program]);
  // A Set gives what is added on the way too
  for (const root of roots) {
    for (const node of AstUtils.streamAst(root)) {
      const action = isOperationCall(node) ? calledAction(node) : undefined;
      if (action) roots.add(AstUtils.findRootNode(action));
    }
  }
  return [...roots];
}

/** Where a value of its own stands: an argument, a field, or an item */
const isValue = (node: AstNode): node is Expression =>
  isExpression(node) &&
  (isOperationCall(node.$container) ||
    isObjectProperty(node.$container) ||
    isArrayLiteral(node.$container) ||
    isStaggerBlock(node.$container));

function valuesAt(expression: Expression): readonly StyleValue[] {
  const around = conditionsAround(expression);
  const type = typeOf(expression);
  const { $container: container } = expression;
  const call = AstUtils.getContainerOfType(expression, isOperationCall);
  const action = call && calledAction(call)?.name;
  const found = new Map<string, StyleValue>();
  for (const use of askedAt(expression)) {
    const { receiver, when } = use;
    const property = propertyOf(use);
    if (property === undefined || !isStyleOperation(receiver)) continue;
    // `left: [50, "linear"]`: the second is an easing
    const isPair = isArrayLiteral(container) && isObjectProperty(container.$container);
    if (receiver === 'animate' && isPair) continue;
    if (canHold(when) !== 'possible' || canHold(when, around) === 'impossible') continue;
    found.set(`${receiver} ${property}`, {
      operation: receiver,
      property,
      expression,
      ...(isObjectProperty(container) && container.key === property && { field: container }),
      // What a parameter with one fixed value is given, is checked at the call
      ...(type.kind === 'literal' && !isParameterReference(expression) && { value: type.value }),
      ...(action !== undefined && { action }),
    });
  }
  return [...found.values()];
}

export const styleValues = (program: Program): readonly StyleValue[] =>
  rootsOf(program).flatMap(root =>
    AstUtils.streamAst(root).filter(isValue).flatMap(valuesAt).toArray()
  );
