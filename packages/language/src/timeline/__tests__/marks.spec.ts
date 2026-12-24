/**
 * Marks: `mark vscode at 39s` names a moment of a timeline, and a label
 * without an edge (`intro`) is the start of its event.
 */
import { Effect } from 'effect';
import { expectCompletion } from 'langium/test';
import { beforeAll, describe, expect, test } from 'vitest';
import type { CodeAction } from 'vscode-languageserver';
import type { CompletionList } from 'vscode-languageserver-protocol';
import {
  createTestContext,
  DiagnosticSeverity,
  hoverContentsText,
  type TestContext,
} from '../../__tests__/test-helpers.js';
import { transformAST } from '../../compiler/ast-transformer.js';
import { resolveTimelineTimes } from '../../compiler/transformers/time-resolver.js';
import { isTimeline } from '../../generated/ast.js';
import { timelineGantt } from '../../lsp/timeline-gantt.js';
import { messageText } from '../../utils/diagnostic-message.js';

describe('marks', () => {
  let ctx: TestContext;

  beforeAll(() => {
    ctx = createTestContext();
  });

  async function check(code: string) {
    const { diagnostics, program, document } = await ctx.parseAndValidate(code);
    expect(document.parseResult.parserErrors.map(e => e.message)).toEqual([]);
    const errors = diagnostics
      .filter(d => d.severity === DiagnosticSeverity.Error)
      // No stylesheet is imported in these programs
      .filter(d => !messageText(d.message).startsWith('Unknown CSS'));
    return { errors, program, document };
  }

  /** `code: message` of every error of a timeline body. */
  async function errorsOf(body: string, before = '', header = 'using raf') {
    const { errors } = await check(`${before}\ntimeline "t" in "#stage" ${header} {\n${body}\n}`);
    return errors.map(e => `${e.code}: ${messageText(e.message)}`);
  }

  async function compile(code: string) {
    const { errors, program } = await check(code);
    expect(errors.map(e => messageText(e.message))).toEqual([]);
    const ir = await Effect.runPromise(transformAST(program));
    const timeline = ir.config.timelines[0];
    return {
      json: JSON.stringify(ir.config),
      duration: timeline.duration,
      spans: timeline.timelineActions.map(a => [a.duration.start, a.duration.end]),
      resolved: resolveTimelineTimes(program.statements.find(isTimeline)!),
    };
  }

  const EVENT = '[ selectElement("#a") ]';

  test('a mark stands for its time, and changes no other time', async () => {
    const { spans, duration, resolved } = await compile(`const beat = 7s
timeline "t" in "#stage" using raf {
  at 0s..10s as intro ${EVENT}
  mark vscode at intro.start + 3s
  mark middle at vscode + @beat / 2
  mark after at +1s
  at +2s..+4s ${EVENT}
  at vscode + 2s.. ${EVENT}
  at middle for 1s ${EVENT}
  at after..after + 1s ${EVENT}
  mark last at 12s
}`);
    expect([...resolved.marks].map(([mark, time]) => [mark.name, time])).toEqual([
      ['vscode', 3],
      ['middle', 6.5],
      ['after', 11],
      ['last', 12],
    ]);
    // `+2s` counts from the event before the marks
    expect(spans).toEqual([
      [0, 10],
      [12, 14],
      [5, undefined],
      [6.5, 7.5],
      [11, 12],
    ]);
    expect(duration).toBe(14);
  });

  test('seek and navigate use marks of the timeline they play, in any order', async () => {
    const { json } = await compile(`timeline "main" in "#stage" using raf {
  on enter [
    on click "#to-vscode" seek vscode
    on click "#to-intro" seek intro
    on click "#to-hub" navigate "hub" at cards
  ]
  at 2s..60s as intro ${EVENT}
  mark vscode at 39s
}
timeline "hub" in "#stage" using raf {
  at 0s..20s ${EVENT}
  mark cards at 12.5s
}`);
    expect(json).toMatch(/[[:,]39[\],}]/);
    expect(json).toMatch(/[[:,]12\.5[\],}]/);
  });

  test('a route, the duration and a stagger anchor use a mark', async () => {
    const { json, spans, duration } = await compile(`action f(sel: string) [ selectElement(sel) ]
timeline "t" in "#stage" using raf duration finish + 1s {
  route "home" at 0s
  route "vscode" at vscode
  mark vscode at 4s
  stagger 500ms ["#a", "#b"] at vscode with f() for 1s
  mark finish at 9s
}`);
    expect(json).toContain('"position":4');
    expect(spans).toEqual([
      [4, 5],
      [4.5, 5.5],
    ]);
    expect(duration).toBe(10);
  });

  test('a bare label is the start of its event, also of a sequence item', async () => {
    const { spans } = await compile(`action f(sel: string) [ selectElement(sel) ]
timeline "t" in "#stage" using raf {
  at 3s..5s as intro ${EVENT}
  sequence {
    f("#a") for 2s
    f("#b") for 2s as second
  }
  at intro + 1s..second ${EVENT}
  at 1s.. as keep ${EVENT}
  at keep..keep + 1s ${EVENT}
}`);
    expect(spans.slice(3)).toEqual([
      [4, 7],
      [1, undefined],
      [1, 2],
    ]);
  });

  test('an open range followed by a call, target or as is no label', async () => {
    const { spans } = await compile(`action show(sel: string) [ selectElement(sel) ]
timeline "t" in "#stage" using raf {
  at 5s.. show("#x")
  at 5s.. target "#x" [ addClass("a") ]
  at 5s.. as keep ${EVENT}
  mark show at 6s
  at 5s..show show("#x")
}`);
    expect(spans).toEqual([
      [5, undefined],
      [5, undefined],
      [5, undefined],
      [5, 6],
    ]);
  });

  test('mark stays usable as a name', async () => {
    const { spans } = await compile(`const mark = 2s
action mark(target: string) [ selectElement(target) ]
timeline "t" in "#stage" using raf {
  at 0s..@mark mark("#a")
  mark mark at 3s
  at mark..mark + 1s mark("#a")
}`);
    expect(spans).toEqual([
      [0, 2],
      [3, 4],
    ]);
  });

  describe('errors', () => {
    const BODY = `  at 0s..10s as intro ${EVENT}\n  mark vscode at 3s\n`;

    test('a misspelled name comes with the closest one, and a quick fix', async () => {
      const { errors, document } = await check(
        `timeline "main" in "#stage" using raf {\n  on enter [ on click "#b" seek vscod ]\n${BODY}}`
      );
      expect(errors.map(e => messageText(e.message))).toEqual([
        `No mark or event label is named 'vscod' in timeline "main". Did you mean: vscode?`,
      ]);
      expect(errors[0].code).toBe('unresolved-reference');
      const actions = (await ctx.services.Eligian.lsp.CodeActionProvider!.getCodeActions(document, {
        textDocument: { uri: document.uri.toString() },
        range: errors[0].range,
        context: { diagnostics: errors },
      })) as CodeAction[];
      const fix = actions.find(a => a.title === "Change to 'vscode'")!;
      expect(fix.edit?.changes?.[document.uri.toString()]).toEqual([
        { range: errors[0].range, newText: 'vscode' },
      ]);
    });

    test('a constant written without the at sign', async () => {
      expect(await errorsOf(`${BODY}  mark b at beat`, 'const beat = 7s')).toEqual([
        `unresolved-reference: No mark or event label is named 'beat' in timeline "t". 'beat' is a constant: write '@beat'`,
      ]);
    });

    test.each([
      [
        'an edge of a mark',
        `at vscode.start..vscode + 1s ${EVENT}`,
        "invalid_event_edge: 'vscode.start': a mark is one moment, write 'vscode'",
      ],
      [
        'a mark after its use',
        `at later..11s ${EVENT}\n  mark later at 10s`,
        "event_label_not_before: 'later' is not defined before this time: a time can only refer to events and marks earlier in the timeline",
      ],
      [
        'a mark that uses a later label',
        `mark a at later.start\n  at 11s..12s as later ${EVENT}`,
        "event_label_not_before: 'later' is not defined before this time: a time can only refer to events and marks earlier in the timeline",
      ],
      [
        'a name used twice',
        'mark intro at 4s',
        "duplicate_event_label: Duplicate mark 'intro' in this timeline",
      ],
      [
        'a mark past the end',
        'mark late at 11s',
        `mark-time-out-of-range: Mark 'late' at 11s lies outside timeline "t" (0s..10s)`,
      ],
      [
        'a mark before 0s',
        'mark early at vscode - 4s',
        `mark-time-out-of-range: Mark 'early' at -1s lies before the start (0s) of timeline "t"`,
      ],
      [
        'a time that cannot be known',
        'mark half at vscode / 0',
        "mark-time-unknown: The time of mark 'half' is not known at compile time: use times, constants, and labels and marks before it",
      ],
    ])('%s', async (_, line, expected) => {
      expect(await errorsOf(`${BODY}  ${line}`)).toEqual([expected]);
    });

    test('a video timeline may have marks past its events', async () => {
      const header = 'using video from "./clip.mp4"';
      const errors = await errorsOf(`${BODY}  mark late at 95s`, '', header);
      expect(errors.filter(e => e.startsWith('mark-'))).toEqual([]);
    });
  });

  describe('editor', () => {
    const CODE = `timeline "main" in "#stage" using raf {
  on enter [ on click "#b" seek vscode ]
  at 0s..10s as intro ${EVENT}
  mark vscode at intro + 3s
  mark finish at 9s
}`;

    test('outline, timeline view, code lens and inlay hint', async () => {
      const { document, program } = await check(CODE);
      const { lsp } = ctx.services.Eligian;
      const params = { textDocument: { uri: document.uri.toString() } };

      const symbols = await lsp.DocumentSymbolProvider!.getSymbols(document, params);
      const children = symbols.find(s => s.name.includes('main'))!.children!;
      expect(children.map(c => c.name).slice(-3)).toEqual([
        'at 0s..10s as intro',
        'mark vscode',
        'mark finish',
      ]);
      expect(children[children.length - 2].detail).toBe('3s');

      expect(timelineGantt(program)[0].marks.map(m => [m.name, m.position])).toEqual([
        ['vscode', 3],
        ['finish', 9],
      ]);

      const lenses = await lsp.CodeLensProvider!.provideCodeLens(document, params);
      expect(lenses!.map(l => l.command!.title)).toContain('▶ Preview from 9s');

      const hints = await lsp.InlayHintProvider!.getInlayHints(document, {
        ...params,
        range: { start: { line: 3, character: 0 }, end: { line: 5, character: 0 } },
      });
      // The end of intro (its duration) and the computed mark; `9s` says it itself
      expect(hints!.map(h => h.label)).toEqual(['‹10s›', '‹3s›']);
    });

    test.each([
      ['the declaration', CODE.indexOf('mark vscode') + 7],
      ['the keyword', CODE.indexOf('mark vscode') + 1],
      ['a use', CODE.indexOf('seek vscode') + 7],
    ])('hover on %s shows the time', async (_, offset) => {
      const { document } = await check(CODE);
      const hover = await ctx.services.Eligian.lsp.HoverProvider!.getHoverContent(document, {
        textDocument: { uri: document.uri.toString() },
        position: document.textDocument.positionAt(offset),
      });
      const text = hoverContentsText(hover!.contents);
      expect(text).toContain('Mark vscode');
      expect(text).toContain('3s');
      expect(text).toContain('main');
    });

    test.each([
      ['seek', CODE.replace('seek vscode', 'seek <|>'), ['vscode', 'finish', 'intro']],
      ['an event', CODE.replace('mark finish at 9s', '<|>'), ['mark']],
    ])('completion after %s', async (_, text, expected) => {
      let labels: string[] = [];
      await expectCompletion(ctx.services.Eligian)({
        text,
        index: 0,
        assert: (completions: CompletionList) => {
          labels = completions.items.map(item => item.label);
        },
      });
      expect(labels).toEqual(expect.arrayContaining(expected));
    });

    test('rename changes the mark and its uses', async () => {
      const { document } = await check(CODE);
      const edit = await ctx.services.Eligian.lsp.RenameProvider!.rename(document, {
        textDocument: { uri: document.uri.toString() },
        position: document.textDocument.positionAt(CODE.indexOf('mark vscode') + 7),
        newName: 'editor',
      });
      const edits = Object.values(edit!.changes!).reduce((all, e) => [...all, ...e], []);
      expect(edits.map(e => `${e.range.start.line} ${e.newText}`).sort()).toEqual([
        '1 editor',
        '3 editor',
      ]);
    });
  });
});
