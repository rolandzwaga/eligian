/**
 * `canvas-controller-in-timeline` (spec 060 phase 2, FR-024, SC-024).
 *
 * `addController("CanvasController", …)` in an operation list of a timeline
 * event (an `at` event, a sequence block or item, a stagger block; looking
 * through for / if / with) is a warning at its first argument. `init`, action
 * bodies, event actions and `on enter` / `on leave` are not warned.
 */

import { type AstNode, AstUtils, type LangiumDocument, TextDocument } from 'langium';
import { beforeAll, describe, expect, it } from 'vitest';
import type { Diagnostic } from 'vscode-languageserver';
import { resolveTimelineTimes } from '../compiler/transformers/time-resolver.js';
import {
  isInitBlock,
  isSequenceBlock,
  isSequenceItem,
  isStaggerBlock,
  isStringLiteral,
  isTimedEvent,
  isTimeline,
  type OperationStatement,
} from '../generated/ast.js';
import { formatSource } from '../lsp/format-source.js';
import { moveToInitCodeActions } from '../lsp/move-to-init-fix.js';
import {
  createTestContext,
  getErrors,
  getWarnings,
  setupCSSRegistry,
  type TestContext,
} from './test-helpers.js';

const CODE = 'canvas-controller-in-timeline';

/** The diagnostic's code, wherever the validator put it. */
const codeOf = (d: Diagnostic): unknown =>
  d.code ?? (d.data as { code?: string } | undefined)?.code;

const canvasWarnings = (document: LangiumDocument): Diagnostic[] =>
  getWarnings(document).filter(d => codeOf(d) === CODE);

const CANVAS = 'selectElement("#s") addController("CanvasController", "R")';

/** The declaration of the renderer `R` the programs attach (spec 060 phase 3, FR-026). */
const EXTENSIONS = 'extensions "./h.ts" {\n  renderer R\n}';

/** A program with one timeline whose body is `body`, plus program-level `before`. */
const program = (body: string, before = ''): string =>
  `${EXTENSIONS}\n${before}\ntimeline "t" in "#s" using raf {\n  ${body}\n}\n`;

describe('canvas-controller-in-timeline', () => {
  let ctx: TestContext;

  beforeAll(() => {
    ctx = createTestContext();
  });

  const validate = async (source: string) => {
    const { document } = await ctx.parseAndValidate(source);
    expect(document.parseResult.lexerErrors).toHaveLength(0);
    expect(document.parseResult.parserErrors).toHaveLength(0);
    return document;
  };

  it.each([
    ['an at start list', program(`at 0s..5s [ ${CANVAS} ] []`)],
    ['an at end list', program(`at 0s..5s [ selectElement("#s") ] [ ${CANVAS} ]`)],
    ['a sequence item block', program(`sequence { for 5s [ ${CANVAS} ] }`)],
    [
      'a sequence each clause',
      program(`sequence each [ ${CANVAS} ] { for 5s [ selectElement("#s") ] }`),
    ],
    [
      'a sequence then clause',
      program(
        `sequence each [ selectElement("#s") ] then [ ${CANVAS} ] { for 5s [ selectElement("#s") ] }`
      ),
    ],
    ['a stagger block', program(`stagger 200ms ["#a", "#b"] for 1s [ ${CANVAS} ]`)],
    ['a for inside an at block', program(`at 0s..5s [ for (i in [1]) { ${CANVAS} } ]`)],
  ])('warned in %s', async (_place, source) => {
    const document = await validate(source);

    const warnings = canvasWarnings(document);

    expect(warnings).toHaveLength(1);
    const literal = AstUtils.streamAst(document.parseResult.value)
      .filter(isStringLiteral)
      .find(node => node.value === 'CanvasController');
    expect(literal?.$cstNode).toBeDefined();
    expect(warnings[0].range).toEqual(literal!.$cstNode!.range);
    expect(warnings[0].message).toContain('init');
    expect(warnings[0].message).toMatch(/loop/);
  });

  it.each([
    ['init', program('at 0s..5s [ selectElement("#s") ]', `init [ ${CANVAS} ]`)],
    ['an action body', program('at 0s..5s [ selectElement("#s") ]', `action f [ ${CANVAS} ]`)],
    [
      'an event action',
      program('at 0s..5s [ selectElement("#s") ]', `on event "e" action handler [ ${CANVAS} ]`),
    ],
    ['on enter', program(`on enter [ ${CANVAS} ]\n  at 0s..5s [ selectElement("#s") ]`)],
    ['on leave', program(`on leave [ ${CANVAS} ]\n  at 0s..5s [ selectElement("#s") ]`)],
  ])('not warned in %s', async (_place, source) => {
    const document = await validate(source);

    expect(canvasWarnings(document)).toHaveLength(0);
  });

  it('LottieController never', async () => {
    const document = await validate(
      program('at 0s..5s [ selectElement("#s") addController("LottieController", "./a.json") ]')
    );

    expect(canvasWarnings(document)).toHaveLength(0);
  });

  it('bare call: also operation-in-timeline-event (C-5)', async () => {
    const document = await validate(
      program('at 0s..5s target "#s" addController("CanvasController", "R")')
    );

    expect(canvasWarnings(document)).toHaveLength(1);
    expect(
      getErrors(document).filter(d => codeOf(d) === 'operation-in-timeline-event')
    ).toHaveLength(1);
  });
});

/**
 * Quick fix *Move to init* (spec 060 phase 2, FR-025 as amended by A-1, SC-025).
 */
describe('Move to init', () => {
  let ctx: TestContext;

  beforeAll(() => {
    ctx = createTestContext();
    // The selectors of these programs, so a fixed program has no error at all
    setupCSSRegistry(ctx, 'file:///styles.css', {
      classes: ['x', 'y'],
      ids: ['s', 'a', 'stage', 'w', 't', 'x', 'other'],
    });
  });

  const SECOND = 'at 5s..6s [ selectElement("#a") addClass("x") ]';

  /** A timeline with `event` and a second event after it, plus program-level `before`. */
  const source = (event: string, before = ''): string =>
    `styles "./styles.css"\n${EXTENSIONS}\n\n${before ? `${before}\n\n` : ''}timeline "t" in "#s" using raf {\n  ${event}\n  ${SECOND}\n}\n`;

  const textOf = (node: AstNode | undefined): string | undefined => node?.$cstNode?.text;
  const textsOf = (statements: readonly OperationStatement[]): (string | undefined)[] =>
    statements.map(textOf);

  const nodes = <T extends AstNode>(document: LangiumDocument, guard: (n: unknown) => n is T) =>
    AstUtils.streamAst(document.parseResult.value).filter(guard).toArray();

  const validate = async (text: string) => {
    const { document } = await ctx.parseAndValidate(text);
    expect(document.parseResult.lexerErrors).toHaveLength(0);
    expect(document.parseResult.parserErrors).toHaveLength(0);
    return document;
  };

  /** Applies the one *Move to init* action and re-parses the result. */
  const fix = async (text: string) => {
    const document = await validate(text);
    const warnings = canvasWarnings(document);
    expect(warnings).toHaveLength(1);
    const actions = moveToInitCodeActions(document, warnings);
    expect(actions).toHaveLength(1);
    expect(actions[0].title).toBe('Move to init');
    const edits = actions[0].edit?.changes?.[document.uri.toString()] ?? [];
    const result = TextDocument.applyEdits(document.textDocument, edits);
    const fixed = await validate(result);
    return { text: result, document: fixed };
  };

  const initStart = (document: LangiumDocument) => {
    const blocks = nodes(document, isInitBlock);
    expect(blocks).toHaveLength(1);
    return textsOf(blocks[0].startOperations);
  };

  const eventAt = (document: LangiumDocument, range: string) =>
    nodes(document, isTimedEvent).find(event => textOf(event.timeRange) === range);

  it('creates the init block and deletes the emptied event', async () => {
    const { text, document } = await fix(
      source(
        'at 0s..5s [ selectElement("#stage") addController("CanvasController", "R", "t") ] [ removeControllerFromElement("CanvasController") ]'
      )
    );

    expect(canvasWarnings(document)).toHaveLength(0);
    expect(getErrors(document)).toHaveLength(0);
    expect(initStart(document)).toEqual([
      'selectElement("#stage")',
      'addController("CanvasController", "R", "t")',
    ]);
    expect(text).not.toContain('removeControllerFromElement');
    expect(eventAt(document, '0s..5s')).toBeUndefined();
    expect((await formatSource(text)).changed).toBe(false);
    expect(text.indexOf('init [')).toBeLessThan(text.indexOf('timeline "t"'));
  });

  it.each([
    [
      'before the one of the end block',
      'at 0s..5s [ selectElement(@stage) addController("CanvasController", "R") ] [ selectElement("#other") removeClass("x") ]',
    ],
    [
      'before an older literal',
      'at 0s..5s [ selectElement("#a") addClass("x") selectElement(@stage) addController("CanvasController", "R") ]',
    ],
  ])('takes a selection with a constant %s', async (_case, event) => {
    const { document } = await fix(source(event, 'const stage = "#stage"'));
    expect(initStart(document)).toEqual([
      'selectElement(@stage)',
      'addController("CanvasController", "R")',
    ]);
  });

  it('appends to an existing init block', async () => {
    const { document } = await fix(
      source(
        'at 0s..5s [ selectElement("#stage") addController("CanvasController", "R") ]',
        'init [ selectElement("#x") addClass("y") ]'
      )
    );

    expect(initStart(document)).toEqual([
      'selectElement("#x")',
      'addClass("y")',
      'selectElement("#stage")',
      'addController("CanvasController", "R")',
    ]);
  });

  it.each([
    [
      'with',
      'at 0s..5s [ with "#w" { addController("CanvasController", "R") } ]',
      'selectElement("#w")',
    ],
    [
      'target',
      'at 0s..5s target "#t" [ addController("CanvasController", "R") ]',
      'selectElement("#t")',
    ],
    ['no selection', 'at 0s..5s [ addController("CanvasController", "R") ]', 'selectElement("")'],
  ])('selector from %s', async (_source, event, selection) => {
    const { document } = await fix(source(event));

    expect(initStart(document)).toEqual([selection, 'addController("CanvasController", "R")']);
  });

  it('own list before sibling list', async () => {
    const { text, document } = await fix(
      source(
        'at 0s..5s [ selectElement("#stage") addController("CanvasController", "R") ] [ selectElement("#other") removeControllerFromElement("CanvasController") ]'
      )
    );

    expect(initStart(document)).toEqual([
      'selectElement("#stage")',
      'addController("CanvasController", "R")',
    ]);
    expect(text).not.toContain('#other');
    expect(eventAt(document, '0s..5s')).toBeUndefined();
  });

  it('bare call', async () => {
    const { text, document } = await fix(
      source('at 0s..5s target "#stage" addController("CanvasController", "R")')
    );

    expect(eventAt(document, '0s..5s')).toBeUndefined();
    expect(initStart(document)).toEqual([
      'selectElement("#stage")',
      'addController("CanvasController", "R")',
    ]);
    expect(getErrors(document)).toHaveLength(0);
    expect(textOf(eventAt(document, '5s..6s'))).toBe(SECOND);
    expect(text).toContain(SECOND);
  });

  it('event keeps a statement', async () => {
    const { document } = await fix(
      source(
        'at 0s..5s [ selectElement("#a") addClass("x") addController("CanvasController", "R") ]'
      )
    );

    const event = eventAt(document, '0s..5s');
    expect(event).toBeDefined();
    const action = event!.action;
    expect('startOperations' in action && textsOf(action.startOperations)).toEqual([
      'selectElement("#a")',
      'addClass("x")',
    ]);
    expect(initStart(document)).toEqual([
      'selectElement("#a")',
      'addController("CanvasController", "R")',
    ]);
  });

  it.each([
    [
      'const r',
      'const r = "R"',
      'at 0s..5s [ selectElement("#stage") addController("CanvasController", @r) ]',
      'selectElement("#stage")',
    ],
    [
      'const w',
      'const w = "#w"',
      'at 0s..5s [ with @w { addController("CanvasController", "R") } ]',
      'selectElement(@w)',
    ],
  ])('program-level constant (%s)', async (name, before, event, selection) => {
    const { document } = await fix(source(event, before));

    const moved =
      name === 'const r'
        ? 'addController("CanvasController", @r)'
        : 'addController("CanvasController", "R")';
    expect(canvasWarnings(document)).toHaveLength(0);
    expect(initStart(document)).toEqual([selection, moved]);
  });

  it.each([
    [
      'for',
      'at 0s..5s [ for (i in [1]) { selectElement("#s") addController("CanvasController", "R") } ]',
    ],
    [
      'if',
      'at 0s..5s [ if (true) { selectElement("#s") addController("CanvasController", "R") } ]',
    ],
    [
      'for item',
      'at 0s..5s [ for (i in ["R"]) { selectElement("#s") addController("CanvasController", @@i) } ]',
    ],
    [
      'local const',
      'at 0s..5s [ const k = "R" selectElement("#s") addController("CanvasController", @k) ]',
    ],
    [
      'stagger item',
      'stagger 200ms ["#a", "#b"] for 1s [ selectElement("#s") addController("CanvasController", @@currentItem) ]',
    ],
    [
      'selectElement(<local>) after an older literal',
      'at 0s..5s [ const own = "#stage" selectElement("#a") addClass("x") selectElement(@own) addController("CanvasController", "R") ]',
    ],
    [
      'with <local>',
      'at 0s..5s [ const k = "#w" with @k { addController("CanvasController", "R") } ]',
    ],
  ])('not movable: %s', async (_case, event) => {
    const document = await validate(source(event));

    const warnings = canvasWarnings(document);
    expect(warnings).toHaveLength(1);
    expect(moveToInitCodeActions(document, warnings)).toEqual([]);
  });

  const CANVAS = '[ selectElement("#stage") addController("CanvasController", "R") ]';

  it.each([
    ['a later relative time', `at 0s..1s ${CANVAS} at +0s..+2s [ log("x") ]`],
    ['a later sequence', `at 0s..1s ${CANVAS} sequence { for 1s [ log("x") ] }`],
    ['a label', `at 0s..1s as intro ${CANVAS} at intro.end..3s [ log("x") ]`],
    ['a later mark', `at 0s..1s ${CANVAS} mark m at +1s`],
    ['the duration', `at 0s..20s ${CANVAS}`],
    ['an item of a sequence', `sequence { for 5s ${CANVAS} for 3s [ log("x") ] }`],
  ])('keeps an emptied event for %s (F009)', async (_what, event) => {
    const text = source(event);
    const times = (document: LangiumDocument) =>
      nodes(document, isTimeline).map(timeline => {
        const { events, marks, duration } = resolveTimelineTimes(timeline);
        return { spans: [...events.values()], marks: [...marks.values()], duration };
      });
    const before = times(await validate(text));
    const { document } = await fix(text);
    expect(getErrors(document)).toHaveLength(0);
    expect(times(document)).toEqual(before);
  });

  it('keeps the comments of an existing init block (F010)', async () => {
    const event = `at 0s..5s ${CANVAS}`;
    for (const init of [
      'init [ /* stage */ selectElement("#x") addClass("y") ]',
      'init [\n  // stage\n  selectElement("#x")\n  addClass("y") ]',
      'init [ ]',
    ]) {
      const { text, document } = await fix(source(event, init));
      expect(getErrors(document)).toHaveLength(0);
      expect(text).toContain(init.slice(0, -1).trimEnd());
      expect(initStart(document).slice(-2)).toEqual([
        'selectElement("#stage")',
        'addController("CanvasController", "R")',
      ]);
    }
  });

  it('a sequence item is emptied, the other items stay', async () => {
    const { document } = await fix(
      source(
        'sequence { for 5s [ selectElement("#s") addController("CanvasController", "R") ] for 3s [ selectElement("#a") addClass("x") ] }'
      )
    );

    const items = nodes(document, isSequenceItem);
    expect(items).toHaveLength(2);
    expect(textOf(items[0])).toBe('for 5s [ ]');
    expect(textOf(items[1])).toBe('for 3s [ selectElement("#a") addClass("x") ]');
  });

  it('an emptied each clause goes, the sequence block and its items stay', async () => {
    const { document } = await fix(
      source(
        'sequence each [ selectElement("#s") addController("CanvasController", "R") ] { for 5s [ selectElement("#a") addClass("x") ] }'
      )
    );

    const blocks = nodes(document, isSequenceBlock);
    expect(blocks).toHaveLength(1);
    expect(blocks[0].prelude).toHaveLength(0);
    expect(textOf(blocks[0])).not.toContain('each');
    expect(blocks[0].items).toHaveLength(1);
  });

  it('an emptied stagger block with literal arguments is deleted', async () => {
    const { document } = await fix(
      source(
        'stagger 200ms ["#a", "#b"] for 1s [ selectElement("#s") addController("CanvasController", "R") ]'
      )
    );

    expect(nodes(document, isStaggerBlock)).toHaveLength(0);
    expect(initStart(document)).toEqual([
      'selectElement("#s")',
      'addController("CanvasController", "R")',
    ]);
  });
});
