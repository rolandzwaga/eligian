/**
 * The literal selectors an operation list selects or acts on (spec 058 phase 3, plan B7): every
 * `selectElement`'s selector and the selector of every class / controller effect the walker sees,
 * following requestAction + startAction (endAction) into `config.actions` with the call's
 * operationData substituted. Used by the determinism location (B2) and `beatsCovered` (D1).
 *
 * Import constraint (plan B1, P19): no module-scope side effects, no value import of jsdom,
 * eligius or jquery.
 */

import { type ActionBody, type WalkedOperation, walkOperations } from '@eligian/language/mcp';

/** The literal selectors an operation list selects, following requestAction + startAction / endAction. */
export const touchedSelectors = (
  operations: readonly WalkedOperation[],
  actions: ReadonlyMap<string, ActionBody>
): ReadonlySet<string> =>
  new Set(
    walkOperations(operations, actions).operations.flatMap(({ selector }) =>
      typeof selector === 'string' && selector !== '' ? [selector] : []
    )
  );
