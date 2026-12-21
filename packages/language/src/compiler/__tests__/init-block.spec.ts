/**
 * Spec 060 phase 2 (FR-003, FR-007, FR-008, FR-010, FR-012; SC-003, SC-007, SC-008): the
 * program's `init [ start ] [ end ]` block compiles to one init action named `init`, after
 * `init-globaldata`; its lists follow the rules of an action body.
 *
 * Transform shape through parseHelper + transformAST; diagnostics through the full validation
 * (createTestContext).
 */
import { Effect } from 'effect';
import { EmptyFileSystem } from 'langium';
import { parseHelper } from 'langium/test';
import { beforeAll, describe, expect, it } from 'vitest';
import {
  createTestContext,
  getErrors,
  setupCSSRegistry,
  type TestContext,
} from '../../__tests__/test-helpers.js';
import { createEligianServices } from '../../eligian-module.js';
import type { Program } from '../../generated/ast.js';
import { DUPLICATE_INIT_BLOCK_MESSAGE } from '../../utils/program-helpers.js';
import { transformAST } from '../ast-transformer.js';

const TIMELINE = 'timeline "t" in "#stage" using raf { at 0s..1s [ selectElement("#stage") ] }';

let parse: ReturnType<typeof parseHelper<Program>>;
let ctx: TestContext;

beforeAll(() => {
  parse = parseHelper<Program>(createEligianServices(EmptyFileSystem).Eligian);
  ctx = createTestContext();
  // The validated program's class and id, so CSS validation passes
  setupCSSRegistry(ctx, 'file:///styles.css', { classes: ['ready'], ids: ['stage'] });
});

async function parseProgram(source: string): Promise<Program> {
  const document = await parse(source);
  expect(document.parseResult.parserErrors).toEqual([]);
  return document.parseResult.value;
}

async function transform(source: string) {
  return Effect.runPromise(transformAST(await parseProgram(source)));
}

type Config = Awaited<ReturnType<typeof transform>>['config'];

function initAction(config: Config) {
  const init = (config.initActions ?? []).filter(action => action.name === 'init');
  expect(init).toHaveLength(1);
  return init[0];
}

function lifecycleAction(config: Config) {
  const lifecycle = config.timelines[0].timelineActions.filter(
    action => action.name === 'timeline-lifecycle'
  );
  expect(lifecycle).toHaveLength(1);
  return lifecycle[0];
}

const names = (ops: readonly { systemName: string }[] | undefined) =>
  (ops ?? []).map(op => op.systemName);

describe('init action', () => {
  it('after init-globaldata', async () => {
    const { config } = await transform(`
      const g = $globaldata.x
      init [ selectElement("#stage") addClass("ready") ]
      ${TIMELINE}
    `);

    expect((config.initActions ?? []).map(action => action.name)).toEqual([
      'init-globaldata',
      'init',
    ]);
  });

  it('alone without runtime globals', async () => {
    const { config } = await transform(`
      init [ selectElement("#stage") addClass("ready") ]
      ${TIMELINE}
    `);

    expect((config.initActions ?? []).map(action => action.name)).toEqual(['init']);
  });

  it('start and end lists', async () => {
    const { config } = await transform(`
      init [ selectElement("#stage") addClass("ready") ] [ selectElement("#stage") removeClass("ready") ]
      ${TIMELINE}
    `);
    const init = initAction(config);

    expect(names(init.startOperations)).toEqual(['selectElement', 'addClass']);
    expect(names(init.endOperations)).toEqual(['selectElement', 'removeClass']);
  });

  it('empty block', async () => {
    const { config } = await transform(`
      init [ ]
      ${TIMELINE}
    `);
    const init = initAction(config);

    expect(init.startOperations).toEqual([]);
    expect(init.endOperations).toEqual([]);
  });

  it('end list sees start-list consts', async () => {
    const source = `
      init [ const c = "#stage" selectElement(@c) ] [ selectElement(@c) removeClass("ready") ]
      ${TIMELINE}
    `;
    const { document } = await ctx.parseAndValidate(`styles "./styles.css"\n${source}`);

    expect(getErrors(document)).toEqual([]);

    const { config } = await transform(source);
    const [first] = initAction(config).endOperations;

    expect(first.systemName).toBe('selectElement');
    expect((first.operationData as { selector?: unknown } | undefined)?.selector).toBe('#stage');
  });

  it('a second block fails the transform', async () => {
    const program = await parseProgram(`init [ ]
init [ ]
init [ ]
${TIMELINE}`);
    const result = await Effect.runPromise(Effect.result(transformAST(program)));

    expect(result._tag).toBe('Failure');
    if (result._tag !== 'Failure') return;
    expect(result.failure._tag).toBe('TransformError');
    expect(result.failure.message).toBe(DUPLICATE_INIT_BLOCK_MESSAGE);
    expect(result.failure.location.line).toBe(2);
  });
});

const ACTIONS = `
action show(sel) [
  selectElement(sel)
  addClass("on")
]
endable action fade(sel) [
  selectElement(sel)
  addClass("on")
] [
  selectElement(sel)
  removeClass("on")
]
`;

/** [case, the list's statements, the list they go in] */
const BODY_CASES: [string, string, 'start' | 'end'][] = [
  ['action call', 'show("#stage")', 'start'],
  ['endable call in the end list', 'fade("#stage")', 'end'],
  ['with', 'with "#stage" { addClass("on") }', 'start'],
  ['for', 'for (item in ["a", "b"]) { selectElement("#stage") addClass("on") }', 'start'],
  [
    'if / else',
    'if ($globaldata.flag) { selectElement("#stage") } else { selectElement("#box") }',
    'start',
  ],
  ['interaction', 'on click "#stage" play', 'start'],
];

describe('action-body rules', () => {
  it.each(BODY_CASES)('%s', async (label, statements, list) => {
    const initSource =
      list === 'start'
        ? `${ACTIONS}\ninit [ ${statements} ]\n${TIMELINE}`
        : `${ACTIONS}\ninit [ ] [ ${statements} ]\n${TIMELINE}`;
    const lifecycleBlock =
      list === 'start' ? `on enter [ ${statements} ]` : `on leave [ ${statements} ]`;
    const referenceSource = `${ACTIONS}
timeline "t" in "#stage" using raf {
  ${lifecycleBlock}
  at 0s..1s [ selectElement("#stage") ]
}`;

    const { config: initConfig } = await transform(initSource);
    const { config: referenceConfig } = await transform(referenceSource);
    const init = initAction(initConfig);
    const reference = lifecycleAction(referenceConfig);
    const initOps = list === 'start' ? init.startOperations : init.endOperations;
    const referenceOps = list === 'start' ? reference.startOperations : reference.endOperations;

    expect(names(initOps).length).toBeGreaterThan(0);
    expect(names(initOps)).toEqual(names(referenceOps));
    if (label === 'endable call in the end list') {
      expect(names(initOps)).toEqual(['requestAction', 'endAction']);
    }
    if (label === 'interaction') {
      expect(initConfig.actions.some(action => action.name.startsWith('__on__'))).toBe(true);
    }
  });
});
