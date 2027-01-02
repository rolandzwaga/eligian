/** Where a written value is not what a type asks for, down to the field or the item (spec 070). */
import type { AstNode } from 'langium';
import {
  type Expression,
  isArrayLiteral,
  isObjectLiteral,
  isVariableReference,
  type ObjectLiteral,
  type VariableDeclaration,
} from '../generated/ast.js';
import { findSimilar } from '../utils/similar-names.js';
import { typeOf } from './expression-types.js';
import { timeAs } from './time-values.js';
import { fits, has, literal, members, type NumberMeaning, type Type } from './types.js';

export interface Place {
  readonly node: AstNode;
  readonly property?: string;
}

interface Found {
  /** `''`, `.title`, `[2].title` */
  readonly path: string;
  /** How many fields and items deep that is */
  readonly depth: number;
  /** Where to report it; undefined for the value itself */
  readonly place?: Place;
}

export type Misfit = Found &
  (
    | { readonly kind: 'value'; readonly value: Type; readonly type: Type }
    /**
     * `written`: the field that looks like it, at `place`. `similar`: the same, of a value that is
     * not written there.
     */
    | {
        readonly kind: 'missing';
        readonly name: string;
        readonly written?: string;
        readonly similar?: string;
      }
    | { readonly kind: 'unknown'; readonly name: string; readonly suggestions: readonly string[] }
    /** The type is right, but the number is outside its limits */
    | { readonly kind: 'limit'; readonly value: number; readonly number: NumberMeaning }
  );

const VALUE: Found = { path: '', depth: 0 };

type ObjectType = Extract<Type, { kind: 'object' }>;

/** The one type of this kind in `type`: in a choice of several objects nothing is certain */
function only<K extends Type['kind']>(type: Type, kind: K): Extract<Type, { kind: K }> | undefined {
  const all = members(type).filter(
    (each): each is Extract<Type, { kind: K }> => each.kind === kind
  );
  return all.length === 1 ? all[0] : undefined;
}

/**
 * `elsewhere`: the value is a constant, which is also used in other places. So a field too many is
 * nothing, and one misfit is enough: they are all reported at the same place.
 */
export function misfits(
  expression: Expression,
  type: Type,
  at: Found = VALUE,
  elsewhere = false,
  constants: ReadonlySet<VariableDeclaration> = new Set()
): readonly Misfit[] {
  if (isVariableReference(expression)) {
    const constant = expression.variable?.ref;
    const isNew = constant && !constants.has(constant);
    if (isNew && (isObjectLiteral(constant.value) || isArrayLiteral(constant.value))) {
      const inside = new Set([...constants, constant]);
      return misfits(constant.value, type, at, true, inside).slice(0, 1);
    }
  }
  const inner = (part: Expression, step: string, name: Type) =>
    misfits(
      part,
      name,
      {
        path: at.path + step,
        depth: at.depth + 1,
        place: elsewhere ? at.place : { node: part },
      },
      elsewhere,
      constants
    );

  const list = isArrayLiteral(expression) ? only(type, 'list') : undefined;
  if (list && isArrayLiteral(expression)) {
    const { of } = list;
    return of ? expression.elements.flatMap((item, index) => inner(item, `[${index}]`, of)) : [];
  }
  const object = isObjectLiteral(expression) ? only(type, 'object') : undefined;
  if (object && isObjectLiteral(expression)) {
    const { fields, values } = object;
    if (values) {
      return expression.properties.flatMap(({ key, value }) => inner(value, `.${key}`, values));
    }
    if (!fields) return [];
    return [
      ...misfitsOfNames(expression, object, at, elsewhere),
      ...expression.properties.flatMap(({ key, value }) =>
        has(fields, key) ? inner(value, `.${key}`, fields[key].type) : []
      ),
    ];
  }
  const time = timeAs(expression, type);
  const value = time === undefined ? typeOf(expression, constants) : literal(time);
  return misfitsOfType(value, type, at);
}

const isOutside = (value: number, { minimum, above, maximum }: NumberMeaning): boolean =>
  (minimum !== undefined && value < minimum) ||
  (above !== undefined && value <= above) ||
  (maximum !== undefined && value > maximum);

/** The limits that `value` is outside of; undefined when one of the types has room for it */
function passedLimits(value: Type, type: Type) {
  if (value.kind !== 'literal' || typeof value.value !== 'number') return undefined;
  const { value: number } = value;
  const meanings = members(type).flatMap(each =>
    each.kind === 'any' || (each.kind === 'base' && each.name === 'number')
      ? [each.kind === 'base' ? each.number : undefined]
      : []
  );
  const [first] = meanings;
  return first && meanings.every(each => each && isOutside(number, each))
    ? { value: number, number: first }
    : undefined;
}

/** Where a value of which only the type is known does not fit */
function misfitsOfType(value: Type, type: Type, at: Found): readonly Misfit[] {
  if (fits(value, type)) {
    const number = passedLimits(value, type);
    return number ? [{ ...at, kind: 'limit', ...number }] : [];
  }
  const whole: Misfit = { ...at, kind: 'value', value, type };
  const inside = (step: string, from: Type, to: Type) =>
    misfitsOfType(from, to, { ...at, path: at.path + step, depth: at.depth + 1 });
  const list = only(type, 'list');
  if (value.kind === 'list' && value.of && list?.of) return inside('[]', value.of, list.of);
  const fields = value.kind === 'object' ? value.fields : undefined;
  const asked = only(type, 'object')?.fields;
  if (!fields || !asked) return [whole];
  const found = Object.entries(asked).flatMap(([name, { type: to, optional }]): Misfit[] => {
    if (has(fields, name)) return [...inside(`.${name}`, fields[name].type, to)];
    if (optional) return [];
    const [similar] = findSimilar(name, Object.keys(fields));
    return [{ ...at, kind: 'missing', name, ...(similar && { similar }) }];
  });
  return found.length > 0 ? found : [whole];
}

/** The fields that are missing, and the ones that the type does not have */
function misfitsOfNames(
  object: ObjectLiteral,
  { fields = {}, open = false }: ObjectType,
  at: Found,
  elsewhere: boolean
): readonly Misfit[] {
  const extra = object.properties.filter(({ key }) => !has(fields, key));
  const keyOf = (name: string): Place | undefined => {
    const node = object.properties.find(({ key }) => key === name);
    return node && !elsewhere ? { node, property: 'key' } : at.place;
  };
  const unknown = open || elsewhere ? [] : extra;
  const missing = Object.entries(fields)
    .filter(
      ([name, { optional }]) => !optional && !object.properties.some(({ key }) => key === name)
    )
    .map(([name]) => ({
      name,
      written: extra.find(({ key }) => findSimilar(key, [name]).length > 0)?.key,
    }));
  return [
    ...missing
      // `titel` instead of `title` is one mistake
      .filter(({ written }) => !unknown.some(({ key }) => key === written))
      .map(
        ({ name, written }): Misfit => ({
          ...at,
          kind: 'missing',
          name,
          ...(written !== undefined && { written, place: keyOf(written) }),
        })
      ),
    ...unknown.map(
      ({ key }): Misfit => ({
        ...at,
        kind: 'unknown',
        name: key,
        suggestions: findSimilar(key, Object.keys(fields)),
        place: keyOf(key),
      })
    ),
  ];
}
