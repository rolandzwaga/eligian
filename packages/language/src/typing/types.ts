/**
 * The types of spec 070: plain values, and pure functions on them. `any` stands for everything that
 * is not known before the presentation plays; it fits everything, so it never gives a finding.
 */
import type { TNumberMetadata } from 'eligius/metadata';
import type { TypeAnnotation } from '../generated/ast.js';

/** What a text stands for. Only inside Eligian: nobody writes it, and every text fits it. */
export type TextKind = 'selector' | 'className' | 'labelId' | 'route' | 'timeline' | 'language';

/** For a reader */
export const TEXT_KIND_NAMES: Readonly<Record<TextKind, string>> = {
  selector: 'CSS selector',
  className: 'CSS class name',
  labelId: 'translation key',
  route: 'route name',
  timeline: 'timeline name',
  language: 'language code',
};

export type BaseName = 'string' | 'number' | 'boolean';

/**
 * What a number means, and the limits within which Eligius uses it as it is (spec 071). `otherwise`:
 * what happens outside them. Like the kind of a text: every number fits every other.
 */
export type NumberMeaning = TNumberMetadata;

export type Type =
  /**
   * `texts`: it is a text all the same, as what a visitor fills in, which can be a number to count
   * with. `true` for any text, or all that it can be.
   */
  | { readonly kind: 'any'; readonly texts?: true | readonly string[] }
  | {
      readonly kind: 'base';
      readonly name: BaseName;
      readonly text?: TextKind;
      readonly number?: NumberMeaning;
    }
  | { readonly kind: 'literal'; readonly value: string | number | boolean }
  /**
   * Without `fields` any object. `open`: it may have more fields than these. `values`: a field can
   * have any name, and this is what each of them is. `isNamed`: it can have more, but a name that
   * looks like one of these is a mistake.
   */
  | {
      readonly kind: 'object';
      readonly fields?: Readonly<Record<string, Field>>;
      readonly open?: boolean;
      readonly values?: Type;
      readonly isNamed?: boolean;
    }
  /** `of`: what each item can be. `items`: a written list, of which each item is known. */
  | { readonly kind: 'list'; readonly of?: Type; readonly items?: readonly Type[] }
  /** A value that only exists while the presentation plays, as an element: nothing written is one */
  | {
      readonly kind: 'runtime';
      readonly name: string;
      /** Of an element: what it was selected with */
      readonly selector?: string;
    }
  | { readonly kind: 'union'; readonly of: readonly Type[] };

export interface Field {
  readonly type: Type;
  readonly optional?: boolean;
}

export const ANY: Type = { kind: 'any' };
export const OBJECT: Type = { kind: 'object' };
export const LIST: Type = { kind: 'list' };
export const listOf = (of: Type): Type => ({ kind: 'list', of });
export const base = (name: BaseName, text?: TextKind): Type =>
  text ? { kind: 'base', name, text } : { kind: 'base', name };
/** `type`, in which every number, also as an item of a list, means this */
export function meaning(type: Type, number: NumberMeaning | undefined): Type {
  if (!number) return type;
  switch (type.kind) {
    case 'base':
      return type.name === 'number' && !type.number ? { ...type, number } : type;
    case 'union':
      return { kind: 'union', of: type.of.map(each => meaning(each, number)) };
    case 'list':
      return type.of ? listOf(meaning(type.of, number)) : type;
    default:
      return type;
  }
}

export const literal = (value: string | number | boolean): Type => ({ kind: 'literal', value });

export const members = (type: Type): readonly Type[] => (type.kind === 'union' ? type.of : [type]);

/** One of `types`, each once; `any` when one of them is */
export function union(types: readonly Type[]): Type {
  const all = types.flatMap(members);
  const each = [...new Map(all.map(type => [JSON.stringify(type), type])).values()];
  if (each.length === 1) return each[0];
  return all.some(({ kind }) => kind === 'any') ? ANY : { kind: 'union', of: each };
}

/** The type that JSON calls `name`, and that an author writes as `name`: `string`, `object`, … */
export function named(name: string): Type {
  switch (name) {
    case 'string':
    case 'number':
    case 'boolean':
      return base(name);
    case 'object':
      return OBJECT;
    case 'array':
      return LIST;
    default:
      return ANY;
  }
}

/** The type that the author wrote; `any` while it is not there yet */
export function annotated(annotation: TypeAnnotation | undefined): Type {
  switch (annotation?.$type) {
    case 'NamedType':
      return named(annotation.typeName);
    case 'ValueType':
      return literal(annotation.value);
    case 'ListType':
      return listOf(annotated(annotation.item));
    case 'UnionType':
      return union(annotation.types.map(annotated));
    case 'FieldsType':
      return {
        kind: 'object',
        fields: Object.fromEntries(
          annotation.fields.map(({ key, type, optional }) => [
            key,
            { type: annotated(type), ...(optional ? { optional } : {}) },
          ])
        ),
      };
    default:
      return ANY;
  }
}

/** What an item of this list is; `any` for what is no list */
export const itemType = (list: Type): Type =>
  union(
    members(list).map(type => {
      if (type.kind !== 'list') return ANY;
      return type.items?.length ? union(type.items) : (type.of ?? ANY);
    })
  );

export type FieldRead =
  | { readonly found: true; readonly type: Type }
  /** No object of the type has the field: `names` are the fields that they do have */
  | { readonly found: false; readonly names: readonly string[] };

/** The type of the field `name` of a value of this type */
export function fieldOf(type: Type, name: string): FieldRead {
  const types = members(type);
  // A field of which only the type is known: it can be absent, which the caller cannot see
  if (types.length === 1 && types[0].kind === 'object' && types[0].values) {
    return { found: true, type: types[0].values };
  }
  // A list of elements: a field of an element is not a field of it
  if (types.every(each => each.kind === 'runtime' && each.name === 'jQuery')) {
    if (name === 'length') return { found: true, type: base('number') };
    return /^\d+$/.test(name) ? { found: true, type: ANY } : { found: false, names: ['length'] };
  }
  const objects = types.map(each =>
    // What else an open object has is not known
    each.kind === 'object' && each.fields && (!each.open || has(each.fields, name))
      ? each.fields
      : undefined
  );
  const found = objects.flatMap(fields => (fields && has(fields, name) ? [fields[name].type] : []));
  if (found.length === objects.length) return { found: true, type: union(found) };
  if (found.length > 0 || objects.includes(undefined)) return { found: true, type: ANY };
  return {
    found: false,
    names: [...new Set(objects.flatMap(fields => Object.keys(fields ?? {})))],
  };
}

/** What JSON calls a value of this type; undefined when that is not one thing */
export function jsonType(type: Type): BaseName | 'object' | 'array' | undefined {
  switch (type.kind) {
    case 'base':
      return type.name;
    case 'literal':
      return typeof type.value as BaseName;
    case 'object':
      return 'object';
    case 'list':
      return 'array';
    case 'union': {
      const names = new Set(type.of.map(jsonType));
      return names.size === 1 ? [...names][0] : undefined;
    }
    default:
      return undefined;
  }
}

/** Whether a value of type `from` can be what `to` asks for: `false` only when it never is. */
export function fits(from: Type, to: Type): boolean {
  if (from.kind === 'any' || to.kind === 'any') return true;
  if (from.kind === 'union') return from.of.some(type => fits(type, to));
  if (to.kind === 'union') return to.of.some(type => fits(from, type));
  if (from.kind === 'literal' && to.kind === 'literal') return from.value === to.value;
  if (from.kind === 'object' && to.kind === 'object') return objectFits(from, to);
  if (from.kind === 'runtime') return runtimeFits(from.name, to);
  if (from.kind === 'list' && to.kind === 'list') {
    const { of } = to;
    if (!of) return true;
    return from.items ? from.items.every(item => fits(item, of)) : fits(from.of ?? ANY, of);
  }
  return jsonType(from) !== undefined && jsonType(from) === jsonType(to);
}

/** What `selectElement` and `createElement` leave is an object around an element, and goes for both */
const runtimeFits = (name: string, to: Type): boolean =>
  to.kind === 'object' ||
  (to.kind === 'runtime' && (to.name === name || (name === 'jQuery' && to.name === 'Element')));

/** Whether `fields` has the field `name` */
export const has = (fields: Readonly<Record<string, Field>>, name: string): boolean =>
  Object.keys(fields).includes(name);

type ObjectType = Extract<Type, { kind: 'object' }>;

function objectFits(from: ObjectType, to: ObjectType): boolean {
  const { fields } = from;
  const { values } = to;
  if (values) {
    const own = [...Object.values(fields ?? {}).map(({ type }) => type), from.values ?? ANY];
    return own.every(type => fits(type, values));
  }
  if (!fields || !to.fields) return true;
  return Object.entries(to.fields).every(([name, { type, optional }]) =>
    has(fields, name) ? fits(fields[name].type, type) : optional || from.open === true
  );
}

/** The type of a value without the value itself */
const widened = (type: Type): Type =>
  type.kind === 'literal' ? base(typeof type.value as BaseName) : type;

/** As `showType`, of an object with these fields */
export const showFields = (fields: Readonly<Record<string, Field>>): string => {
  const shown = Object.entries(fields).map(
    ([name, { type, optional }]) =>
      `${/^\w+$/.test(name) ? name : JSON.stringify(name)}${optional ? '?' : ''}: ${showType(type)}`
  );
  return shown.length > 0 ? `{ ${shown.join(', ')} }` : '{}';
};

/** Whether `showType` gives something that an author can write in the source */
export function isWritable(type: Type): boolean {
  switch (type.kind) {
    case 'any':
    case 'runtime':
      return false;
    case 'literal':
      return typeof type.value !== 'boolean';
    case 'object':
      return !type.values && Object.values(type.fields ?? {}).every(each => isWritable(each.type));
    case 'list':
      return [...(type.of ? [type.of] : []), ...(type.items ?? [])].every(isWritable);
    case 'union':
      return type.of.every(isWritable);
    default:
      return true;
  }
}

/** As an author writes it: `"append" | "prepend"`, `string | number` */
export function showType(type: Type): string {
  switch (type.kind) {
    case 'any':
      return 'any';
    case 'base':
    case 'runtime':
      return type.name;
    case 'literal':
      return JSON.stringify(type.value);
    case 'object':
      if (type.values) return `{ [name]: ${showType(type.values)} }`;
      return type.fields ? showFields(type.fields) : 'object';
    case 'list': {
      const item = showType(type.of ?? union((type.items ?? []).map(widened)));
      if (item === 'any' || item === '') return 'array';
      return item.includes(' | ') && !item.startsWith('{') ? `(${item})[]` : `${item}[]`;
    }
    case 'union':
      return [...new Set(type.of.map(showType))].join(' | ');
  }
}

/** The values of a fixed list; undefined for another type */
export function fixedValues(type: Type): readonly (string | number | boolean)[] | undefined {
  const values = members(type).flatMap(each => (each.kind === 'literal' ? [each.value] : []));
  return values.length === members(type).length ? values : undefined;
}

/** The type that the author wrote, in one way of writing */
export const showAnnotation = (annotation: TypeAnnotation | undefined): string =>
  showType(annotated(annotation));
