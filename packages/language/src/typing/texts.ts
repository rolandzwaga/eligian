/**
 * The texts that an expression can be where a step is followed (spec 072, phase 5): `"#card-" + n`
 * in an action that is called with 7 is `#card-7`, and in a loop over `[1, 2]` it is two texts.
 */
import {
  type Expression,
  isBinaryExpression,
  isVariableDeclaration,
  isVariableReference,
  type VariableDeclaration,
} from '../generated/ast.js';
import { itemsOf, readOf, typeOf } from './expression-types.js';
import { type Scope, writtenAt } from './follow.js';

/** A text that is known up to a place: undefined `rest` when it is known whole */
export interface KnownText {
  readonly text: string;
  readonly isOpen: boolean;
  /** Where the value is written that makes it this one: the item of a list */
  readonly at?: Expression;
}

const UNKNOWN: readonly KnownText[] = [{ text: '', isOpen: true }];
const MOST = 50;

/** `constants`: those that are being followed; one that refers to itself has no text */
export function textsOf(
  expression: Expression,
  scope: Scope,
  constants: ReadonlySet<VariableDeclaration> = new Set()
): readonly KnownText[] {
  const of = (part: Expression, around: Scope) => textsOf(part, around, constants);
  const written = writtenAt(expression, scope);
  if (!written) return UNKNOWN;
  const { expression: value, scope: around } = written;
  const type = typeOf(value);
  if (type.kind === 'literal') return [{ text: `${type.value}`, isOpen: false, at: value }];
  if (isVariableReference(value)) {
    const constant = value.variable?.ref;
    return isVariableDeclaration(constant) && !constants.has(constant)
      ? textsOf(constant.value, around, new Set([...constants, constant]))
      : UNKNOWN;
  }
  const read = readOf(value);
  if (read?.collection) {
    const list = writtenAt(read.collection, around);
    const items = list ? itemsOf(list.expression) : [];
    if (!list || items.length === 0 || items.length > MOST) return UNKNOWN;
    return items.flatMap(item => {
      const field = writtenAt(item.value, list.scope, read.fields);
      return field
        ? of(field.expression, field.scope).map(each => ({
            ...each,
            at: each.at ?? item.node,
          }))
        : UNKNOWN;
    });
  }
  // A sum of numbers is no text
  if (!isBinaryExpression(value) || value.op !== '+') return UNKNOWN;
  const lefts = of(value.left, around);
  const rights = of(value.right, around);
  const isText = [value.left, value.right].some(side => {
    const { kind, ...rest } = typeOf(side);
    return (
      (kind === 'base' && 'name' in rest && rest.name === 'string') ||
      (kind === 'literal' && 'value' in rest && typeof rest.value === 'string')
    );
  });
  if (!isText || lefts.length * rights.length > MOST) return UNKNOWN;
  return lefts.flatMap(left =>
    left.isOpen
      ? [{ text: left.text, isOpen: true }]
      : rights.map(right => ({ text: left.text + right.text, isOpen: right.isOpen }))
  );
}
