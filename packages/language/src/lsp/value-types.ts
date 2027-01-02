/** The types of values for hover and completion (spec 070, phase 8) */
import { AstUtils } from 'langium';
import type { EligianServices } from '../eligian-module.js';
import {
  type Expression,
  isActionDefinition,
  isLibrary,
  isParameterReference,
  isProgram,
  isPropertyChainReference,
  isSystemPropertyReference,
  type PropertyChainReference,
  type SystemPropertyReference,
} from '../generated/ast.js';
import { chainOf, readOf, typeOf } from '../typing/expression-types.js';
import { parameterType } from '../typing/inferred-types.js';
import { namesSet, sharedType } from '../typing/shared-data.js';
import { stepNames } from '../typing/step-types.js';
import { ANY, fieldOf, itemType, type Type } from '../typing/types.js';
import { createDataflow } from '../validators/dataflow-validator.js';
import { indexSharedData } from '../validators/shared-data-validator.js';

export type Chain = PropertyChainReference | SystemPropertyReference;

export const isChain = (node: unknown): node is Chain =>
  isPropertyChainReference(node) || isSystemPropertyReference(node);

/** The names of `$operationdata.card.title` and of `@@card.title` */
export const namesOf = (chain: Chain): readonly string[] =>
  isSystemPropertyReference(chain) ? [chain.name, ...chain.properties] : chain.properties;

/** What the chain starts with, and how many of its names that is */
function startOfChain(chain: Chain): { readonly start: Type; readonly names: number } | undefined {
  const read = readOf(chain);
  const names = namesOf(chain);
  if (read) {
    const start = read.parameter
      ? parameterType(read.parameter).type
      : itemType(shownType(read.collection));
    return { start, names: names.length - read.fields.length };
  }
  if (isPropertyChainReference(chain) && chain.scope === 'operationdata') {
    const action = AstUtils.getContainerOfType(chain, isActionDefinition);
    const parameter = action?.parameters.find(({ name }) => name === names[0]);
    if (parameter && names.length === 1) return { start: parameterType(parameter).type, names: 1 };
  }
  const known = chainOf(chain);
  return known && { start: known.start, names: names.length - known.fields.length };
}

/**
 * The type of `expression`, and of a parameter without an annotation what its action uses it for.
 * `count`: only the first so many names of a chain.
 */
export function shownType(expression: Expression, count = Number.POSITIVE_INFINITY): Type {
  if (isParameterReference(expression)) {
    const parameter = expression.parameter?.ref;
    return parameter ? parameterType(parameter).type : ANY;
  }
  if (!isChain(expression)) return typeOf(expression);
  const chain = startOfChain(expression);
  if (!chain || count < chain.names) return ANY;
  return namesOf(expression)
    .slice(chain.names, count)
    .reduce((type: Type, name) => {
      const field = fieldOf(type, name);
      return field.found ? field.type : ANY;
    }, chain.start);
}

/** What `$operationdata` has where `chain` stands, that has no name yet: after `walkSteps` */
export const operationDataAt = (chain: PropertyChainReference): Type => ({
  kind: 'object',
  fields: stepNames(chain) ?? {},
});

/** All global data that the program of `chain` sets */
export const globalDataAt = (chain: PropertyChainReference): Type => {
  const names = namesSet(AstUtils.findRootNode(chain), 'globaldata');
  const typeAt = (name: string) => sharedType(chain, 'globaldata', name, typeOf) ?? ANY;
  return {
    kind: 'object',
    fields: Object.fromEntries(names.map(name => [name, { type: typeAt(name) }])),
  };
};

/** Finds out the types of each step: while somebody types, the document is not validated yet */
export function walkSteps(services: EligianServices, node: Expression): void {
  const root = AstUtils.getDocument(node).parseResult.value;
  if (isProgram(root)) indexSharedData(services, root);
  if (isProgram(root) || isLibrary(root)) createDataflow(services, root).analyzeDocument(root);
}
