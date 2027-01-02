/** What the metadata of Eligius says is in an object or a list (`shape`), as a type of spec 070. */
import type { TValueShape } from 'eligius/metadata';
import { ANY, base, type Field, listOf, literal, meaning, type Type, union } from './types.js';

export function shapeType(shape: TValueShape): Type {
  if (shape === 'any') return ANY;
  if (typeof shape === 'string') return base(shape);
  if ('values' in shape) return union(shape.values.map(literal));
  if ('anyOf' in shape) return union(shape.anyOf.map(shapeType));
  if ('items' in shape) return listOf(shapeType(shape.items));
  if ('valuesOf' in shape) return { kind: 'object', values: shapeType(shape.valuesOf) };
  const fields = Object.entries(shape.fields).map(([name, { shape: field, number, optional }]) => [
    name,
    { type: meaning(shapeType(field), number), ...(optional && { optional }) } satisfies Field,
  ]);
  return { kind: 'object', fields: Object.fromEntries(fields), ...(shape.open && { open: true }) };
}
