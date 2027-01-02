/**
 * What a parameter without an annotation is (spec 070, phase 8): everything its action uses it for,
 * taken together. Only for the editor; a call is checked against each use on its own.
 */
import type { Parameter } from '../generated/ast.js';
import { describeUse, expected } from './check-arguments.js';
import { canHold, follows } from './conditions.js';
import { declaredType } from './expression-types.js';
import { type ParameterUse, usesOfParameter } from './parameter-uses.js';
import {
  ANY,
  type Field,
  has,
  isWritable,
  jsonType,
  listOf,
  members,
  showType,
  type Type,
  union,
} from './types.js';

type Fields = Readonly<Record<string, Field>>;
type ObjectType = Extract<Type, { kind: 'object' }>;

/**
 * The type of a use, of which the first levels are the fields that the action reads. In those it
 * says everything it asks for (`open` no more), and under a condition it asks for nothing.
 */
function asked(type: Type, depth: number, depends: boolean): Type {
  if (depth === 0) return depends ? ANY : type;
  if (type.kind === 'list') return listOf(asked(type.of ?? ANY, depth - 1, depends));
  if (type.kind !== 'object' || !type.fields) return type;
  return {
    kind: 'object',
    fields: Object.fromEntries(
      Object.entries(type.fields).map(([name, { type: inner, optional }]) => [
        name,
        {
          type: asked(inner, depth - 1, depends),
          ...((optional || depends) && { optional: true }),
        },
      ])
    ),
  };
}

/** What is both `a` and `b`; undefined when nothing is */
function both(a: Type, b: Type): Type | undefined {
  if (a.kind === 'any') return b;
  if (b.kind === 'any') return a;
  if (a.kind === 'union' || b.kind === 'union') {
    const types = members(a).flatMap(one =>
      members(b).flatMap(other => {
        const type = both(one, other);
        return type ? [type] : [];
      })
    );
    return types.length > 0 ? union(types) : undefined;
  }
  if (a.kind === 'list' && b.kind === 'list') {
    if (!a.of || !b.of) return a.of ? a : b;
    const of = both(a.of, b.of);
    return of && listOf(of);
  }
  if (a.kind === 'object' && b.kind === 'object') return bothObjects(a, b);
  if (jsonType(a) === undefined || jsonType(a) !== jsonType(b)) return undefined;
  if (a.kind === 'literal' && b.kind === 'literal') return a.value === b.value ? a : undefined;
  return b.kind === 'literal' || (b.kind === 'base' && b.text) ? b : a;
}

function bothObjects(a: ObjectType, b: ObjectType): Type | undefined {
  // Something takes the whole object, so it may have more than the fields that are read
  if (!a.fields || !b.fields) {
    const fields = a.fields ?? b.fields;
    return fields ? { kind: 'object', fields, open: true } : a.values ? a : b;
  }
  const fields = bothFields(a.fields, b.fields);
  return fields && { kind: 'object', fields, ...((a.open || b.open) && { open: true }) };
}

function bothFields(a: Fields, b: Fields): Fields | undefined {
  const fields: Record<string, Field> = {};
  for (const name of new Set([...Object.keys(a), ...Object.keys(b)])) {
    const inA = has(a, name) ? a[name] : undefined;
    const inB = has(b, name) ? b[name] : undefined;
    const type = both(inA?.type ?? ANY, inB?.type ?? ANY);
    if (!type) return undefined;
    const optional = (inA?.optional ?? true) && (inB?.optional ?? true);
    fields[name] = { type, ...(optional && { optional }) };
  }
  return fields;
}

const EVERYTHING = ['string', 'number', 'boolean', 'object', 'array'] as const;

/** The parts of `type` that someone can write: an element only exists while playing */
function written(type: Type): Type {
  const kinds = new Set(members(type).map(jsonType));
  if (EVERYTHING.every(kind => kinds.has(kind))) return ANY;
  const types = members(type).filter(({ kind }) => kind !== 'runtime');
  return types.length > 0 ? union(types) : type;
}

const askedBy = ({ type, depth, when }: ParameterUse): Type => asked(type, depth, !follows(when));

/** `any` when the action does nothing with it that says what it is, or two things that differ */
export const inferredType = (parameter: Parameter): Type =>
  usesOfParameter(parameter)
    .map(use => written(askedBy(use)))
    .reduce((type: Type | undefined, next) => type && both(type, next), ANY) ?? ANY;

const isBase = (type: Type): boolean => members(type).every(({ kind }) => kind === 'base');
const isCollection = (type: Type): boolean =>
  members(type).every(({ kind }) => kind === 'list' || kind === 'object');

/** Why no value is right for every use of `parameter`: a list in one place, a number in another */
export function typeConflict(parameter: Parameter): string | undefined {
  if (parameter.type) return undefined; // each use is compared with it
  const uses = usesOfParameter(parameter).filter(({ depth }) => depth === 0);
  const conflict = uses
    .filter(({ type }) => isCollection(type))
    .flatMap(one => uses.filter(({ type }) => isBase(type)).map(other => [one, other] as const))
    .find(([one, other]) => canHold(one.when, other.when) === 'possible');
  if (!conflict) return undefined;
  const [one, other] = conflict.map(
    use => `${describeUse(use)} takes ${expected(use.type).replace(/^(?=[a-z]+$)/, 'type ')}`
  );
  return `No value of '${parameter.name}' is right for both: ${one}, and ${other}`;
}

/** The type of a parameter: as it is declared, and otherwise as it is used */
export function parameterType(parameter: Parameter): {
  readonly type: Type;
  readonly inferred: boolean;
} {
  const declared = declaredType(parameter);
  if (parameter.type || declared.kind !== 'any') return { type: declared, inferred: false };
  return { type: inferredType(parameter), inferred: true };
}

/** Whether a value may have more fields than `type` names: an annotation cannot say that */
function isOpen(type: Type): boolean {
  switch (type.kind) {
    case 'object':
      return type.open === true || Object.values(type.fields ?? {}).some(each => isOpen(each.type));
    case 'list':
      return type.of !== undefined && isOpen(type.of);
    case 'union':
      return type.of.some(isOpen);
    default:
      return false;
  }
}

/** The annotation that says what the action uses `parameter` for; undefined when there is none */
export function inferredAnnotation(parameter: Parameter): string | undefined {
  const { type, inferred } = parameterType(parameter);
  return inferred && isWritable(type) && !isOpen(type) ? showType(type) : undefined;
}
