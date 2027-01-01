import { PARAMETER_TYPES } from 'eligius/metadata';
import type { AstNode } from 'langium';
import { describe, expect, it } from 'vitest';
import type { Expression } from '../../generated/ast.js';
import { operationArgumentProblems } from '../../typing/check-arguments.js';

const LITERALS: readonly (AstNode & Record<string, unknown>)[] = [
  { $type: 'StringLiteral', value: 'x' },
  { $type: 'NumberLiteral', value: 1 },
  { $type: 'BooleanLiteral', value: true },
  { $type: 'ObjectLiteral', properties: [] },
  { $type: 'ArrayLiteral', elements: [] },
];

const accepted = (type: (typeof PARAMETER_TYPES)[number]): string[] =>
  LITERALS.filter(
    literal =>
      operationArgumentProblems(
        {
          systemName: 'x',
          description: '',
          parameters: [{ name: 'p', type: [type], required: true }],
          dependencies: [],
          outputs: [],
        },
        0,
        literal as AstNode as Expression
      ).length === 0
  ).map(({ $type }) => $type);

describe('the literals that fit a parameter type of Eligius', () => {
  it('are known for every type; these only exist at runtime', () => {
    // A new type of Eligius shows up here: add it to RUNTIME_ONLY and this list if no literal fits it
    expect(PARAMETER_TYPES.filter(type => accepted(type).length === 0)).toEqual([
      'ParameterType:jQuery',
      'ParameterType:RegExp',
      'ParameterType:Element',
      'ParameterType:Comment',
      'ParameterType:Document',
      'ParameterType:DocumentFragment',
    ]);
  });

  it('getElementDimensions("+10h"): a dimensions modifier is a string', () => {
    expect(accepted('ParameterType:dimensionsModifier')).toEqual(['StringLiteral']);
  });
});
