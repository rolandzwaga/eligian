/** What a `for` or `if` event ends (F052). */
import { Effect } from 'effect';
import { describe, expect, test } from 'vitest';
import { createTestContext } from '../../__tests__/test-helpers.js';
import { emitJSON, transformAST } from '../pipeline.js';

const ctx = createTestContext();

const ACTIONS = `
endable action hi(sel: string) [ selectElement(sel) addClass("on") ] [ selectElement(sel) removeClass("on") ]
action once(sel: string) [ selectElement(sel) ]
`;
const program = (event: string) => `${ACTIONS}
timeline "t" in "#stage" using raf { ${event} }`;

async function lists(event: string) {
  const config = await Effect.runPromise(
    transformAST(await ctx.parse(program(event)).then(d => d.parseResult.value)).pipe(
      Effect.flatMap(emitJSON)
    )
  );
  const [action] = config.timelines[0].timelineActions;
  // Without the operations that hand a runtime argument over
  const names = (operations: readonly { systemName: string; operationData?: object }[]) =>
    operations
      .filter(({ systemName }) => systemName !== 'setOperationData')
      .map(({ systemName, operationData }) =>
        systemName === 'requestAction'
          ? `request ${(operationData as { systemName: string }).systemName}`
          : systemName
      );
  return { start: names(action.startOperations), end: names(action.endOperations) };
}

async function warnings(event: string) {
  const { diagnostics } = await ctx.parseAndValidate(program(event));
  return diagnostics.filter(d => d.code === 'endable-action-not-ended').map(d => d.message);
}

describe('a for event', () => {
  test('ends its endable actions in a second loop', async () => {
    const event = 'at 0s..2s for (x in ["#a", "#b"]) { once(@@x) hi(@@x) }';
    const { end } = await lists(event);
    expect(end).toEqual(['forEach', 'request hi', 'endAction', 'endForEach']);
    expect(await warnings(event)).toEqual([]);
  });

  test('keeps the constants and the nested loops that lead to such a call', async () => {
    const event = `at 0s..2s for (x in ["#a"]) {
      const s = @@x
      for (y in [1]) { once("#b") }
      for (z in ["1"]) { hi(@s) }
    }`;
    expect((await lists(event)).end).toEqual([
      'forEach',
      'setVariable',
      'forEach',
      'request hi',
      'endAction',
      'endForEach',
      'endForEach',
    ]);
  });

  test('without an endable action has no end', async () => {
    expect((await lists('at 0s..2s for (x in ["#a"]) { once(@@x) }')).end).toEqual([]);
  });
});

test.each([
  ['an if event', 'at 0s..2s if (@@loopIndex == 0) { hi("#a") } else { once("#a") }'],
  ['an if in a for event', 'at 0s..2s for (x in ["#a"]) { if (@@loopIndex == 0) { hi(@@x) } }'],
  [
    'a loop with break',
    'at 0s..2s for (x in ["#a"]) { hi(@@x) if (@@loopIndex == 0) { break } once("#b") }',
  ],
])('%s ends nothing and warns', async (_what, event) => {
  expect((await lists(event)).end).toEqual([]);
  expect(await warnings(event)).toHaveLength(1);
});
