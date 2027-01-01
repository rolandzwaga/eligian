/**
 * The types of spec 070: plain values, and pure functions on them. `any` stands for everything that
 * is not known before the presentation plays; it fits everything, so it never gives a finding.
 */

/** What a text stands for. Only inside Eligian: nobody writes it, and every text fits it. */
export type TextKind = 'selector' | 'className' | 'labelId' | 'route';

/** For a reader */
export const TEXT_KIND_NAMES: Readonly<Record<TextKind, string>> = {
  selector: 'CSS selector',
  className: 'CSS class name',
  labelId: 'translation key',
  route: 'route name',
};

export type BaseName = 'string' | 'number' | 'boolean';

export type Type =
  | { readonly kind: 'any' }
  | { readonly kind: 'base'; readonly name: BaseName; readonly text?: TextKind }
  | { readonly kind: 'literal'; readonly value: string | number | boolean }
  | { readonly kind: 'object' }
  | { readonly kind: 'list' }
  /** A value that only exists while the presentation plays, as an element: nothing written is one */
  | { readonly kind: 'runtime'; readonly name: string }
  | { readonly kind: 'union'; readonly of: readonly Type[] };

export const ANY: Type = { kind: 'any' };
export const OBJECT: Type = { kind: 'object' };
export const LIST: Type = { kind: 'list' };
export const base = (name: BaseName, text?: TextKind): Type =>
  text ? { kind: 'base', name, text } : { kind: 'base', name };
export const literal = (value: string | number | boolean): Type => ({ kind: 'literal', value });

export const members = (type: Type): readonly Type[] => (type.kind === 'union' ? type.of : [type]);

/** One of `types`, each once; `any` when one of them is */
export function union(types: readonly Type[]): Type {
  const all = types.flatMap(members);
  if (all.some(({ kind }) => kind === 'any')) return ANY;
  const each = [...new Map(all.map(type => [JSON.stringify(type), type])).values()];
  return each.length === 1 ? each[0] : { kind: 'union', of: each };
}

/** The type of the annotation `name`: `string`, `object`, … */
export function annotated(name: string): Type {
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
  return jsonType(from) !== undefined && jsonType(from) === jsonType(to);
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
      return 'object';
    case 'list':
      return 'array';
    case 'union':
      return [...new Set(type.of.map(showType))].join(' | ');
  }
}

/** The values of a fixed list; undefined for another type */
export function fixedValues(type: Type): readonly (string | number | boolean)[] | undefined {
  const values = members(type).flatMap(each => (each.kind === 'literal' ? [each.value] : []));
  return values.length === members(type).length ? values : undefined;
}
