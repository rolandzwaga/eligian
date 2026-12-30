/**
 * Open time ranges (`at 5s.. [ … ]`, `stagger … at 2s.. [ … ]`) in the IDE:
 * Outline, timeline (Gantt) view, inlay hints, the timeline hover, the
 * formatter, the `start for <length>` refactoring and the `at` snippet's start.
 */
import type { LangiumDocument } from 'langium';
import { beforeAll, describe, expect, test } from 'vitest';
import type { DocumentSymbol, InlayHint, MarkupContent } from 'vscode-languageserver';
import { createTestContext, type TestContext } from '../../__tests__/test-helpers.js';
import { previousEventEnd } from '../../completion/timeline-events.js';
import { isTimedEvent, isTimeline, type Program, type Timeline } from '../../generated/ast.js';
import { buildTimelineHover } from '../../hover/timeline-hover.js';
import { durationText } from '../../timeline/time-range-actions.js';
import type { EligianInlayHintProvider } from '../eligian-inlay-hint-provider.js';
import { formatSource } from '../format-source.js';
import { timelineGantt } from '../timeline-gantt.js';

const SOURCE = `timeline "t" in "#stage" using raf {
  at 0s..4s as intro [ selectElement("#a") ]
  at intro.start + 1s.. as keep [ selectElement("#b") addClass("in") ] [ selectElement("#b") removeClass("in") ]
  at +1s for 2s [ selectElement("#c") ]
  stagger 500ms ["#d", "#e"] at keep.start.. [ selectElement(@@item) ]
}`;

function outline(symbols: DocumentSymbol[] | undefined, depth = 0): string[] {
  return (symbols ?? []).flatMap(s => [
    `${'  '.repeat(depth)}${s.name}${s.detail ? ` — ${s.detail}` : ''}`,
    ...outline(s.children, depth + 1),
  ]);
}

const hoverText = (timeline: Timeline): string =>
  (buildTimelineHover(timeline).contents as MarkupContent).value;

describe('open time ranges in the IDE', () => {
  let ctx: TestContext;

  beforeAll(async () => {
    ctx = createTestContext();
    // The inlay hint provider reads the client settings once the configuration is ready
    void ctx.services.Eligian.lsp.InlayHintProvider;
    await new Promise(resolve => setTimeout(resolve, 0));
  });

  const built = async (code: string): Promise<LangiumDocument<Program>> => {
    const document = await ctx.parse(code);
    await ctx.services.shared.workspace.DocumentBuilder.build([document], { validation: false });
    return document;
  };
  const timelineOf = (document: LangiumDocument<Program>): Timeline =>
    document.parseResult.value.statements.find(isTimeline)!;

  test('the Outline shows an open range as `start..` and open stagger items from their first start', async () => {
    const document = await built(SOURCE);
    const symbols = await ctx.services.Eligian.lsp.DocumentSymbolProvider?.getSymbols(document, {
      textDocument: { uri: document.uri.toString() },
    });
    expect(outline(symbols as DocumentSymbol[])).toEqual([
      'timeline "t" — raf · 0s..7s',
      '  at 0s..4s as intro — selectElement',
      '  at 1s.. as keep — selectElement, addClass',
      '  at 5s..7s — selectElement',
      '  stagger 1s.. ×2 — selectElement',
    ]);
  });

  test('the Gantt view draws open ranges to the timeline end, marked open', async () => {
    const [main] = timelineGantt((await built(SOURCE)).parseResult.value);
    expect(main.duration).toBe(7);
    expect(main.bars.map(b => [b.label, b.start, b.end, b.open ?? false])).toEqual([
      ['intro', 0, 4, false],
      ['keep', 1, 7, true],
      ['stagger 1/2 "#d"', 1, 7, true],
      ['stagger 2/2 "#e"', 1.5, 7, true],
      ['at', 5, 7, false],
    ]);
  });

  test('an open range after the last closed end is a bar of its own start', async () => {
    const [main] = timelineGantt(
      (
        await built(`timeline "t" in "#stage" using raf {
  at 0s..2s [ selectElement("#a") ]
  at 3s.. [ selectElement("#b") ]
}`)
      ).parseResult.value
    );
    expect(main.duration).toBe(2);
    expect(main.bars.map(b => [b.start, b.end, b.open ?? false])).toEqual([
      [0, 2, false],
      [3, 3, true],
    ]);
  });

  test('inlay hints: a computed open range shows `‹start..›`, open stagger items their starts', async () => {
    const provider = ctx.services.Eligian.lsp.InlayHintProvider as EligianInlayHintProvider;
    const document = await built(SOURCE);
    provider.setParameterNameHints('none');
    try {
      const hints = (await provider.getInlayHints(document, {
        textDocument: { uri: document.uri.toString() },
        range: {
          start: { line: 0, character: 0 },
          end: document.textDocument.positionAt(SOURCE.length),
        },
      })) as InlayHint[];
      const labels = hints.map(h => {
        const offset = document.textDocument.offsetAt(h.position);
        return `${SOURCE.slice(Math.max(0, offset - 6), offset)}${h.label}`;
      });
      expect(labels).toEqual([
        'g raf ‹7s›',
        '+ 1s..‹1s..›',
        'for 2s‹5s..7s›',
        'tart..‹starts 1s..1.5s ×2›',
      ]);
    } finally {
      provider.setParameterNameHints('literals');
    }
  });

  test('a plain open range (`at 5s..`) gets no hint', async () => {
    const provider = ctx.services.Eligian.lsp.InlayHintProvider as EligianInlayHintProvider;
    const code = `timeline "t" in "#stage" using raf duration 9s {
  at 5s.. [ selectElement("#a") ]
}`;
    const document = await built(code);
    provider.setParameterNameHints('none');
    try {
      const hints = (await provider.getInlayHints(document, {
        textDocument: { uri: document.uri.toString() },
        range: {
          start: { line: 0, character: 0 },
          end: document.textDocument.positionAt(code.length),
        },
      })) as InlayHint[];
      expect(hints).toEqual([]);
    } finally {
      provider.setParameterNameHints('literals');
    }
  });

  test('the timeline hover leaves open ranges out of the duration', async () => {
    const timeline = timelineOf(
      await built(`timeline "t" in "#stage" using raf {
  at 0s..4s [ selectElement("#a") ]
  at 10s.. [ selectElement("#b") ]
}`)
    );
    expect(hoverText(timeline)).toContain('**Duration:** 4s (end of the last event)');
  });

  test.each([
    ['a sequence', 'sequence { for 2s [ log("a") ] for 3s [ log("b") ] }', '5s'],
    ['a relative time', 'at 0s..4s [ log("a") ] at +1s..+4s [ log("b") ]', '8s'],
    ['a label', 'at 0s..4s as x [ log("a") ] at x.end + 1s for 2s [ log("b") ]', '7s'],
    ['a sum that a computer rounds', 'at 0.1s for 0.2s [ log("a") ]', '0.3s'],
  ])('the timeline hover knows the duration with %s', async (_name, body, duration) => {
    const timeline = timelineOf(await built(`timeline "t" in "#stage" using raf { ${body} }`));
    expect(hoverText(timeline)).toContain(`**Duration:** ${duration} (end of the last event)`);
  });

  test('no `start for <length>` refactoring for an open range', async () => {
    const timeline = timelineOf(await built(SOURCE));
    const open = timeline.events.filter(isTimedEvent)[1];
    expect(durationText(open.timeRange)).toBeUndefined();
  });

  test("the `at` snippet's start skips open ranges and open stagger items", async () => {
    const code = `timeline "t" in "#stage" using raf {
  at 0s..4s [ selectElement("#a") ]
  at 6s.. [ selectElement("#b") ]
  stagger 1s ["#a"] at 7s.. [ selectElement(@@item) ]

}`;
    const timeline = timelineOf(await built(code));
    expect(previousEventEnd(timeline, code.lastIndexOf('}'))).toBe(4);
  });

  test('the formatter writes `at 5s.. [`: no space before .., one after', async () => {
    const messy = `timeline "t" in "#stage" using raf {
  at 5s ..   [ selectElement("#a") ]
  at 6s..fadeIn("#b")
  at 7s ..as   keep [ selectElement("#a") ]
  at 8s..   target "#a" [ addClass("in") ]
  at 0s .. 2s [ selectElement("#a") ]
  stagger 1s ["#a"] at 2s  ..with fadeIn()
  stagger 1s ["#a"] at 2s..[ selectElement(@@item) ]
}`;
    const formatted = (await formatSource(messy)).text;
    expect(formatted).toBe(`timeline "t" in "#stage" using raf {
  at 5s.. [ selectElement("#a") ]
  at 6s.. fadeIn("#b")
  at 7s.. as keep [ selectElement("#a") ]
  at 8s.. target "#a" [ addClass("in") ]
  at 0s..2s [ selectElement("#a") ]
  stagger 1s ["#a"] at 2s.. with fadeIn()
  stagger 1s ["#a"] at 2s.. [ selectElement(@@item) ]
}`);
    expect((await formatSource(formatted)).text).toBe(formatted);
  });
});
