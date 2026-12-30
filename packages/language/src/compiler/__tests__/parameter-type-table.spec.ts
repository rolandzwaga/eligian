import { PARAMETER_TYPES } from 'eligius/metadata';
import { describe, expect, it } from 'vitest';
import { validateParameterTypes } from '../operations/validation/parameter-types.js';

const LITERALS = [
  'StringLiteral',
  'NumberLiteral',
  'BooleanLiteral',
  'ObjectLiteral',
  'ArrayLiteral',
];

const accepted = (type: (typeof PARAMETER_TYPES)[number]): string[] =>
  LITERALS.filter(
    $type =>
      validateParameterTypes(
        {
          systemName: 'x',
          description: '',
          parameters: [{ name: 'p', type: [type], required: true }],
          dependencies: [],
          outputs: [],
        },
        [{ $type, value: 'x' }]
      ).length === 0
  );

describe('the literals that fit a parameter type of Eligius', () => {
  it('are known for every type; these only exist at runtime', () => {
    // A new type of Eligius shows up here: add it to isTypeSingleCompatible, or to this list
    expect(PARAMETER_TYPES.filter(type => accepted(type).length === 0)).toEqual([
      'ParameterType:dimensions',
      'ParameterType:QuadrantPosition',
      'ParameterType:jQuery',
      'ParameterType:function',
      'ParameterType:Date',
      'ParameterType:RegExp',
      'ParameterType:Element',
      'ParameterType:Text',
      'ParameterType:Comment',
      'ParameterType:Document',
      'ParameterType:DocumentFragment',
    ]);
  });

  it('getElementDimensions("+10h"): a dimensions modifier is a string', () => {
    expect(accepted('ParameterType:dimensionsModifier')).toEqual(['StringLiteral']);
  });
});
