/**
 * The program's `init [ start ] [ end ]` block (spec 060 phase 2, D1, D2).
 *
 * Eligius runs every init action's start list once in `engine.init()` and its end list once
 * in `destroy()`; the block compiles to one init action named `init`, appended after the
 * generated `init-globaldata` action by `transformAST`.
 */
import { Effect } from 'effect';
import type { TransformError } from '../../errors/index.js';
import type { ActionDefinition, Program } from '../../generated/ast.js';
import { DUPLICATE_INIT_BLOCK_MESSAGE, getInitBlocks } from '../../utils/program-helpers.js';
import type { ConstantMap } from '../types/constant-folding.js';
import type { EndableActionIR, OperationConfigIR } from '../types/eligius-ir.js';
import { transformOperationStatement } from './operation-transformer.js';
import { createEmptyScope } from './scope.js';
import { getSourceLocation } from './source-location.js';

/**
 * The program's init block as one init action named `init`. Undefined when the program has
 * none; a second block fails like a duplicate lifecycle block (FR-003).
 */
export const transformInitBlock = (
  program: Program,
  allActions: ActionDefinition[],
  programConstants: ConstantMap
): Effect.Effect<EndableActionIR | undefined, TransformError> =>
  Effect.gen(function* () {
    const [block, duplicate] = getInitBlocks(program);
    if (duplicate) {
      return yield* Effect.fail({
        _tag: 'TransformError' as const,
        kind: 'InvalidAction' as const,
        message: DUPLICATE_INIT_BLOCK_MESSAGE,
        location: getSourceLocation(duplicate),
      });
    }
    if (!block) return undefined;

    // One scope for both lists, so the end list sees the start list's consts (FR-007)
    const scope = createEmptyScope(programConstants);
    const startOperations: OperationConfigIR[] = [];
    for (const statement of block.startOperations) {
      startOperations.push(
        ...(yield* transformOperationStatement(statement, scope, false, program, allActions))
      );
    }
    const endOperations: OperationConfigIR[] = [];
    for (const statement of block.endOperations) {
      endOperations.push(
        ...(yield* transformOperationStatement(statement, scope, true, program, allActions))
      );
    }

    // The block's own operations are `init`; operations with a more specific origin (a call,
    // a `with`, an interaction, ...) keep theirs
    const retag = (op: OperationConfigIR): OperationConfigIR =>
      op.origin === 'source' ? { ...op, origin: 'init' } : op;
    return {
      id: crypto.randomUUID(),
      name: 'init',
      startOperations: startOperations.map(retag),
      endOperations: endOperations.map(retag),
      sourceLocation: getSourceLocation(block),
    };
  });
