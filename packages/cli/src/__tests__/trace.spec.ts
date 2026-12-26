/**
 * Spec 062 phase 5: the recording of a smoke run. The fixture passes `eligian check` and loses its
 * selected element when it plays: `forget` clears the keys it gets as an argument.
 */
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { describe, expect, it } from 'vitest';
import { runSmoke, type SmokeCommandOptions, smokeFile } from '../smoke/smoke-command.js';
import { parseTraceFilter, type TraceFilter } from '../trace/trace.js';

const FIXTURE = path.join(
  path.dirname(fileURLToPath(import.meta.url)),
  '__fixtures__',
  'lost-selection'
);
const options = (over: Partial<SmokeCommandOptions> = {}): SmokeCommandOptions => ({
  format: 'ndjson',
  strict: true,
  cwd: FIXTURE,
  ...over,
});
const trace = async (filter: TraceFilter, over: Partial<SmokeCommandOptions> = {}) => {
  const result = await smokeFile(
    path.join(FIXTURE, 'main.eligian'),
    options({ trace: filter, ...over })
  );
  return result.trace!;
};

describe('the trace of a smoke run', () => {
  it('names the operation that took the selected element away, with its line', async () => {
    const { total, operations } = await trace({ failed: true });

    expect(total).toBe(1);
    expect(operations).toEqual([
      expect.objectContaining({
        timeline: 'Show',
        position: 3,
        action: 'highlight',
        operation: 'addClass',
        at: 'lib.eligian:4:3',
        calledFrom: { action: 'forget', at: 'main.eligian:9:3' },
        status: 'failed',
        error: expect.stringContaining('addClass'),
        selectionLostBy: {
          seq: expect.any(Number),
          operation: 'clearOperationData',
          action: 'forget',
          at: 'main.eligian:8:3',
        },
      }),
    ]);
  });

  it('has the operations at a position, with what each one changed', async () => {
    const { operations } = await trace({ timeline: 'Show', from: 0, to: 0 });

    expect(operations!.map(({ operation, data }) => [operation, data])).toEqual([
      [
        'selectElement',
        {
          selector: { before: '"#title"', after: null },
          selectedElement: { before: null, after: '$(<h1#title>)' },
        },
      ],
      [
        'addClass',
        {
          className: { before: '"lit"', after: null },
          selectedElement: { before: '$(<h1#title>)', after: '$(<h1#title.lit>)' },
        },
      ],
    ]);
  });

  it('has the history of an element', async () => {
    const { elements, operations } = await trace({ element: '#title', from: 0, to: 2 });

    expect(operations).toBeUndefined();
    expect(elements).toHaveLength(1);
    expect(elements![0].history).toEqual([
      expect.objectContaining({ operation: null, changes: ['inserted: as a part of <div#stage>'] }),
      expect.objectContaining({
        operation: 'addClass',
        position: 0,
        at: expect.stringMatching(/^main\.eligian:13:/),
        changes: ['class: +lit'],
      }),
      expect.objectContaining({ operation: 'removeClass', position: 2, changes: ['class: −lit'] }),
    ]);
  });

  it('records the scenario instead of the walk', async () => {
    const { operations } = await trace(
      { operation: 'removeClass' },
      { scenario: { steps: [{ seek: 1 }, { seek: 2.5 }] } }
    );

    expect(operations!.map(({ position }) => Math.round(position * 10) / 10)).toEqual([2.5]);
  });

  it('keeps the last ones of a limit and says how many there are', async () => {
    const all = await trace({});
    const last = await trace({ limit: 2 });

    expect(last.total).toBe(all.total);
    expect(all.total).toBeGreaterThan(2);
    expect(last.operations!.map(({ seq }) => seq)).toEqual(
      all.operations!.slice(-2).map(({ seq }) => seq)
    );
  });

  it('is not made without a filter, and leaves no hook behind', async () => {
    const result = await smokeFile(path.join(FIXTURE, 'main.eligian'), options());

    expect(result).not.toHaveProperty('trace');
    expect(window).not.toHaveProperty('__ELIGIUS_DEVTOOLS_HOOK__');
  });

  it('reports a selector that is none', async () => {
    const result = await smokeFile(
      path.join(FIXTURE, 'main.eligian'),
      options({ trace: { element: '#t[' } })
    );

    expect(result.problems.map(({ message }) => message)).toEqual([
      'trace: "#t[" is not a selector',
    ]);
  });

  it('needs ndjson', async () => {
    const outcome = await runSmoke(['main.eligian'], options({ format: 'pretty', trace: {} }));

    expect(outcome.exitCode).toBe(2);
    expect(outcome.output).toContain('--format ndjson');
  });

  it('refuses a filter with a mistake in it', () => {
    expect(parseTraceFilter('{"from":1}')).toEqual({ from: 1 });
    expect(parseTraceFilter('{"fro":1}')).toEqual({ message: expect.stringContaining('fro') });
    expect(parseTraceFilter('{')).toEqual({ message: expect.stringContaining('not JSON') });
  });
});
