/**
 * Selectors and class names that are put together, or that come from a list (spec 072, phase 5):
 * `"#card-" + n` with each value that `n` has where it is used.
 */
import type { AstNode } from 'langium';
import {
  type Expression,
  isStringLiteral,
  isWithStatement,
  type Program,
} from '../generated/ast.js';
import { getOperationCallName } from '../utils/operation-call-utils.js';
import { EVENT } from './follow.js';
import { followElements, isIn } from './follow-elements.js';
import { argumentTextKind, calledAction } from './parameter-uses.js';
import { type KnownText, textsOf } from './texts.js';
/** A selector or class name that is known where a call is followed, but not written as it is */
export interface ComputedName extends Omit<KnownText, 'at'> {
  readonly role: 'selector' | 'className';
  readonly node: AstNode;
  /** The selectors of the element that it is looked for in: `selectElement(".card", true)` */
  readonly roots?: readonly string[];
}

const isTrue = (expression: Expression | undefined): boolean =>
  expression !== undefined && textsOf(expression, EVENT).every(({ text }) => text === 'true');

/** `selectElement("#card-" + n)` for each value that `n` has, and the same for class names */
export function computedNames(program: Program): readonly ComputedName[] {
  const found: ComputedName[] = [];
  followElements(
    program,
    () => {},
    ({ step, now, here }) => {
      const name = (
        argument: Expression,
        role: ComputedName['role'],
        roots: readonly string[] = []
      ) => {
        for (const { at, ...text } of textsOf(argument, here.scope)) {
          // What a library says itself is checked where it is imported
          if (at && !isIn(program, at) && roots.length === 0) continue;
          const node = at && isIn(program, at) ? at : argument;
          const place = isIn(program, node) ? node : here.call;
          if (place) found.push({ ...text, role, node: place, ...(roots.length > 0 && { roots }) });
        }
      };
      if (isWithStatement(step)) {
        if (!isStringLiteral(step.selector)) name(step.selector, 'selector');
        return;
      }
      if (calledAction(step)) return;
      const call = step;
      const isInRoot = getOperationCallName(call) === 'selectElement' && isTrue(call.args[1]);
      const roots =
        isInRoot && !now.selected.includes(undefined)
          ? now.selected.map(each => each?.selector ?? '')
          : [];
      call.args.forEach((argument, index) => {
        const role = argumentTextKind(call, index);
        if (role !== 'selector' && role !== 'className') return;
        const isWritten = isStringLiteral(argument);
        if (isWritten && roots.length === 0) return; // `cssStringsOf` has it
        name(argument, role, roots);
      });
    }
  );
  return found;
}
