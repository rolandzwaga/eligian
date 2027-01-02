/**
 * What `$operationdata.<name>` is at the step where it is read (spec 070). The walk through the
 * operations (../dataflow/operation-dataflow.ts) writes it down, `typeOf` reads it. Nothing is
 * known of an expression before the document is validated.
 */
import type { PropertyChainReference } from '../generated/ast.js';
import { type Field, type Type, union } from './types.js';

const types = new WeakMap<PropertyChainReference, Type>();

/** The type of the first name after `$operationdata`; undefined when it is not known */
export const stepType = (read: PropertyChainReference): Type | undefined => types.get(read);

const names = new WeakMap<PropertyChainReference, Readonly<Record<string, Field>>>();

/** What there is to read at a `$operationdata.` that has no name yet: somebody is typing it */
export const stepNames = (
  read: PropertyChainReference
): Readonly<Record<string, Field>> | undefined => names.get(read);

export const recordNames = (
  read: PropertyChainReference,
  fields: Readonly<Record<string, Field>>
): void => {
  names.set(read, fields);
};

/** For one walk: a step that it comes to more than once, as in a `for`, can have each of the types */
export function stepTypeRecorder(): (read: PropertyChainReference, type: Type) => void {
  const seen = new Set<PropertyChainReference>();
  return (read, type) => {
    const before = seen.has(read) ? types.get(read) : undefined;
    types.set(read, before ? union([before, type]) : type);
    seen.add(read);
  };
}
