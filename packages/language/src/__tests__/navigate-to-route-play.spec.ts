/**
 * Spec 061 phase 4 (FR-040, FR-045; SC-013, SC-025): `navigate to route "<name>"`
 * with and without the suffix `play`, and the warning on a verb or a route menu
 * that leaves the chapter stopped.
 */
import { mkdtempSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import * as path from 'node:path';
import { Effect } from 'effect';
import type { IEngineConfiguration } from 'eligius';
import { AstUtils } from 'langium';
import { beforeAll, describe, expect, it } from 'vitest';
import type { Diagnostic } from 'vscode-languageserver';
import { normaliseIds } from '../compiler/__tests__/config-baseline.js';
import { ROUTE_ACTION_PREFIX } from '../compiler/constants.js';
import { compile } from '../compiler/pipeline.js';
import {
  type InteractionStatement,
  isInteractionStatement,
  isOperationCall,
  type OperationStatement,
  type Program,
} from '../generated/ast.js';
import { formatSource } from '../lsp/format-source.js';
import { getOperationCallName } from '../utils/operation-call-utils.js';
import {
  createTestContext,
  createTestContextWithMockFS,
  DiagnosticSeverity,
  hoverContentsText,
  setupDocuments,
  type TestContext,
} from './test-helpers.js';

// Compiling with a source path loads the stylesheet; slow under the full suite's load
const COMPILE_TIMEOUT = 30_000;

/** A hub without timed events and a chapter; every `navigate to route` is without `play`. */
const ROUTED_PROGRAM = `styles "./routes.css"

timeline "Hub" in "#stage" using raf {
  route "hub" at 0s unlisted
  on enter [
    on click "#go" navigate to route "one"
    on key "1" navigate to route "one"
  ]
}

timeline "One" in "#stage" using raf {
  route "one" at 0s
  route "two" at 2s
  on enter [
    on key "Escape" navigate to route "hub"
  ]
  at 0s..4s [ selectElement("#stage") ] []
}
`;

/** Compiles `source` with a `routes.css` next to it: a selector must name an id of the CSS. */
async function compileRouted(source: string): Promise<IEngineConfiguration> {
  const dir = mkdtempSync(path.join(tmpdir(), 'eligian-route-play-'));
  try {
    writeFileSync(path.join(dir, 'routes.css'), '#stage {} #go {}');
    return await Effect.runPromise(compile(source, { sourceUri: path.join(dir, 'main.eligian') }));
  } finally {
    rmSync(dir, { recursive: true, force: true });
  }
}

describe('navigate to route … play (spec 061 phase 4)', () => {
  // Recorded at 095e9d5, before the verb knew `play`; not updated in spec 061 phase 4.
  it(
    'without play the compiled config equals the baseline',
    async () => {
      expect(normaliseIds(await compileRouted(ROUTED_PROGRAM))).toMatchSnapshot();
    },
    COMPILE_TIMEOUT
  );
});

describe('compiler', () => {
  /** A hub whose `on enter` holds `body`, and a chapter with the routes of `names`. */
  const routed = (names: string[], body: string): string => `styles "./routes.css"

timeline "Hub" in "#stage" using raf {
  route "hub" at 0s unlisted
  on enter [
    ${body}
  ]
}

timeline "One" in "#stage" using raf {
  ${names.map((name, index) => `route "${name}" at ${index}s`).join('\n  ')}
  at 0s..4s [ selectElement("#stage") ] []
}
`;

  const routeActions = (config: IEngineConfiguration) =>
    (config.actions ?? []).filter(action => action.name.startsWith(ROUTE_ACTION_PREFIX));

  /** The action names of every listener of the hub's `on enter`. */
  const listenedActions = (config: IEngineConfiguration): unknown[] =>
    config.timelines
      .flatMap(timeline => timeline.timelineActions)
      .flatMap(action => action.startOperations)
      .filter(operation => operation.systemName === 'addControllerToElement')
      .flatMap(operation => (operation.operationData as { actions: string[] }).actions);

  it.each([
    { form: 'with the suffix', suffix: ' play', data: { routeName: 'one', play: true } },
    { form: 'without the suffix', suffix: '', data: { routeName: 'one' } },
  ])(
    'play compiles to play: true ($form)',
    async ({ suffix, data }) => {
      const config = await compileRouted(
        routed(['one'], `on click "#go" navigate to route "one"${suffix}`)
      );

      const names = listenedActions(config);
      expect(names).toHaveLength(1);
      const listened = routeActions(config).filter(action => action.name === names[0]);
      expect(listened).toHaveLength(1);
      expect(
        listened[0].startOperations.map(({ systemName, operationData }) => ({
          systemName,
          operationData,
        }))
      ).toEqual([{ systemName: 'navigateToRoute', operationData: data }]);
    },
    COMPILE_TIMEOUT
  );

  it(
    'each route and form has an action of its own',
    async () => {
      const forms = ['"a"', '"a" play', '"a-play"', '"a-play" play'];
      const config = await compileRouted(
        routed(
          ['a', 'a-play'],
          [...forms, ...forms]
            .map((form, index) => `on key "${index + 1}" navigate to route ${form}`)
            .join('\n    ')
        )
      );

      const actions = routeActions(config);
      const names = actions.map(action => action.name);
      expect(names).toHaveLength(4);
      expect(new Set(names).size).toBe(4);
      const listened = listenedActions(config);
      expect(listened).toHaveLength(8);
      expect([...new Set(listened)].sort()).toEqual([...names].sort());

      // No route can be declared with the name that the suffix form's action carries
      const playing = actions.filter(
        action => (action.startOperations[0].operationData as { play?: boolean }).play === true
      );
      expect(playing).toHaveLength(2);
      for (const { name } of playing) {
        expect(name.slice(ROUTE_ACTION_PREFIX.length)).not.toMatch(/^[A-Za-z0-9][A-Za-z0-9._~-]*$/);
      }
    },
    COMPILE_TIMEOUT
  );
});

describe('parser', () => {
  let ctx: TestContext;

  beforeAll(() => {
    ctx = createTestContext();
  });

  /** Parses `source`, which must have no lexer and no parser errors. */
  async function parseClean(source: string): Promise<Program> {
    const { parseResult } = await ctx.parse(source);
    expect(parseResult.lexerErrors).toEqual([]);
    expect(parseResult.parserErrors).toEqual([]);
    return parseResult.value;
  }

  /** The first interaction of `program` and the statement after it in the same block. */
  function interactionAndNext(program: Program): {
    interaction: InteractionStatement;
    next: OperationStatement | undefined;
  } {
    const interaction = AstUtils.streamAllContents(program).find(isInteractionStatement);
    if (!interaction) {
      throw new Error('No InteractionStatement');
    }
    const siblings = AstUtils.streamContents(
      interaction.$container
    ).toArray() as OperationStatement[];
    return { interaction, next: siblings[siblings.indexOf(interaction) + 1] };
  }

  const onEnter = (body: string): string => `timeline "Main" in "#stage" using raf {
  on enter [
    ${body}
  ]
  at 0s..2s [ selectElement("#stage") ] []
}`;

  const PLACES = [
    { place: "a timeline's on enter", wrap: onEnter },
    { place: 'an action body', wrap: (body: string) => `action wire() [\n  ${body}\n]` },
    { place: 'an if block', wrap: (body: string) => onEnter(`if (true) {\n${body}\n}`) },
  ];

  it('reads the suffix', async () => {
    const withPlay = await parseClean(onEnter('on click "#a" navigate to route "a" play'));
    const { interaction } = interactionAndNext(withPlay);
    expect(interaction.verb).toBe('navigate');
    expect(interaction.routeName).toBe('a');
    expect(interaction.play).toBe(true);

    const withoutPlay = await parseClean(onEnter('on click "#a" navigate to route "a"'));
    expect(interactionAndNext(withoutPlay).interaction.routeName).toBe('a');
    expect(interactionAndNext(withoutPlay).interaction.play).toBe(false);
  });

  const CALLS = [
    { call: 'play()', args: 0 },
    { call: 'play("b", 3)', args: 2 },
    { call: 'play /* c */ ()', args: 0 },
    { call: 'play // c\n()', args: 0 },
  ];

  it.each(
    PLACES.flatMap(({ place, wrap }) =>
      CALLS.flatMap(({ call, args }) =>
        [false, true].map(suffix => ({ place, wrap, call, args, suffix }))
      )
    )
  )('play() stays a call: $call in $place (suffix: $suffix)', async testCase => {
    const { wrap, call, args, suffix } = testCase;
    const program = await parseClean(
      wrap(`on click "#a" navigate to route "a"${suffix ? ' play' : ''}\n${call}`)
    );

    const { interaction, next } = interactionAndNext(program);
    expect(interaction.play).toBe(suffix);
    if (!isOperationCall(next)) {
      throw new Error(`Not an operation call: ${next?.$type}`);
    }
    expect(getOperationCallName(next)).toBe('play');
    expect(next.args).toHaveLength(args);
  });

  it.each([
    { name: 'the verb', source: onEnter('on click "#a" play') },
    { name: 'the DOM event', source: onEnter('on play "#v" play') },
    { name: 'a run call', source: onEnter('on click "#a" run play()') },
    { name: 'the start of a longer name', source: onEnter('playful()') },
    { name: 'an action name', source: 'action play() [ selectElement("#a") ]' },
  ])('play in other places: $name', async ({ source }) => {
    await parseClean(source);
  });

  // The lookahead of the token pattern skips comments; a pattern that backtracks
  // exponentially would hang the synchronous lexer here.
  it('a long comment after play does not hang the lexer', async () => {
    const comments = ['/'.repeat(80), Array(50).fill('/* a */ /* b */').join('\n')];
    for (const verb of ['play', 'navigate to route "a" play']) {
      for (const comment of comments) {
        const start = performance.now();
        await parseClean(onEnter(`on click "#a" ${verb}\n${comment}`));
        expect(performance.now() - start).toBeLessThan(1000);
      }
    }
  });
});

describe('editor', () => {
  let ctx: TestContext;

  beforeAll(() => {
    ctx = createTestContext();
  });

  const CURSOR = '<|>';

  /** A timeline with the route `a`, and `interaction` in its `on enter`. */
  const program = (interaction: string): string => `timeline "Main" in "#stage" using raf {
  route "a" at 0s
  on enter [
    ${interaction}
  ]
  at 0s..2s [ selectElement("#stage") ] []
}`;

  /** The document of `interaction` without its `<|>`, and the position of that cursor. */
  async function atCursor(interaction: string) {
    const source = program(interaction);
    const document = await ctx.parse(source.replace(CURSOR, ''));
    expect(document.parseResult.parserErrors).toEqual([]);
    return {
      document,
      params: {
        textDocument: { uri: document.uri.toString() },
        position: document.textDocument.positionAt(source.indexOf(CURSOR)),
      },
    };
  }

  async function hoverAt(interaction: string): Promise<string | undefined> {
    const { document, params } = await atCursor(interaction);
    const hover = await ctx.services.Eligian.lsp.HoverProvider?.getHoverContent(document, params);
    return hover ? hoverContentsText(hover.contents) : undefined;
  }

  async function labelsAt(interaction: string): Promise<string[]> {
    const { document, params } = await atCursor(interaction);
    const list = await ctx.services.Eligian.lsp.CompletionProvider?.getCompletion(document, params);
    return (list?.items ?? []).map(item => item.label);
  }

  it('hover on the suffix', async () => {
    // The verb `play` has no hover, and the route name keeps the hover of the route
    expect(await hoverAt('on click "#a" pl<|>ay')).toBeUndefined();
    expect(await hoverAt('on click "#a" navigate to route "<|>a" play')).toContain('#/a');

    expect(await hoverAt('on click "#a" navigate to route "a" pl<|>ay')).toContain('play state');
  });

  it('completion after the route name offers play', async () => {
    expect(await labelsAt('on click "#a" navigate to route "a" <|>')).toContain('play');
    expect(await labelsAt('on click "#a" navigate "Main" <|>')).not.toContain('play');
  });

  it('the formatter', async () => {
    const once = await formatSource(program('on click "#a" navigate to route "a"   play'));
    expect(once.errors).toEqual([]);
    const line = once.text.split('\n').find(text => text.includes('navigate'));
    expect(line?.trim()).toBe('on click "#a" navigate to route "a" play');
    expect((await formatSource(once.text)).text).toBe(once.text);
  });
});

const STAYS_STOPPED = 'route-navigation-stays-stopped';

/** The diagnostics with the code of the warning only. */
function staysStopped(diagnostics: readonly Diagnostic[] = []): Diagnostic[] {
  return diagnostics.filter(
    d => (d.code ?? (d.data as { code?: string } | undefined)?.code) === STAYS_STOPPED
  );
}

const TIMED_EVENT = 'at 0s..4s [ selectElement("#stage") ] []';

interface HubProgram {
  /** The `on enter` of the hub. */
  enter?: string;
  /** The `on leave` of the hub. */
  leave?: string;
  /** The hub's provider and header options. */
  header?: string;
  /** Events of the hub. */
  events?: string;
  /** What stands before the timelines. */
  prelude?: string;
  /** The body of the chapter after its route. */
  chapter?: string;
}

/** The hub of P-1, which ends at once, and a chapter with the route `one`. */
const hubProgram = ({
  enter = '',
  leave = '',
  header = 'raf',
  events = '',
  prelude = '',
  chapter = TIMED_EVENT,
}: HubProgram): string => `${prelude}
timeline "Hub" in "#stage" using ${header} {
  route "hub" at 0s unlisted
  on enter [ ${enter} ]
  on leave [ ${leave} ]
  ${events}
}

timeline "One" in "#stage" using raf {
  route "one" at 0s
  ${chapter}
}
`;

describe('route-navigation-stays-stopped: the verb', () => {
  const VERB = 'on click "#go" navigate to route "one"';
  let ctx: TestContext;

  beforeAll(() => {
    ctx = createTestContext();
  });

  async function validate(program: HubProgram) {
    const { document, diagnostics } = await ctx.parseAndValidate(hubProgram(program));
    expect(document.parseResult.parserErrors).toEqual([]);
    return { document, found: staysStopped(diagnostics) };
  }

  it.each([
    { place: 'on enter', enter: VERB },
    { place: 'a with block', enter: `with "#x" { ${VERB} }` },
    { place: 'an if block', enter: `if (true) { ${VERB} }` },
    { place: 'a for block', enter: `for (item in ["a"]) { ${VERB} }` },
  ])('is one warning on the statement in $place', async ({ enter }) => {
    const { document, found } = await validate({ enter });

    expect(found).toHaveLength(1);
    expect(found[0].severity).toBe(DiagnosticSeverity.Warning);
    expect(document.textDocument.getText(found[0].range)).toBe(VERB);
    expect(found[0].message).toContain('navigate to route "one" play');
  });

  it.each<{ name: string; program: HubProgram }>([
    { name: 'the suffix play', program: { enter: `${VERB} play` } },
    { name: 'a timed event in the hub', program: { enter: VERB, events: TIMED_EVENT } },
    { name: 'a duration on the hub', program: { enter: VERB, header: 'raf duration 5s' } },
    { name: 'loop on the hub', program: { enter: VERB, header: 'raf loop' } },
    { name: 'a keyboard hub', program: { enter: VERB, header: 'keyboard' } },
    { name: 'a video hub', program: { enter: VERB, header: 'video from "./a.mp4"' } },
    { name: 'the verb in on leave', program: { leave: VERB } },
    {
      name: 'the way back to the hub',
      program: {
        chapter: `on enter [ on click "#back" navigate to route "hub" ]\n  ${TIMED_EVENT}`,
      },
    },
    {
      name: 'a target timeline without timed events',
      program: { enter: VERB, chapter: '' },
    },
    {
      name: 'an unknown route',
      program: { enter: 'on click "#go" navigate to route "two"' },
    },
    {
      name: 'an action that on enter calls',
      program: { enter: 'wire()', prelude: `action wire() [ ${VERB} ]` },
    },
  ])('is not reported for $name', async ({ program }) => {
    expect((await validate(program)).found).toEqual([]);
  });
});

describe('route-navigation-stays-stopped: the menu', () => {
  /** The call with `play` as its second argument, or without one. */
  const addMenu = (play?: string): string =>
    `addController("NavigationController"${play === undefined ? '' : `, ${play}`})`;
  const inCards = (call: string): string => `with "#cards" { ${call} }`;
  let ctx: TestContext;

  beforeAll(() => {
    ctx = createTestContext();
  });

  async function validate(program: HubProgram) {
    const { document, diagnostics } = await ctx.parseAndValidate(hubProgram(program));
    expect(document.parseResult.parserErrors).toEqual([]);
    return { document, found: staysStopped(diagnostics) };
  }

  it.each([
    { form: 'without play', call: addMenu() },
    { form: 'with false', call: addMenu('false') },
    { form: 'with null', call: addMenu('null') },
  ])('is one warning on the call $form', async ({ call }) => {
    const { document, found } = await validate({ enter: inCards(call) });

    expect(found).toHaveLength(1);
    expect(found[0].severity).toBe(DiagnosticSeverity.Warning);
    expect(document.textDocument.getText(found[0].range)).toBe(call);
    expect(found[0].message).toContain('addController("NavigationController", true)');
  });

  it.each<{ name: string; program: HubProgram }>([
    { name: 'true', program: { enter: inCards(addMenu('true')) } },
    { name: 'a runtime value', program: { enter: inCards(addMenu('$globaldata.x')) } },
    {
      name: 'a constant',
      program: { enter: inCards(addMenu('@flag')), prelude: 'const flag = false' },
    },
    {
      name: 'a timed event in the hub',
      program: { enter: inCards(addMenu()), events: TIMED_EVENT },
    },
    { name: 'loop on the hub', program: { enter: inCards(addMenu()), header: 'raf loop' } },
    {
      name: 'a video hub',
      program: { enter: inCards(addMenu()), header: 'video from "./a.mp4"' },
    },
    { name: 'the call in on leave', program: { leave: inCards(addMenu()) } },
    {
      name: 'no route on a timeline with timed events',
      program: { enter: inCards(addMenu()), chapter: '' },
    },
    {
      name: 'an action that on enter calls',
      program: { enter: 'menu()', prelude: `action menu() [ ${inCards(addMenu())} ]` },
    },
  ])('is not reported for $name', async ({ program }) => {
    expect((await validate(program)).found).toEqual([]);
  });

  it('is not reported for a library action that on enter calls', async () => {
    const documents = await setupDocuments(createTestContextWithMockFS(), [
      {
        uri: 'file:///stays-stopped/lib.eligian',
        content: `library lib
action menu() [ ${inCards(addMenu())} ]`,
      },
      {
        uri: 'file:///stays-stopped/main.eligian',
        content: hubProgram({ enter: 'menu()', prelude: 'import { menu } from "./lib.eligian"' }),
      },
    ]);

    for (const document of documents.values()) {
      expect(document.parseResult.parserErrors).toEqual([]);
      expect(document.diagnostics).toBeDefined();
      expect(staysStopped(document.diagnostics)).toEqual([]);
    }
  });
});
