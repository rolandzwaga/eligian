// @vitest-environment jsdom
// jsdom: one test runs the compiled configuration on the real Eligius engine.
/**
 * Audit idea #14: the Eligian map leads from the compiled JSON (and the errors
 * the Eligius engine reports about it) back to the .eligian source.
 */

import { mkdtempSync, readFileSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import * as path from 'node:path';
import { fileURLToPath } from 'node:url';
import { Effect } from 'effect';
import {
  EligiusResourceImporter,
  EngineFactory,
  type IEngineActionError,
  type IEngineConfiguration,
} from 'eligius';
import { EmptyFileSystem } from 'langium';
import { parseHelper } from 'langium/test';
import { describe, expect, test, vi } from 'vitest';
import { createEligianServices } from '../../eligian-module.js';
import type { Program } from '../../generated/ast.js';
import { transformAST } from '../ast-transformer.js';
import {
  activeTimelineActions,
  buildEligianMap,
  type EligianMap,
  locateConfigPath,
  locateEngineError,
  locateInitFailure,
  locateOperationPath,
} from '../eligian-map.js';
import { lintCompiledConfig } from '../eligius-lint.js';
import { compileWithMap, emitJSON, optimize, typeCheck } from '../pipeline.js';

const SOURCE = `endable action inner(sel) [
  selectElement(sel)
  setElementContent("on")
] [
  selectElement(sel)
  setElementContent("")
]
timeline "t" in "#stage" using raf {
  at 0s..2s [ selectElement("#a") inner("#b") ] [ inner("#b") ]
  sequence {
    inner("#c") for 3s
  }
}`;

const parse = parseHelper<Program>(createEligianServices(EmptyFileSystem).Eligian);

/** Config and map through the compiler stages (no CSS validation: no stylesheet here). */
async function compiled(source = SOURCE) {
  const document = await parse(source);
  const ir = await Effect.runPromise(
    transformAST(document.parseResult.value).pipe(
      Effect.flatMap(typeCheck),
      Effect.flatMap(optimize)
    )
  );
  return { config: await Effect.runPromise(emitJSON(ir)), map: buildEligianMap(ir) };
}

const timelineActionId = (config: IEngineConfiguration, index: number) =>
  config.timelines[0].timelineActions[index].id;

describe('Eligian map (audit idea #14)', () => {
  test('maps every action and operation of the compiled config to its source line', async () => {
    const { config, map } = await compiled();
    const event = map.actions[timelineActionId(config, 0)];

    expect(event).toMatchObject({
      kind: 'timeline',
      timelineUri: 't',
      duration: { start: 0, end: 2 },
    });
    expect(event.location?.line).toBe(9);
    expect(event.start.map(o => o.systemName)).toEqual([
      'selectElement',
      'requestAction',
      'startAction',
    ]);
    expect(event.start[1].calls).toBe('inner');
    const inner = Object.values(map.actions).find(a => a.kind === 'action' && a.name === 'inner')!;
    expect(inner.start.map(o => o.location?.line)).toEqual([2, 3]);
    expect(inner.end.map(o => o.location?.line)).toEqual([5, 6]);
  });

  test('locates an error in the timeline action itself, or in an action it calls', async () => {
    const { config, map } = await compiled();
    const actionId = timelineActionId(config, 0);

    // Operation 0 of the start phase is the timeline action's own selectElement,
    // or inner's: Eligius names only the innermost operation, so both match
    const ambiguous = locateEngineError(map, {
      actionId,
      phase: 'start',
      operationSystemName: 'selectElement',
      operationIndex: 0,
    });
    expect(ambiguous?.location?.line).toBe(9);
    expect(ambiguous?.via).toEqual([]);
    expect(ambiguous?.alternatives.map(a => [a.operation.location?.line, a.via])).toEqual([
      [2, ['inner']],
    ]);

    // Operation 1 is not setElementContent in the timeline action: it is inner's start operation 1
    const nested = locateEngineError(map, {
      actionId,
      phase: 'start',
      operationSystemName: 'setElementContent',
      operationIndex: 1,
    });
    expect(nested?.location?.line).toBe(3);
    expect(nested?.via).toEqual(['inner']);
    expect(nested?.alternatives).toEqual([]);

    // In the end phase the called action's end operations apply (endAction)
    expect(
      locateEngineError(map, {
        actionId,
        phase: 'end',
        operationSystemName: 'setElementContent',
        operationIndex: 1,
      })?.location?.line
    ).toBe(6);

    // Without an operation the action's own location is used
    expect(locateEngineError(map, { actionId, phase: 'start' })).toMatchObject({
      location: { line: 9 },
      alternatives: [],
    });
    expect(locateEngineError(map, { actionId: 'nope', phase: 'start' })).toBeUndefined();
  });

  test('locates a JSON path into the config (eligius/lint findings) at its operation or action', async () => {
    const { config, map } = await compiled();
    const innerIndex = config.actions.findIndex(a => a.name === 'inner');
    const line = (jsonPath: string) => locateConfigPath(map, config, jsonPath)?.line;

    // An operation of a timeline action, and a property inside its data
    expect(line('timelines[0].timelineActions[0].startOperations[0]')).toBe(9);
    expect(line(`actions[${innerIndex}].startOperations[1].operationData.text`)).toBe(3);
    // The end phase
    expect(line(`actions[${innerIndex}].endOperations[1]`)).toBe(6);
    // The action itself; a path above every action; a path that leads nowhere
    expect(line(`actions[${innerIndex}].name`)).toBe(1);
    expect(line('timelines[0].uri')).toBeUndefined();
    expect(line('actions[99].startOperations[0]')).toBeUndefined();
    expect(line('')).toBeUndefined();
  });

  test('knows which timeline events run at a position (live playhead)', async () => {
    const { map } = await compiled();
    const lines = (position: number) =>
      activeTimelineActions(map, 't', position).map(a => a.location?.line);

    expect(lines(1)).toEqual([9]);
    expect(lines(3)).toEqual([11]);
    expect(lines(6)).toEqual([]);
  });

  test('compileWithMap returns the config with its map', async () => {
    const dir = mkdtempSync(path.join(tmpdir(), 'eligian-map-'));
    try {
      writeFileSync(path.join(dir, 's.css'), '#stage, #a { color: red; }');
      const sourceUri = path.join(dir, 'p.eligian');
      const source = `styles "./s.css"
timeline "t" in "#stage" using raf { at 0s..1s [ selectElement("#a") ] }`;
      writeFileSync(sourceUri, source);
      const { config, map } = await Effect.runPromise(compileWithMap(source, { sourceUri }));
      expect(map.actions[timelineActionId(config, 0)]?.location?.line).toBe(2);
    } finally {
      rmSync(dir, { recursive: true, force: true });
    }
  });

  test('follows the operation path (Eligius 4.2) to the one failing operation', () => {
    const op = (systemName: string, line: number, calls?: string) => ({
      systemName,
      location: { line, column: 1 },
      ...(calls ? { calls } : {}),
    });
    const map: EligianMap = {
      version: 1,
      actions: {
        t: {
          name: 't',
          kind: 'timeline',
          location: { line: 10, column: 1 },
          start: [op('requestAction', 10, 'mid'), op('startAction', 10)],
          end: [op('requestAction', 11, 'mid'), op('endAction', 11)],
        },
        m: {
          name: 'mid',
          kind: 'action',
          start: [op('selectElement', 2), op('requestAction', 3, 'deep'), op('startAction', 3)],
          end: [op('setElementContent', 4)],
        },
        d: { name: 'deep', kind: 'action', start: [op('selectElement', 7)], end: [] },
      },
    };
    const error = { actionId: 't', operationSystemName: 'selectElement', operationIndex: 0 };

    // Without a path: mid's selectElement and deep's both match name and index
    const searched = locateEngineError(map, { ...error, phase: 'start' });
    expect(searched).toMatchObject({ exact: false, location: { line: 2 }, via: ['mid'] });
    expect(searched?.alternatives.map(a => a.via)).toEqual([['mid', 'deep']]);

    // The path goes through mid into deep: only deep's
    const operationPath = [
      { systemName: 'startAction', index: 1 },
      { systemName: 'startAction', index: 2 },
      { systemName: 'selectElement', index: 0 },
    ];
    expect(locateEngineError(map, { ...error, phase: 'start', operationPath })).toMatchObject({
      exact: true,
      location: { line: 7 },
      via: ['mid', 'deep'],
      alternatives: [],
    });

    // endAction: into the called action's end operations
    expect(
      locateEngineError(map, {
        actionId: 't',
        phase: 'end',
        operationPath: [
          { systemName: 'endAction', index: 1 },
          { systemName: 'setElementContent', index: 0 },
        ],
      })
    ).toMatchObject({ exact: true, location: { line: 4 }, via: ['mid'] });

    // A path that does not fit the map (another program's, a wrong name): the search
    for (const wrong of [
      [
        { systemName: 'startAction', index: 1 },
        { systemName: 'log', index: 0 },
      ],
      [{ systemName: 'startAction', index: 5 }],
      [
        { systemName: 'requestAction', index: 0 },
        { systemName: 'selectElement', index: 0 },
      ],
    ]) {
      expect(
        locateEngineError(map, { ...error, phase: 'start', operationPath: wrong })
      ).toMatchObject({ exact: false, location: { line: 2 } });
    }
  });

  test('an error in a called action at an index the caller shares: the one that failed', async () => {
    document.body.innerHTML = '<div id="app"></div>';
    const { config, map } = await compiled(`action inner() [
  getControllerInstance("NoSuchController")
]
timeline "t" in "#stage" using raf {
  at 0s..5s [
    getControllerInstance("LabelController")
    inner()
  ]
}`);
    const runnable = {
      ...config,
      containerSelector: '#app',
      layoutTemplate: '<div id="stage"></div>',
    } as unknown as IEngineConfiguration;
    const { engine } = new EngineFactory(new EligiusResourceImporter(), window).createEngine(
      runnable
    );
    const errors: IEngineActionError[] = [];
    engine.on('error', error => errors.push(error));
    await engine.init();
    await engine.seek(1);
    await vi.waitFor(() => expect(errors.length).toBeGreaterThan(0));
    await engine.destroy();

    // The engine reports getControllerInstance at index 0: the timeline
    // action's own (line 6) matches as well as inner's (line 2), which failed.
    // The operation path (startAction, then getControllerInstance) settles it.
    const [error] = errors;
    expect([error.operationSystemName, error.operationIndex]).toEqual(['getControllerInstance', 0]);
    expect(error.operationPath?.map(e => e.systemName)).toEqual([
      'startAction',
      'getControllerInstance',
    ]);
    expect(locateEngineError(map as EligianMap, error)).toMatchObject({
      exact: true,
      operation: { location: { line: 2 } },
      via: ['inner'],
      alternatives: [],
    });
    // Without the path (Eligius before 4.2): both places
    const { operationPath: _, ...withoutPath } = error;
    const searched = locateEngineError(map as EligianMap, { ...withoutPath, phase: error.phase });
    expect(
      [searched, ...(searched?.alternatives ?? [])].map(c => c?.operation?.location?.line)
    ).toEqual([6, 2]);
  });

  test("an error the real engine reports maps to the failing operation's source line", async () => {
    document.body.innerHTML = '<div id="app"></div>';
    const { config, map } = await compiled(`timeline "t" in "#stage" using raf {
  at 0s..5s [
    selectElement("#stage")
    log("before")
    getControllerInstance("NoSuchController")
  ]
}`);
    const runnable = {
      ...config,
      containerSelector: '#app',
      layoutTemplate: '<div id="stage"></div>',
    } as unknown as IEngineConfiguration;
    const { engine } = new EngineFactory(new EligiusResourceImporter(), window).createEngine(
      runnable
    );
    const errors: IEngineActionError[] = [];
    engine.on('error', error => errors.push(error));
    await engine.init();
    await engine.seek(1);
    await vi.waitFor(() => expect(errors.length).toBeGreaterThan(0));
    await engine.destroy();

    const [error] = errors;
    const located = locateEngineError(map as EligianMap, error);
    expect(located?.operation?.systemName).toBe(error.operationSystemName);
    expect(located?.location?.line).toBe(5);
  });
});

/** 1-based column of the first `text` on 1-based `line` of `source` */
const columnOf = (source: string, line: number, text: string) =>
  source.split('\n')[line - 1].indexOf(text) + 1;

const INIT_TIMELINE =
  'timeline "t" in "#stage" using raf { at 0s..1s [ selectElement("#stage") ] }';

// Spec 060 phase 2 (FR-010, SC-010): the init block is one `kind: 'init'` action named init.
// The SC-007 program with a selectElement in its end list too: each list starts from empty
// operation data (FR-011), so the transform rejects a bare removeClass there.
describe('init block in the map', () => {
  test('one kind init action named init', async () => {
    const dir = mkdtempSync(path.join(tmpdir(), 'eligian-map-init-'));
    try {
      writeFileSync(path.join(dir, 's.css'), '#stage { color: red; } .ready { color: blue; }');
      const sourceUri = path.join(dir, 'p.eligian');
      const source = `styles "./s.css"
init [ selectElement("#stage") addClass("ready") ] [ selectElement("#stage") removeClass("ready") ]
${INIT_TIMELINE}`;
      writeFileSync(sourceUri, source);
      const { map } = await Effect.runPromise(compileWithMap(source, { sourceUri }));
      const init = Object.values(map.actions).filter(a => a.kind === 'init' && a.name === 'init');

      expect(init).toHaveLength(1);
      expect(init[0].location?.line).toBe(2);
      expect(init[0].start[1].systemName).toBe('addClass');
      expect(init[0].start[1].location).toMatchObject({
        line: 2,
        column: columnOf(source, 2, 'addClass'),
      });
    } finally {
      rmSync(dir, { recursive: true, force: true });
    }
  });
});

// Spec 060 phase 2 (FR-019, SC-018): an init action's failure has no actionId
describe('locateInitFailure', () => {
  test('exact for a start path', async () => {
    const source = `init [ selectElement("#stage") addClass("ready") ] [ selectElement("#stage") removeClass("ready") ]
${INIT_TIMELINE}`;
    const { map } = await compiled(source);

    expect(
      locateInitFailure(map, {
        phase: 'start',
        operationSystemName: 'addClass',
        operationIndex: 1,
        operationPath: [{ systemName: 'addClass', index: 1 }],
      })
    ).toMatchObject({
      action: { kind: 'init', name: 'init' },
      operation: { systemName: 'addClass' },
      exact: true,
      via: [],
      location: { line: 1, column: columnOf(source, 1, 'addClass') },
      alternatives: [],
    });
  });

  test('through a called action', async () => {
    const source = `action show(sel) [
  selectElement(sel)
  addClass("on")
]
init [ show("#stage") ]
${INIT_TIMELINE}`;
    const { map } = await compiled(source);

    expect(
      locateInitFailure(map, {
        phase: 'start',
        operationSystemName: 'addClass',
        operationIndex: 1,
        operationPath: [
          { systemName: 'startAction', index: 1 },
          { systemName: 'addClass', index: 1 },
        ],
      })
    ).toMatchObject({
      action: { name: 'init' },
      operation: { systemName: 'addClass' },
      exact: true,
      via: ['show'],
      location: { line: 3, column: columnOf(source, 3, 'addClass') },
      alternatives: [],
    });
  });

  const SET_DATA = `const g = $globaldata.x
init [ setData({ "$globaldata.y": 1 }) selectElement("#stage") ] [ setData({ "$globaldata.y": 2 }) ]
${INIT_TIMELINE}`;
  const setData0 = [{ systemName: 'setData', index: 0 }];

  test('setData ambiguity: init-globaldata first, one alternative', async () => {
    const { map } = await compiled(SET_DATA);
    const located = locateInitFailure(map, {
      phase: 'start',
      operationSystemName: 'setData',
      operationIndex: 0,
      operationPath: setData0,
    });

    expect(located).toMatchObject({
      action: { kind: 'init', name: 'init-globaldata' },
      exact: false,
      location: { line: 1, column: 1 },
    });
    expect(located?.alternatives).toHaveLength(1);
    expect(located?.alternatives[0].operation.location).toMatchObject({
      line: 2,
      column: columnOf(SET_DATA, 2, 'setData'),
    });
  });

  test('end phase searches end lists only', async () => {
    const { map } = await compiled(SET_DATA);
    const located = locateInitFailure(map, {
      phase: 'end',
      operationSystemName: 'setData',
      operationIndex: 0,
      operationPath: setData0,
    });

    expect(located).toMatchObject({
      action: { name: 'init' },
      exact: true,
      alternatives: [],
      location: { line: 2, column: SET_DATA.split('\n')[1].lastIndexOf('setData') + 1 },
    });
  });

  test('without a path: the name and index as a one-entry path', async () => {
    const { map } = await compiled(SET_DATA);

    expect(
      locateInitFailure(map, { phase: 'end', operationSystemName: 'setData', operationIndex: 0 })
    ).toMatchObject({ action: { name: 'init' }, exact: true });
  });

  test('unknown path: undefined', async () => {
    const { map } = await compiled(SET_DATA);

    expect(
      locateInitFailure(map, {
        phase: 'start',
        operationSystemName: 'log',
        operationIndex: 4,
        operationPath: [{ systemName: 'log', index: 4 }],
      })
    ).toBeUndefined();
    expect(locateInitFailure(map, { phase: 'start' })).toBeUndefined();
  });
});

// Spec 061 phase 3 (FR-013): a failing operation known by its path only, with no action id
describe('locateOperationPath (spec 061 phase 3)', () => {
  const ROUTES = `action go(name) [ navigateToRoute(name) ]
action other(name) [ navigateToRoute(name) ]
endable action both(name) [ navigateToRoute(name) ] [ navigateToRoute(name) ]
action direct() [ navigateToRoute("b") ]
action viaA() [ go("x") ]
action viaB() [ go("x") ]
on event "dom-mutation" action jump(name) [ navigateToRoute(name) ]
timeline "t" in "#stage" using raf {
  route "b" at 0s
  on enter [
    on click "#to-b" navigate to route "b"
  ]
  at 0s..1s [ selectElement("#stage") ]
}`;
  const lines = ROUTES.split('\n');
  const lineOf = (text: string) => lines.findIndex(l => l.includes(text)) + 1;
  /** The (first) navigateToRoute call on the line of `text` */
  const callAt = (text: string) => ({
    line: lineOf(text),
    column: columnOf(ROUTES, lineOf(text), 'navigateToRoute'),
  });
  /** A call that reads a parameter: setOperationData (0), navigateToRoute (1) */
  const parameterCall = [{ systemName: 'navigateToRoute', index: 1 }];
  const literalCall = [{ systemName: 'navigateToRoute', index: 0 }];

  test('by action name', async () => {
    const { map } = await compiled(ROUTES);
    const query = { operationPath: parameterCall, actionKind: 'action', phase: 'start' } as const;

    expect(locateOperationPath(map, { ...query, actionName: 'other' })).toMatchObject({
      action: { kind: 'action', name: 'other' },
      operation: { systemName: 'navigateToRoute' },
      location: callAt('action other'),
      exact: true,
      alternatives: [],
    });
    expect(locateOperationPath(map, { ...query, actionName: 'nope' })).toBeUndefined();
  });

  test('by phase', async () => {
    const { map } = await compiled(ROUTES);
    const query = { operationPath: parameterCall, actionName: 'both' };
    const line = lineOf('action both');
    const endCall = { line, column: lines[line - 1].lastIndexOf('navigateToRoute') + 1 };

    expect(locateOperationPath(map, { ...query, phase: 'end' })).toMatchObject({
      location: endCall,
      exact: true,
      alternatives: [],
    });

    const either = locateOperationPath(map, query);
    expect(either).toMatchObject({ location: callAt('action both'), exact: false });
    expect(either?.alternatives).toHaveLength(1);
    expect(either?.alternatives[0].operation.location).toMatchObject(endCall);
  });

  test('by kind', async () => {
    const { map } = await compiled(ROUTES);

    expect(
      locateOperationPath(map, { operationPath: parameterCall, actionKind: 'event' })
    ).toMatchObject({
      action: { kind: 'event' },
      location: callAt('action jump'),
      exact: true,
      alternatives: [],
    });
  });

  test('without __route__ actions', async () => {
    const { map } = await compiled(ROUTES);

    expect(
      locateOperationPath(map, { operationPath: literalCall, skipRouteActions: true })
    ).toMatchObject({
      action: { name: 'direct' },
      location: callAt('action direct'),
      exact: true,
      alternatives: [],
    });

    const all = locateOperationPath(map, { operationPath: literalCall });
    expect(all?.exact).toBe(false);
    expect(all?.alternatives.map(a => a.operation.location?.line)).toContain(
      lineOf('navigate to route')
    );
  });

  test('the same operation counts once', async () => {
    const { map } = await compiled(ROUTES);

    expect(
      locateOperationPath(map, {
        operationPath: [{ systemName: 'startAction', index: 1 }, ...parameterCall],
      })
    ).toMatchObject({
      via: ['go'],
      location: callAt('action go'),
      exact: true,
      alternatives: [],
    });
  });

  test('the name and index as a one-entry path', async () => {
    const { map } = await compiled(ROUTES);
    const byPath = locateOperationPath(map, { operationPath: parameterCall });

    expect(byPath).toBeDefined();
    expect(
      locateOperationPath(map, { operationSystemName: 'navigateToRoute', operationIndex: 1 })
    ).toEqual(byPath);
    expect(locateOperationPath(map, {})).toBeUndefined();
  });
});

describe('marks in the map', () => {
  test('one entry per mark with its position and line, constants and labels resolved', async () => {
    const { config, map } = await compiled(`const beat = 2s
timeline "t" in "#stage" using raf {
  mark opening at 1s
  at 0s..4s as intro [ selectElement("#a") ] [ ]
  mark cards at intro.end + @beat
}`);

    expect(map.marks).toEqual([
      { name: 'opening', timelineUri: 't', position: 1, location: expect.anything() },
      { name: 'cards', timelineUri: 't', position: 6, location: expect.anything() },
    ]);
    expect(map.marks!.map(mark => mark.location?.line)).toEqual([3, 5]);
    expect(JSON.stringify(config)).not.toContain('opening');
  });

  test('a program without marks has no such entry', async () => {
    expect((await compiled()).map).not.toHaveProperty('marks');
  });
});

describe('routes in the map (spec 061)', () => {
  // A path, not `new URL(…)`: jsdom's URL global is not accepted by fileURLToPath
  const FIXTURE = path.join(
    path.dirname(fileURLToPath(import.meta.url)),
    '__fixtures__/routes/two-timelines.eligian'
  );
  // Compiling with a source path loads the fixture's assets; slow under the full suite's load
  const COMPILE_TIMEOUT = 30_000;
  const source = readFileSync(FIXTURE, 'utf8');
  const lines = source.split(/\r?\n/);
  const routeLine = (name: string) => lines.findIndex(l => l.includes(`route "${name}"`)) + 1;
  const fixture = () => Effect.runPromise(compileWithMap(source, { sourceUri: FIXTURE }));

  test(
    'one entry per route, in config order, at its line',
    async () => {
      const { map } = await fixture();

      expect(map.routes!.map(r => [r.name, r.timelineUri, r.position, r.location?.line])).toEqual([
        ['intro', 'Main', 0, routeLine('intro')],
        ['chapter-2', 'Main', 5, routeLine('chapter-2')],
        ['chapter-3', 'Main', 8, routeLine('chapter-3')],
        ['credits', 'Main', 10, routeLine('credits')],
        ['clip', './media/intro.mp4', 2, routeLine('clip')],
      ]);
    },
    COMPILE_TIMEOUT
  );

  test(
    'locateConfigPath finds routes[i] and routes[i].position',
    async () => {
      const { config, map } = await fixture();
      const line = routeLine('chapter-2');

      expect(locateConfigPath(map, config, 'routes[1]')?.line).toBe(line);
      expect(locateConfigPath(map, config, 'routes[1].position')?.line).toBe(line);
      expect(locateConfigPath(map, config, 'routes[1].name')?.line).toBe(line);
    },
    COMPILE_TIMEOUT
  );

  test(
    'routes and an index without an entry are undefined',
    async () => {
      const { config, map } = await fixture();

      expect(locateConfigPath(map, config, 'routes')).toBeUndefined();
      expect(locateConfigPath(map, config, 'routes[9]')).toBeUndefined();
    },
    COMPILE_TIMEOUT
  );

  test(
    'an action path is located as before',
    async () => {
      const { config, map } = await fixture();
      const firstEvent = lines.findIndex(l => l.trimStart().startsWith('at ')) + 1;

      expect(locateConfigPath(map, config, 'timelines[0].timelineActions[0]')?.line).toBe(
        firstEvent
      );
    },
    COMPILE_TIMEOUT
  );

  test(
    'an E001 on a route lands on its line',
    async () => {
      const { config, map } = await fixture();
      const broken: IEngineConfiguration = {
        ...config,
        // Every route Eligian emits is a position route
        routes: config.routes!.map((r, i) => (i === 0 ? ({ ...r, position: 999 } as typeof r) : r)),
      };

      const findings = lintCompiledConfig(broken, map).filter(f => f.rule.includes('E001'));
      expect(findings).toHaveLength(1);
      expect(findings[0].location?.line).toBe(routeLine('intro'));
    },
    COMPILE_TIMEOUT
  );

  test('a program without routes has no routes in its map', async () => {
    const { map } = await compiled();

    expect('routes' in map).toBe(false);
  });
});
