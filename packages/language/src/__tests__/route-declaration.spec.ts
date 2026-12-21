/**
 * Route declarations (spec 061 phase 1): `route "<name>" at <time>` in a
 * timeline body, with at most one menu option (`label "…"`, `label key "…"`,
 * `unlisted`).
 */
import { beforeAll, describe, expect, it } from 'vitest';
import type { Diagnostic } from 'vscode-languageserver';
import {
  programRoutes,
  reportedElsewhere,
  resolveRouteTime,
} from '../compiler/transformers/route-times.js';
import type { Program, RouteDeclaration, Timeline } from '../generated/ast.js';
import { createTestContext, setupCSSRegistry, type TestContext } from './test-helpers.js';

describe('route declarations: parsing', () => {
  let ctx: TestContext;

  beforeAll(() => {
    ctx = createTestContext();
  });

  async function parseTimeline(body: string) {
    const document = await ctx.parse(`timeline "Main" in "#stage" using raf {\n${body}\n}`);
    const program = document.parseResult.value as Program;
    const timeline = program.statements[0] as Timeline;
    return { parseResult: document.parseResult, timeline };
  }

  it('routes interleave with events, a sequence and on enter', async () => {
    const { parseResult, timeline } = await parseTimeline(
      [
        '  on enter [ selectElement("#stage") ]',
        '  route "intro" at 0s',
        '  at 0s for 5s as opening [ selectElement("#stage") ] []',
        '  route "chapter-2" at opening.end label "Chapter 2"',
        '  sequence { selectElement("#stage") for 2s }',
        '  route "chapter-3" at 7s label key "menu.chapter3"',
        '  route "credits" at 9s unlisted',
      ].join('\n')
    );

    expect(parseResult.parserErrors).toEqual([]);
    expect(parseResult.lexerErrors).toEqual([]);
    expect(timeline.routes.length).toBe(4);
    expect(timeline.events.length).toBe(2);
    expect(timeline.lifecycle.length).toBe(1);
    expect(timeline.routes.map(route => route.name)).toEqual([
      'intro',
      'chapter-2',
      'chapter-3',
      'credits',
    ]);
  });

  it.each([
    {
      option: '',
      label: undefined,
      translationKey: undefined,
      unlisted: false,
    },
    {
      option: 'label "Chapter 2"',
      label: 'Chapter 2',
      translationKey: undefined,
      unlisted: false,
    },
    {
      option: 'label key "menu.x"',
      label: undefined,
      translationKey: 'menu.x',
      unlisted: false,
    },
    {
      option: 'unlisted',
      label: undefined,
      translationKey: undefined,
      unlisted: true,
    },
  ])('menu option "$option"', async ({ option, label, translationKey, unlisted }) => {
    const { parseResult, timeline } = await parseTimeline(`  route "x" at 5s ${option}`);

    expect(parseResult.parserErrors).toEqual([]);
    expect(parseResult.lexerErrors).toEqual([]);
    expect(timeline.routes.length).toBe(1);
    const route = timeline.routes[0];
    expect(route.label).toBe(label);
    expect(route.translationKey).toBe(translationKey);
    expect(route.unlisted).toBe(unlisted);
  });

  it('a library rejects a route', async () => {
    const document = await ctx.parse(
      'library l\nroute "x" at 0s\naction a [ selectElement("#a") ]'
    );

    expect(document.parseResult.parserErrors.length).toBeGreaterThanOrEqual(1);
  });

  it.each([
    'label "a" unlisted',
    'unlisted label "a"',
    'label "a" label key "b"',
    'label "a" key "b"',
  ])('two options are a parse error: %s', async options => {
    const { parseResult } = await parseTimeline(`  route "x" at 5s ${options}`);

    expect(parseResult.parserErrors.length).toBeGreaterThanOrEqual(1);
  });
});

describe('route times', () => {
  let ctx: TestContext;

  beforeAll(() => {
    ctx = createTestContext();
  });

  /** Parses and links `source`; the routes of the program in program order. */
  async function routesOf(source: string): Promise<readonly RouteDeclaration[]> {
    const document = await ctx.parse(source);
    await ctx.services.shared.workspace.DocumentBuilder.build([document], { validation: false });
    expect(document.parseResult.parserErrors).toEqual([]);
    const program = document.parseResult.value as Program;
    const timelines = program.statements.filter(
      (statement): statement is Timeline => statement.$type === 'Timeline'
    );
    expect(programRoutes(program)).toEqual(timelines.flatMap(timeline => timeline.routes));
    return programRoutes(program);
  }

  /** The one route `r` of a raf timeline with `body`, after program-level `prelude`. */
  async function routeIn(body: string, prelude = ''): Promise<RouteDeclaration> {
    const routes = await routesOf(
      `${prelude}\ntimeline "Main" in "#stage" using raf {\n${body}\n}`
    );
    const route = routes.find(r => r.name === 'r');
    expect(route).toBeDefined();
    return route!;
  }

  const EVENT = '[ selectElement("#stage") ] []';

  it.each([
    { name: 'a literal', body: 'route "r" at 5s', prelude: '', expected: 5 },
    {
      name: 'a time constant',
      body: 'route "r" at @beat',
      prelude: 'const beat = 7s',
      expected: 7,
    },
    {
      name: 'an earlier label',
      body: `at 0s for 5s as opening ${EVENT}\nroute "r" at opening.end`,
      prelude: '',
      expected: 5,
    },
    {
      name: 'a label declared after the route',
      body: `route "r" at later.start\nat 3s..4s as later ${EVENT}`,
      prelude: '',
      expected: 3,
    },
    {
      name: 'a relative time after an event',
      body: `at 0s..3s ${EVENT}\nroute "r" at +2s`,
      prelude: '',
      expected: 5,
    },
    {
      name: 'a relative time before any event',
      body: `route "r" at +0s\nat 1s..2s ${EVENT}`,
      prelude: '',
      expected: 0,
    },
    { name: 'arithmetic, rounded', body: 'route "r" at 0.1s + 0.2s', prelude: '', expected: 0.3 },
  ])('$name resolves to $expected', async ({ body, prelude, expected }) => {
    const route = await routeIn(body, prelude);

    expect(resolveRouteTime(route)).toBe(expected);
  });

  it.each([
    { name: 'a property chain', body: 'route "r" at $scope.x' },
    { name: 'a property chain in arithmetic', body: 'route "r" at $scope.x + 1s' },
    {
      name: 'a relative time after an unresolved event',
      body: `at $scope.t for 1s ${EVENT}\nroute "r" at +2s`,
    },
    {
      name: 'the end of an unresolved label',
      body: `at $scope.t for 1s as late ${EVENT}\nroute "r" at late.end`,
    },
    { name: 'a division by zero', body: 'route "r" at 5s / 0' },
  ])('$name is not known', async ({ body }) => {
    const route = await routeIn(body);

    expect(resolveRouteTime(route)).toBeUndefined();
  });

  const codeOf = (d: Diagnostic): unknown =>
    d.code ?? (d.data as { code?: string } | undefined)?.code;
  const count = (diagnostics: readonly Diagnostic[], code: string): number =>
    diagnostics.filter(d => codeOf(d) === code).length;

  it.each([
    { name: 'a property chain', body: 'route "r" at $scope.x', chain: 1, unknown: 0 },
    {
      name: 'a property chain in arithmetic',
      body: 'route "r" at $scope.x + 1s',
      chain: 1,
      unknown: 0,
    },
    {
      name: 'a relative time after an unresolved event',
      body: `at $scope.t for 1s ${EVENT}\nroute "r" at +2s`,
      chain: undefined,
      unknown: 1,
    },
    {
      name: 'the end of an unresolved label',
      body: `at $scope.t for 1s as late ${EVENT}\nroute "r" at late.end`,
      chain: undefined,
      unknown: 1,
    },
    { name: 'a division by zero', body: 'route "r" at 5s / 0', chain: 0, unknown: 1 },
  ])('$name: $unknown route-time-unknown (SC-003)', async ({ body, chain, unknown }) => {
    const { diagnostics } = await ctx.parseAndValidate(
      `timeline "Main" in "#stage" using raf {\n${body}\n}`
    );

    if (chain !== undefined) {
      expect(count(diagnostics, 'property_chain_in_time_expression')).toBe(chain);
    }
    expect(count(diagnostics, 'route-time-unknown')).toBe(unknown);
  });

  it('programRoutes is program order', async () => {
    const routes = await routesOf(
      [
        'timeline "A" in "#a" using raf {',
        '  route "a1" at 0s',
        `  at 0s..1s ${EVENT}`,
        '  route "a2" at 1s',
        '}',
        'timeline "B" in "#b" using raf {',
        '  route "b1" at 0s',
        '}',
      ].join('\n')
    );

    expect(routes.map(route => route.name)).toEqual(['a1', 'a2', 'b1']);
  });

  it.each([
    { name: 'a property chain', body: 'route "r" at $scope.x + 1s', prelude: '', expected: true },
    {
      name: 'a constant that is not a time',
      body: 'route "r" at @msg',
      prelude: 'const msg = "hi"',
      expected: true,
    },
    { name: 'an undeclared constant', body: 'route "r" at @nope', prelude: '', expected: true },
    {
      name: 'the end of an open range',
      body: `at 1s.. as keep ${EVENT}\nroute "r" at keep.end`,
      prelude: '',
      expected: true,
    },
    {
      name: 'an edge other than start / end',
      body: `at 0s for 2s as intro ${EVENT}\nroute "r" at intro.middle`,
      prelude: '',
      expected: true,
    },
    { name: 'a literal', body: 'route "r" at 5s', prelude: '', expected: false },
    {
      name: 'a time constant',
      body: 'route "r" at @beat',
      prelude: 'const beat = 7s',
      expected: false,
    },
    {
      name: 'a label end',
      body: `at 0s for 5s as opening ${EVENT}\nroute "r" at opening.end`,
      prelude: '',
      expected: false,
    },
    { name: 'a division by zero', body: 'route "r" at 5s / 0', prelude: '', expected: false },
  ])('reportedElsewhere: $name → $expected', async ({ body, prelude, expected }) => {
    const route = await routeIn(body, prelude);

    expect(reportedElsewhere(route.time)).toBe(expected);
  });
});

describe('route time slot (FR-034)', () => {
  let ctx: TestContext;

  beforeAll(() => {
    ctx = createTestContext();
    setupCSSRegistry(ctx, 'file:///styles.css', { classes: [], ids: ['a'] });
  });

  const codeOf = (d: Diagnostic): unknown =>
    d.code ?? (d.data as { code?: string } | undefined)?.code;

  const TIME_CODES = [
    'time_constant_misuse',
    'invalid_time_constant',
    'property_chain_in_time_expression',
  ];

  /** A raf timeline of 30s with `body`, after program-level `prelude`. */
  const program = (body: string, prelude = ''): string =>
    `styles "./styles.css"\n${prelude}\ntimeline "Main" in "#a" using raf duration 30s {\n${body}\n}\n`;

  it('times, constants and labels (earlier and later) are valid route times', async () => {
    const { diagnostics, errors } = await ctx.parseAndValidate(
      program(
        [
          '  at 0s for 2s as intro [ selectElement("#a") ] []',
          '  route "a" at 5s',
          '  route "b" at @beat',
          '  route "c" at intro.end',
          '  route "d" at outro.start',
          '  at 20s..21s as outro [ selectElement("#a") ] []',
          '  route "e" at +2s',
        ].join('\n'),
        'const beat = 7s'
      )
    );

    expect(diagnostics.filter(d => TIME_CODES.includes(String(codeOf(d))))).toEqual([]);
    expect(errors).toEqual([]);
  });

  it('a constant that is not a time is an invalid time constant', async () => {
    const { diagnostics } = await ctx.parseAndValidate(
      program('  route "r" at @msg', 'const msg = "hi"')
    );

    expect(diagnostics.filter(d => codeOf(d) === 'invalid_time_constant')).toHaveLength(1);
    expect(diagnostics.filter(d => codeOf(d) === 'time_constant_misuse')).toEqual([]);
  });

  it.each(['$scope.x', '$scope.x + 1s'])('a property chain is not a route time: %s', async time => {
    const { diagnostics } = await ctx.parseAndValidate(program(`  route "r" at ${time}`));

    expect(diagnostics.filter(d => codeOf(d) === 'property_chain_in_time_expression')).toHaveLength(
      1
    );
  });
});
