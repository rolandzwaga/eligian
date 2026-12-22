/**
 * Spec 061 phase 2 (FR-005-FR-009, FR-018; SC-004, SC-010): `navigate to route
 * "<name>"` compiles to one `__route__<name>` action per route name, holding a
 * `navigateToRoute` operation, and to listeners that name that action.
 */
import { mkdtempSync, readFileSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import * as path from 'node:path';
import { fileURLToPath } from 'node:url';
import { Effect } from 'effect';
import type { IEngineConfiguration } from 'eligius';
import { beforeAll, describe, expect, it } from 'vitest';
import type { EligianMap } from '../eligian-map.js';
import { compileWithMap } from '../index.js';

const FIXTURES = fileURLToPath(new URL('./__fixtures__/route-navigation/', import.meta.url));
const MAIN = path.join(FIXTURES, 'main.eligian');
const WITH_LIBRARY = path.join(FIXTURES, 'with-library.eligian');
// Compiling with a source path loads the fixture's assets; slow under the full suite's load
const COMPILE_TIMEOUT = 30_000;

type Compiled = { readonly config: IEngineConfiguration; readonly map: EligianMap };
type Operation = { readonly systemName: string; readonly operationData?: Record<string, unknown> };

const compileFixture = (file: string): Promise<Compiled> =>
  Effect.runPromise(compileWithMap(readFileSync(file, 'utf8'), { sourceUri: file }));

/** Every operation list of a config: init, plain, event and timeline actions, start and end. */
function operationLists(config: IEngineConfiguration): Operation[][] {
  const endable = [
    ...(config.initActions ?? []),
    ...(config.actions ?? []),
    ...(config.timelines ?? []).flatMap(timeline => timeline.timelineActions),
  ];
  return [
    ...endable.flatMap(action => [action.startOperations, action.endOperations]),
    ...(config.eventActions ?? []).map(action => action.startOperations),
  ].map(list => (list ?? []) as Operation[]);
}

/** The data of every `addControllerToElement` directly after a `getControllerInstance` of `controller`. */
function listenerData(config: IEngineConfiguration, controller: string) {
  return operationLists(config).flatMap(list =>
    list
      .filter((op, index) => {
        const previous = list[index - 1];
        return (
          op.systemName === 'addControllerToElement' &&
          previous?.systemName === 'getControllerInstance' &&
          previous.operationData?.systemName === controller
        );
      })
      .map(op => op.operationData)
  );
}

const routeActions = (config: IEngineConfiguration) =>
  (config.actions ?? []).filter(action => action.name.startsWith('__route__'));

const isTimelineSwitch = (op: Operation) =>
  op.systemName === 'broadcastEvent' && op.operationData?.eventName === 'request-timeline-uri';

describe('navigate to route in the compiled configuration', () => {
  let main: Compiled;

  beforeAll(async () => {
    main = await compileFixture(MAIN);
  }, COMPILE_TIMEOUT);

  it('one __route__ action per route name', () => {
    const actions = routeActions(main.config);
    expect(actions.map(action => action.name).sort()).toEqual([
      '__route__appendix',
      '__route__intro',
    ]);
    for (const action of actions) {
      expect(
        action.startOperations.map(({ systemName, operationData }) => ({
          systemName,
          operationData,
        }))
      ).toEqual([
        {
          systemName: 'navigateToRoute',
          operationData: { routeName: action.name.slice('__route__'.length) },
        },
      ]);
      expect(action.endOperations).toEqual([]);
    }
  });

  it('listeners reference it', () => {
    const clicks = listenerData(main.config, 'DOMEventListenerController');
    expect(clicks).toHaveLength(2);
    for (const data of clicks) {
      expect(data).toMatchObject({ eventName: 'click', actions: ['__route__appendix'] });
    }
    const keys = listenerData(main.config, 'KeyboardController');
    expect(keys).toHaveLength(1);
    expect(keys[0]).toMatchObject({ keys: 'Home', actions: ['__route__intro'] });
  });

  it('no request-timeline-uri', () => {
    expect(operationLists(main.config).flat().filter(isTimelineSwitch)).toEqual([]);
  });

  it('the map: origin and first source line', () => {
    const action = Object.values(main.map.actions).find(
      entry => entry.name === '__route__appendix'
    );
    expect(action?.start.map(op => [op.systemName, op.origin])).toEqual([
      ['navigateToRoute', 'interaction'],
    ]);
    const lines = readFileSync(MAIN, 'utf8').split('\n');
    const firstLine = lines.findIndex(line => line.includes('navigate to route "appendix"')) + 1;
    expect(firstLine).toBeGreaterThan(0);
    expect(action?.start[0].location?.line).toBe(firstLine);
  });

  it(
    'a library action reached by the program emits its route action (FR-007)',
    async () => {
      const { config } = await compileFixture(WITH_LIBRARY);
      expect(routeActions(config).map(action => action.name)).toEqual(['__route__appendix']);
      expect(listenerData(config, 'DOMEventListenerController')).toEqual([
        expect.objectContaining({ eventName: 'click', actions: ['__route__appendix'] }),
      ]);
    },
    COMPILE_TIMEOUT
  );

  it(
    'navigate "<timeline>" is unchanged (FR-018)',
    async () => {
      const dir = mkdtempSync(path.join(tmpdir(), 'eligian-route-navigation-'));
      try {
        writeFileSync(path.join(dir, 'routes.css'), '#stage {} #next {} #panel {}');
        const { config } = await Effect.runPromise(
          compileWithMap(
            `styles "./routes.css"
timeline "Hub" in "#stage" using raf {
  on enter [ on click "#next" navigate "Chapter" at 2s ]
  on leave [ with "#next" { removeControllerFromElement("DOMEventListenerController") } ]
  at 0s..4s [ selectElement("#panel") ] []
}
timeline "Chapter" in "#stage" using raf {
  route "beat" at 2s
  at 0s..4s [ selectElement("#panel") ] []
}`,
            { sourceUri: path.join(dir, 'main.eligian') }
          )
        );
        const switches = (config.actions ?? []).filter(action =>
          (action.startOperations as Operation[]).some(isTimelineSwitch)
        );
        expect(switches).toHaveLength(1);
        expect(switches[0].startOperations[0].operationData).toMatchObject({
          eventName: 'request-timeline-uri',
          eventArgs: ['Chapter', 2],
        });
        expect(listenerData(config, 'DOMEventListenerController')).toEqual([
          expect.objectContaining({ eventName: 'click', actions: [switches[0].name] }),
        ]);
        expect(routeActions(config)).toEqual([]);
      } finally {
        rmSync(dir, { recursive: true, force: true });
      }
    },
    COMPILE_TIMEOUT
  );
});
