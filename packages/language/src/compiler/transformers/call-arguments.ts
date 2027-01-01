/** From the call of an action to the data that the action starts with. */
import { Effect } from 'effect';
import type { TransformError } from '../../errors/index.js';
import type { ActionDefinition, OperationCall } from '../../generated/ast.js';
import { getOperationCallName } from '../../utils/operation-call-utils.js';
import type { JsonValue } from '../types/eligius-ir.js';
import { transformExpression } from './expression-transformer.js';
import type { ScopeContext } from './scope.js';
import { getSourceLocation } from './source-location.js';

/**
 * The arguments of `call` by the names of the parameters of `action`. `leading` are the values that
 * the call does not write: a `stagger` gives its item to the first parameter, if there is one.
 */
export const transformCallArguments = (
  call: OperationCall,
  action: ActionDefinition,
  scope: ScopeContext,
  leading: readonly JsonValue[] = []
): Effect.Effect<Record<string, JsonValue>, TransformError> =>
  Effect.gen(function* () {
    const given = leading.slice(0, action.parameters.length);
    const parameters = action.parameters.slice(given.length);
    if (call.args.length !== parameters.length) {
      return yield* Effect.fail({
        _tag: 'TransformError' as const,
        kind: 'ValidationError' as const,
        message: `Action '${getOperationCallName(call)}' expects ${parameters.length} argument(s) but got ${call.args.length}. Expected: ${parameters.map(p => p.name).join(', ')}`,
        location: getSourceLocation(call),
      });
    }
    const data: Record<string, JsonValue> = {};
    given.forEach((value, index) => {
      data[action.parameters[index].name] = value;
    });
    for (const [index, { name }] of parameters.entries()) {
      data[name] = yield* transformExpression(call.args[index], scope);
    }
    return data;
  });
