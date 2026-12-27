/**
 * Open time ranges (`at <start>.. [ … ]`, open stagger items): validation.
 *
 * `keep.end` of an open range is an error (it has no end); `keep.start` is
 * fine; the start/end ordering and "ends after the timeline" checks skip open
 * ranges; the start must still not be negative.
 */
import { beforeAll, describe, expect, test } from 'vitest';
import { messageText } from '../utils/diagnostic-message.js';
import { openRangeEndMessage } from '../utils/time-constants.js';
import { createTestContext, type TestContext } from './test-helpers.js';

describe('Open time ranges (validation)', () => {
  let ctx: TestContext;

  beforeAll(() => {
    ctx = createTestContext();
  });

  async function diagnostics(timelineBody: string, header = '') {
    const document = await ctx.parse(`
      action a() [ log("x") ]
      timeline "t" in "#app" using raf${header} {
        ${timelineBody}
      }
    `);
    await ctx.services.shared.workspace.DocumentBuilder.build([document], { validation: true });
    expect(document.parseResult.parserErrors).toEqual([]);
    const all = document.diagnostics ?? [];
    const code = (d: (typeof all)[number]) =>
      (d.data as { code?: string } | undefined)?.code ?? d.code;
    return {
      all,
      codes: all.map(code),
      messages: all.map(d => messageText(d.message)),
    };
  }

  test('label.end of an open range is an error with a clear message', async () => {
    const { codes, messages } = await diagnostics(`
      at 0s.. as keep [ log("a") ]
      at keep.end for 1s a()`);
    expect(codes).toContain('event-label-open-end');
    expect(messages).toContain(openRangeEndMessage('keep'));
    expect(openRangeEndMessage('keep')).toBe(
      "'keep' is an open range: it has no end (only 'keep.start')"
    );
  });

  test('label.start of an open range is fine', async () => {
    const { all } = await diagnostics(`
      at 2s.. as keep [ log("a") ]
      at keep.start + 1s for 1s a()`);
    expect(all.filter(d => d.severity === 1 && !/CSS/.test(messageText(d.message)))).toEqual([]);
  });

  test('seek keep.end is an error too; seek keep.start is fine', async () => {
    const { codes } = await diagnostics(`
      on enter [
        on click "#a" seek keep.end
        on click "#b" seek keep.start
      ]
      at 2s.. as keep [ log("a") ]`);
    expect(codes.filter(c => c === 'event-label-open-end')).toHaveLength(1);
    expect(codes).not.toContain('event_label_time_unknown');
  });

  test('no start/end ordering error for an open range, a negative start is still one', async () => {
    const open = await diagnostics('at 5s.. a()');
    expect(open.messages.filter(m => /start time|end time/i.test(m))).toEqual([]);

    const negative = await diagnostics('at 0s - 1s.. a()');
    expect(negative.messages).toContain('Timeline event start time cannot be negative (got -1s)');
  });

  test('an open range is not an event that ends after the timeline duration', async () => {
    const { codes } = await diagnostics('at 5s.. a()\n at 0s..20s a()', ' duration 10s');
    expect(codes.filter(c => c === 'event-ends-after-timeline')).toHaveLength(1);
  });

  test('relative times, labels, stagger and sequence items count too, by the time they resolve to', async () => {
    const late = async (body: string) => {
      const { codes, messages } = await diagnostics(body, ' duration 10s');
      expect(codes.filter(c => c === 'event-ends-after-timeline')).toHaveLength(
        messages.filter(m => m.includes("after the timeline's duration")).length
      );
      return messages.filter(m => m.includes("after the timeline's duration"));
    };
    expect(await late('at 0s..8s a()\n at +1s..+4s a()')).toEqual([
      expect.stringMatching(/^This event ends at 12s.*give it no end \("at 9s\.\."\)$/),
    ]);
    expect(await late('at 0s..9s as x a()\n at x.end..x.end + 2s a()')).toHaveLength(1);
    // One warning for the stagger, at its first late item
    expect(await late('stagger 2s ["#a", "#b", "#c"] at 5s with a() for 4s')).toEqual([
      expect.stringMatching(
        /^Item 2 of this stagger ends at 11s.*"for" is the length of each item/
      ),
    ]);
    expect(await late('sequence { a() for 6s a() for 6s }')).toEqual([
      expect.stringMatching(/^This sequence item ends at 12s/),
    ]);
    expect(await late('at 0s..8s a()\n at +0s..+2s a()')).toEqual([]);
    expect(await late('stagger 2s ["#a", "#b"] at 5s.. with a()')).toEqual([]);
  });

  test('an event past the end of the timeline never starts', async () => {
    const never = async (body: string, header = '') =>
      (await diagnostics(body, header)).messages.filter(m => m.includes('so it never starts'));
    // An open range is not counted in the duration, which is 2 s here
    expect(await never('at 0s..2s a()\n at 3s.. a()')).toEqual([
      expect.stringMatching(/^This event at 3s lies outside.*\(0s\.\.2s\).*using raf duration 10s/),
    ]);
    expect(await never('at 1s.. a()')).toHaveLength(1);
    expect(await never('at 0s..2s a()\n stagger 1s ["#a", "#b"] at 1500ms.. with a()')).toEqual([
      expect.stringMatching(/^Item 2 of this stagger at 2\.5s lies outside/),
    ]);
    expect(await never('at 0s..2s a()\n at 2s.. a()')).toEqual([]);
    expect(await never('at 0s.. a()')).toEqual([]);

    // With a duration in the header; not reported a second time as an event that ends too late
    expect(await never('at 0s..2s a()\n at 3s.. a()', ' duration 10s')).toEqual([]);
    const { codes } = await diagnostics('at 12s..14s a()', ' duration 10s');
    expect(codes).toContain('event-starts-after-timeline');
    expect(codes).not.toContain('event-ends-after-timeline');
  });

  test('open stagger items: no duration check, the delay is still checked', async () => {
    const ok = await diagnostics('stagger 200ms ["#a", "#b"] at 1s.. with a()');
    expect(ok.all.filter(d => d.severity === 1 && !/CSS/.test(messageText(d.message)))).toEqual([]);

    const zero = await diagnostics('stagger 0s ["#a", "#b"] at 1s.. with a()');
    expect(zero.codes).toContain('stagger-delay-not-positive');
    expect(zero.codes).not.toContain('stagger-duration-not-positive');
  });
});
