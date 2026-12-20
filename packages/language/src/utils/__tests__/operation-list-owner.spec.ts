/**
 * operationListOwner: the nearest operation list holding a node, looking
 * through for / if / else / with (spec 060 phase 2, FR-024; shared by D6 and D7).
 */

import { AstUtils } from 'langium';
import { beforeAll, describe, expect, it } from 'vitest';
import { createTestContext, type TestContext } from '../../__tests__/test-helpers.js';
import {
  InitBlock,
  InlineEndableAction,
  isOperationCall,
  type OperationCall,
  type Program,
  TimedEvent,
  TimelineLifecycle,
} from '../../generated/ast.js';
import { getOperationCallName } from '../operation-call-utils.js';
import { operationListOwner } from '../operation-list-owner.js';

describe('operationListOwner', () => {
  let ctx: TestContext;

  beforeAll(() => {
    ctx = createTestContext();
  });

  const timeline = (body: string): string =>
    ['timeline "t" in "#s" using raf {', `  ${body}`, '}'].join('\n');

  /** Parses `source` and returns the one call named `name`. */
  const callNamed = async (source: string, name: string): Promise<OperationCall> => {
    const program: Program = (await ctx.parse(source)).parseResult.value;
    const calls = AstUtils.streamAst(program)
      .filter(isOperationCall)
      .filter(call => getOperationCallName(call) === name)
      .toArray();
    expect(calls).toHaveLength(1);
    return calls[0];
  };

  it('a call directly in an at start list', async () => {
    const call = await callNamed(timeline('at 0s..1s [ x() ]'), 'x');
    const at = operationListOwner(call);
    expect(at?.owner.$type).toBe(InlineEndableAction.$type);
    expect(at?.property).toBe('startOperations');
  });

  it('a call in an at end list', async () => {
    const call = await callNamed(timeline('at 0s..1s [ ] [ x() ]'), 'x');
    const at = operationListOwner(call);
    expect(at?.owner.$type).toBe(InlineEndableAction.$type);
    expect(at?.property).toBe('endOperations');
  });

  it.each([
    ['for', 'at 0s..1s [ for (i in [1, 2]) { x() } ]'],
    ['if', 'at 0s..1s [ if (true) { x() } ]'],
    ['else', 'at 0s..1s [ if (true) { y() } else { x() } ]'],
    ['else if', 'at 0s..1s [ if (true) { y() } else if (false) { x() } ]'],
    ['with', 'at 0s..1s [ with "#s" { x() } ]'],
    ['nested', 'at 0s..1s [ with "#s" { for (i in [1]) { if (true) { x() } } } ]'],
  ])('looks through %s in an at start list', async (_label, body) => {
    const call = await callNamed(timeline(body), 'x');
    const at = operationListOwner(call);
    expect(at?.owner.$type).toBe(InlineEndableAction.$type);
    expect(at?.property).toBe('startOperations');
  });

  it('a bare call of a timed event', async () => {
    const call = await callNamed(timeline('at 0s..1s x()'), 'x');
    const at = operationListOwner(call);
    expect(at?.owner.$type).toBe(TimedEvent.$type);
    expect(at?.property).toBe('action');
  });

  it('a call in the init block', async () => {
    const call = await callNamed('init [ x() ]', 'x');
    const at = operationListOwner(call);
    expect(at?.owner.$type).toBe(InitBlock.$type);
    expect(at?.property).toBe('startOperations');
  });

  it('a call in on enter', async () => {
    const call = await callNamed(timeline('on enter [ x() ]'), 'x');
    const at = operationListOwner(call);
    expect(at?.owner.$type).toBe(TimelineLifecycle.$type);
    expect(at?.property).toBe('operations');
  });

  it('a node without a container has no owner', async () => {
    const program: Program = (await ctx.parse('init [ x() ]')).parseResult.value;
    expect(operationListOwner(program)).toBeUndefined();
  });
});
