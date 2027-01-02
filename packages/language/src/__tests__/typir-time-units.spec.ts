/**
 * Regression tests for unit-aware timeline time validation.
 *
 * Audit findings:
 * - "checkValidTimeRange compares raw time values and ignores units, rejecting
 *   valid ranges like 500ms..2s or 90s..2m"
 * - "extractTimeValue ignores m/h units, relative times and property-chain
 *   times, giving spurious and missed time-range errors"
 *
 * Time ranges are validated by exactly one rule (`TimelineValidator.checkEventTimes`), so an invalid range must
 * yield exactly one diagnostic.
 */
import { beforeAll, describe, expect, test } from 'vitest';
import { messageText } from '../utils/diagnostic-message.js';
import { createTestContext, DiagnosticSeverity, type TestContext } from './test-helpers.js';

const TIME_MESSAGE = /start time|end time|duration|delay/i;

describe('Timeline time validation is unit-aware', () => {
  let ctx: TestContext;

  beforeAll(() => {
    ctx = createTestContext();
  });

  async function timeErrors(timelineBody: string): Promise<string[]> {
    const code = `
      const items = ["a", "b"]
      timeline "Test" in "#app" using raf {
        ${timelineBody}
      }
    `;
    const document = await ctx.parse(code);
    await ctx.services.shared.workspace.DocumentBuilder.build([document], { validation: true });
    expect(document.parseResult.parserErrors).toEqual([]);
    return (document.diagnostics ?? [])
      .filter(
        d => d.severity === DiagnosticSeverity.Error && TIME_MESSAGE.test(messageText(d.message))
      )
      .map(d => messageText(d.message));
  }

  const timed = (range: string) => `at ${range} [ selectElement("#box") ] [ ]`;

  test.each(['500ms..2s', '90s..2m', '30s..1m', '59m..1h', '1m..1.5h', '0s..1m + 500ms'])(
    'accepts valid mixed-unit range %s',
    async range => {
      expect(await timeErrors(timed(range))).toEqual([]);
    }
  );

  test.each(['1s..500ms', '2m..90s', '61m..1h', '5s..2s'])(
    'rejects inverted range %s with exactly one diagnostic',
    async range => {
      const errors = await timeErrors(timed(range));
      expect(errors).toHaveLength(1);
      expect(errors[0]).toMatch(/end time .* must be greater than start time/);
    }
  );

  test('reports seconds-converted values in the message', async () => {
    const [message] = await timeErrors(timed('2m..90s'));
    expect(message).toContain('90s');
    expect(message).toContain('120s');
  });

  test('accepts relative ranges like +0s..+5s', async () => {
    expect(await timeErrors(`${timed('0s..2s')} ${timed('+0s..+5s')}`)).toEqual([]);
  });

  test('rejects an inverted relative range +5s..+2s', async () => {
    const errors = await timeErrors(`${timed('0s..2s')} ${timed('+5s..+2s')}`);
    expect(errors).toHaveLength(1);
    expect(errors[0]).toMatch(/end time .* must be greater than start time/);
  });

  test('does not flag a range whose end is a property chain', async () => {
    expect(await timeErrors(timed('0s..$globaldata.endTime'))).toEqual([]);
  });

  test('accepts minute and hour durations in sequence items', async () => {
    expect(
      await timeErrors(`sequence { selectElement("#a") for 1m  selectElement("#b") for 0.5h }`)
    ).toEqual([]);
  });

  test('does not flag property-chain stagger durations', async () => {
    // The unit-aware duration rule has nothing to say about a property chain. (The chain itself
    // is rejected by TimelineValidator.checkPropertyChainInTime, since it cannot compile.)
    const durationErrors = (
      await timeErrors(`stagger 200ms items with selectElement(".item") for $globaldata.duration`)
    ).filter(
      message => !/^(?:Property references are not supported|Nothing in this)/.test(message)
    );
    expect(durationErrors).toEqual([]);
  });

  test.each([
    ['a stagger duration', 'stagger 200ms items with selectElement(".item") for +1s'],
    ['a stagger delay', 'stagger +200ms items with selectElement(".item") for 1s'],
    ['a sequence item', 'sequence { selectElement(".item") for +2s }'],
  ])('rejects a relative time as %s', async (_what, event) => {
    const errors = await timeErrors(event);
    expect(errors).toHaveLength(1);
    expect(errors[0]).toContain('cannot be a relative time');
  });

  test.each([
    ['a label', 'at 5s..8s as intro [] []  at intro.end..6s [] []', 'end time (6s)'],
    ['a mark', 'mark later at 9s  at later..6s [] []', 'end time (6s)'],
    ['a relative start', 'at 0s..8s [] []  at +1s..5s [] []', 'start time (9s)'],
    ['a label minus a time', 'at 1s..2s as a [] []  at a.start - 3s..6s [] []', '(got -2s)'],
    [
      'the anchor of a stagger',
      'at 1s..2s as a [] []  stagger 1s [1] at a.start - 3s for 1s [] []',
      '(got -2s)',
    ],
    ['labels in a duration', 'at 1s..2s as a [] []  at 5s for a.start - a.end [] []', '(got -1s)'],
  ])('rejects an event that would never play, by %s', async (_what, events, message) => {
    const errors = await timeErrors(events);
    expect(errors).toHaveLength(1);
    expect(errors[0]).toContain(message);
  });

  test('still rejects a zero stagger delay expressed in another unit', async () => {
    const errors = await timeErrors(`stagger 0ms items with selectElement(".item") for 1m`);
    expect(errors).toHaveLength(1);
    expect(errors[0]).toContain('delay');
  });
});
