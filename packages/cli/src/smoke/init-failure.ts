/**
 * An init block's failures under `eligian smoke` (spec 060 phase 2, FR-020; plan §16, C-6, C-7,
 * C-10): a rejected `engine.init()` (start) or `destroy()` (end) located in the init block.
 *
 * Import constraint: declarations only, no jsdom and no output (it is in `eligian mcp`'s static
 * graph, whose stdout carries protocol frames only).
 */
import { type EligianMap, type InitFailureInfo, locateInitFailure } from '@eligian/language';
import { engineErrorText, inFile } from './engine-error-format.js';
import type { SmokeProblem } from './smoke-runner.js';
import { isTeardownReport } from './teardown.js';

/** A rejection of `engine.init()` (start) or `destroy()` (end), marked with its phase. */
export class InitPhaseFailure extends Error {
  readonly _tag = 'InitPhaseFailure';

  constructor(
    readonly phase: 'start' | 'end',
    readonly failure: unknown
  ) {
    super(messageOf(failure));
  }
}

/** A step body that marks a rejection of engine.init() / destroy() with its phase. */
export function initPhase<T>(phase: 'start' | 'end', run: () => Promise<T>): () => Promise<T> {
  return () =>
    run().catch(error => {
      throw new InitPhaseFailure(phase, error);
    });
}

/**
 * The inner errors of an aggregate error (destroy() throws one for several), else the error
 * itself. Structural (C-10): the aggregate error class is ES2021 and the repo lib is ES2020.
 */
export function innerErrors(error: unknown): readonly unknown[] {
  const errors = error instanceof Error ? (error as { errors?: unknown }).errors : undefined;
  return Array.isArray(errors) ? errors : [error];
}

/**
 * The problems of an init failure (C-6, C-7): each located inner error is a smoke-engine-error;
 * the unlocated ones are one smoke-run-failed; teardown reports are dropped.
 */
export function initFailureProblems(failure: InitPhaseFailure, map: EligianMap): SmokeProblem[] {
  const problems: SmokeProblem[] = [];
  const unlocated: string[] = [];
  for (const inner of innerErrors(failure.failure)) {
    const message = messageOf(inner);
    if (isTeardownReport(message)) continue;
    const located = locateInitFailure(map, { phase: failure.phase, ...operationContext(inner) });
    if (!located) {
      unlocated.push(message);
      continue;
    }
    problems.push({
      code: 'smoke-engine-error',
      severity: 'error',
      message: engineErrorText({ message, phase: failure.phase }, located, map),
      location: inFile(located.location, map),
    });
  }
  if (unlocated.length > 0) {
    problems.push({ code: 'smoke-run-failed', severity: 'error', message: unlocated.join('; ') });
  }
  return problems;
}

function messageOf(error: unknown): string {
  return error instanceof Error ? error.message : String(error);
}

/** The operation context Eligius' withOperationContext sets on the error instance. */
function operationContext(error: unknown): Omit<InitFailureInfo, 'phase'> {
  if (typeof error !== 'object' || error === null) return {};
  const { operationSystemName, operationIndex, operationPath } = error as Record<string, unknown>;
  return {
    operationSystemName: typeof operationSystemName === 'string' ? operationSystemName : undefined,
    operationIndex: typeof operationIndex === 'number' ? operationIndex : undefined,
    operationPath: Array.isArray(operationPath)
      ? (operationPath as InitFailureInfo['operationPath'])
      : undefined,
  };
}
