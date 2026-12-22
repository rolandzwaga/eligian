/**
 * Spec 061 Phase 3 (FR-012, SC-005; plan C-7): what a reported error carries beyond its message.
 *
 * One table for the two implementations of the same contract: `errorDetails` in
 * `smoke/engine-error-format.ts` (`engine-error-format.spec.ts`) and `details` inside
 * `DEV_CLIENT_SCRIPT` (`dev-client.spec.ts`), which runs in the page and cannot import the first.
 *
 * `message` is what both callers build from `values`: each value described (an Error by its
 * message), joined with a space.
 */
import type { ErrorDetails } from '../smoke/engine-error-format.js';

export interface ErrorDetailsCase {
  readonly name: string;
  /** Built per call: a test never shares an error with another one. */
  readonly values: () => readonly unknown[];
  readonly message: string;
  readonly expected: ErrorDetails;
}

const OPERATION = {
  operationSystemName: 'navigateToRoute',
  operationIndex: 1,
  operationPath: [
    { systemName: 'startAction', index: 2 },
    { systemName: 'navigateToRoute', index: 1 },
  ],
} as const;

const failure = (message: string, fields: ErrorDetails | { readonly cause?: unknown } = {}) =>
  Object.assign(new Error(message), fields);

export const ERROR_DETAILS_CASES: readonly ErrorDetailsCase[] = [
  {
    name: 'an Error with no cause and no operation fields',
    values: () => [failure('outer failed')],
    message: 'outer failed',
    expected: {},
  },
  {
    name: 'a string only',
    values: () => ['just text'],
    message: 'just text',
    expected: {},
  },
  {
    name: 'a cause with a text and the operation fields',
    values: () => [failure('outer failed', { cause: failure('no such route', OPERATION) })],
    message: 'outer failed',
    expected: { cause: 'no such route', ...OPERATION },
  },
  {
    name: 'a cause text that is already in the message',
    values: () => [failure('outer failed: no such route', { cause: failure('no such route') })],
    message: 'outer failed: no such route',
    expected: {},
  },
  {
    name: 'the same text twice in the chain, only the inner error with the operation fields',
    values: () => [
      failure('outer failed', {
        cause: failure('no such route', { cause: failure('no such route', OPERATION) }),
      }),
    ],
    message: 'outer failed',
    expected: { cause: 'no such route', ...OPERATION },
  },
  {
    name: "an operation error that contains its own cause's text",
    values: () => [
      failure('outer failed', {
        cause: failure("navigateToRoute: cannot navigate to route 'gone'. unknown route 'gone'", {
          ...OPERATION,
          cause: failure("unknown route 'gone'"),
        }),
      }),
    ],
    message: 'outer failed',
    expected: {
      cause: "navigateToRoute: cannot navigate to route 'gone'. unknown route 'gone'",
      ...OPERATION,
    },
  },
  {
    name: 'a text and an Error that has the operation fields itself',
    values: () => ['Error in eventbus listener for "x":', failure('no such route', OPERATION)],
    message: 'Error in eventbus listener for "x": no such route',
    expected: { ...OPERATION },
  },
  {
    name: 'two distinct cause texts',
    values: () => [
      failure('outer failed', { cause: failure('middle failed', { cause: failure('no disk') }) }),
    ],
    message: 'outer failed',
    expected: { cause: 'middle failed: no disk' },
  },
  {
    name: 'a cause that is a string',
    values: () => [failure('outer failed', { cause: 'no disk' })],
    message: 'outer failed',
    expected: { cause: 'no disk' },
  },
  {
    name: 'a cause chain with a cycle',
    values: () => {
      const inner: Error & { cause?: unknown } = failure('no disk');
      const middle = failure('middle failed', { cause: inner });
      inner.cause = middle;
      return [failure('outer failed', { cause: middle })];
    },
    message: 'outer failed',
    expected: { cause: 'middle failed: no disk' },
  },
];
