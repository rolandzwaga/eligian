/**
 * Spec 058 Phase 4 (FR-017 / FR-040 / SC-025 (4); plan B1): smoke's engine-error formatting lives
 * in `smoke/engine-error-format.ts`, so `eligian dev` can word a runtime report the way
 * `eligian smoke` does. The functions moved verbatim; `engineErrorText` is the message the smoke
 * report builds, `SELECTOR_MISS` the regex of Eligius' selector warning.
 */
import * as fs from 'node:fs';
import * as os from 'node:os';
import * as path from 'node:path';
import { type EngineErrorInfo, locateEngineError } from '@eligian/language';
import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import { type CompileResult, compileFile } from '../compile-file.js';
import {
  alsoAt,
  describeRouteError,
  engineErrorText,
  errorDetails,
  errorMessage,
  inFile,
  type RouteErrorInfo,
  routeErrorLocation,
  SELECTOR_MISS,
  selectorLocation,
} from '../smoke/engine-error-format.js';
import { ERROR_DETAILS_CASES } from './error-details-cases.js';

const LAYOUT = '<div id="stage"><div id="a"></div><div id="b"></div></div>\n';
const STYLES = '#stage {}\n#a {}\n#b {}\n';
const HEADER = 'layout "./layout.html"\nstyles "./styles.css"\n';

/** `boom` has a selectElement at index 0, as the timeline action does: the error is ambiguous. */
const SHARED = `${HEADER}action boom() [ selectElement("#a") selectElement("#b") ]
timeline "Shared" in "#stage" using raf {
  at 0s..1s [ selectElement("#a") boom() ]
  at 1s..2s boom()
}
`;
const SELECTORS = `${HEADER}timeline "Selectors" in "#stage" using raf {
  at 0s..1s [ selectElement("#a") ] [ selectElement("#b") ]
}
`;
/** Two actions and an event action that call navigateToRoute, and a generated `__route__b`. */
const ROUTES = `${HEADER}action go(name) [ navigateToRoute(name) ]
action other(name) [ navigateToRoute(name) ]
action emit() [ broadcastEvent(["gone"], "dom-mutation") ]
on event "dom-mutation" action jump(name) [ navigateToRoute(name) ]

timeline "Main" in "#stage" using raf {
  route "a" at 0s
  route "b" at 3s
  on enter [ on click "#a" navigate to route "b" ]
  on leave [ with "#a" { removeControllerFromElement("DOMEventListenerController") } ]
  at 0s..5s [ selectElement("#b") ] []
}
`;
/** The same without the event action: the unknown name has two places only. */
const TWO_CALLS = ROUTES.split('\n')
  .filter(line => !line.startsWith('on event') && !line.startsWith('action emit'))
  .join('\n');

/** The 1-based line and column of `text` in `source`, searched from the first `after`. */
function positionOf(source: string, text: string, after = ''): { line: number; column: number } {
  const from = source.indexOf(after);
  const offset = source.indexOf(text, from);
  if (from < 0 || offset < 0) throw new Error(`'${after}' … '${text}' is not in the source`);
  const before = source.slice(0, offset).split('\n');
  return { line: before.length, column: before[before.length - 1].length + 1 };
}

describe('engine-error-format', () => {
  let cwd: string;
  let shared: CompileResult;
  let selectors: CompileResult;

  beforeAll(async () => {
    cwd = fs.mkdtempSync(path.join(os.tmpdir(), 'eligian-error-format-'));
    const write = (file: string, content: string) =>
      fs.writeFileSync(path.join(cwd, file), content);
    write('layout.html', LAYOUT);
    write('styles.css', STYLES);
    write('shared.eligian', SHARED);
    write('selectors.eligian', SELECTORS);
    shared = await compileFile(path.join(cwd, 'shared.eligian'));
    selectors = await compileFile(path.join(cwd, 'selectors.eligian'));
  });

  afterAll(() => {
    fs.rmSync(cwd, { recursive: true, force: true });
  });

  it('engineErrorText is errorMessage + alsoAt', () => {
    const { map, config } = shared;
    const first = config.timelines[0].timelineActions[0];
    const info: EngineErrorInfo = {
      actionId: first.id,
      phase: 'start',
      operationSystemName: 'selectElement',
      operationIndex: 0,
    };
    const located = locateEngineError(map, info);
    expect(located).toBeDefined();
    const error = { message: 'x', phase: 'start', operationSystemName: 'selectElement' };
    expect(engineErrorText(error, located, map)).toBe(
      errorMessage(error, located?.operation?.systemName, located?.via) +
        alsoAt(located?.alternatives ?? [], map)
    );
    expect(engineErrorText(error, undefined, map)).toBe(errorMessage(error, undefined, undefined));
  });

  it('selectorLocation finds the first selectElement with that literal, start ops before end ops', () => {
    const { map, config } = selectors;
    const offset = SELECTORS.indexOf('selectElement("#b")');
    const before = SELECTORS.slice(0, offset).split('\n');
    const location = selectorLocation(config, map, '#b');
    expect(location?.line).toBe(before.length);
    expect(location?.column).toBe(before[before.length - 1].length + 1);
    expect(selectorLocation(config, map, '#nope')).toBeUndefined();
  });

  it('selectorLocation finds one in an event action', async () => {
    const file = path.join(cwd, 'event.eligian');
    fs.writeFileSync(
      file,
      `${HEADER}on event "dom-mutation" action handler() [ selectElement("#a") ]\ntimeline "T" in "#stage" using raf { at 0s..1s [ selectElement("#b") ] [] }\n`
    );
    const { map, config } = await compileFile(file);
    expect(selectorLocation(config, map, '#a')?.line).toBe(3);
  });

  it("SELECTOR_MISS matches Eligius' selector warning", () => {
    expect(SELECTOR_MISS.exec("selector '#x' wasn't found!")?.[1]).toBe('#x');
    expect(SELECTOR_MISS.test('selector #x')).toBe(false);
  });

  it('inFile is exported from here', () => {
    expect(inFile(undefined, shared.map)).toBeUndefined();
  });
});

describe('errorDetails (spec 061 phase 3)', () => {
  it.each(ERROR_DETAILS_CASES)('$name', ({ values, message, expected }) => {
    expect(errorDetails(values(), message)).toEqual(expected);
  });

  // `toEqual` ignores a key that is present but undefined
  const withoutCause = ERROR_DETAILS_CASES.filter(({ expected }) => expected.cause === undefined);
  it.each(withoutCause)('no cause key: $name', ({ values, message }) => {
    expect(errorDetails(values(), message)).not.toHaveProperty('cause');
  });
});

const UNKNOWN =
  "navigateToRoute: cannot navigate to route 'gone'. EngineServices.navigateToRoute('gone'): unknown route. Known routes: 'a', 'b'";
const OP = {
  operationSystemName: 'navigateToRoute',
  operationIndex: 1,
  operationPath: [{ systemName: 'navigateToRoute', index: 1 }],
} as const;
/** The path of a call with a literal name, as in the generated `__route__*` actions. */
const LITERAL_OP = {
  operationSystemName: 'navigateToRoute',
  operationIndex: 0,
  operationPath: [{ systemName: 'navigateToRoute', index: 0 }],
} as const;

/** What the dev client posts for a click whose action `name` failed. */
const clickFailed = (name: string): RouteErrorInfo => ({
  message: `Error reported by DOMEventListenerController: DOMEventListenerController: action '${name}' (start) failed for DOM event 'click'`,
  cause: UNKNOWN,
  ...OP,
});

describe('route errors (spec 061 phase 3)', () => {
  let cwd: string;
  let map: CompileResult['map'];
  let twoCalls: CompileResult['map'];

  /** The navigateToRoute call of the action or event action `name`. */
  const callOf = (name: string, source = ROUTES) =>
    positionOf(source, 'navigateToRoute(name)', `action ${name}(`);
  const navigateLine = positionOf(ROUTES, 'navigate to route').line;

  beforeAll(async () => {
    cwd = fs.mkdtempSync(path.join(os.tmpdir(), 'eligian-route-errors-'));
    const write = (file: string, content: string) =>
      fs.writeFileSync(path.join(cwd, file), content);
    write('layout.html', LAYOUT);
    write('styles.css', STYLES);
    write('routes.eligian', ROUTES);
    write('two-calls.eligian', TWO_CALLS);
    map = (await compileFile(path.join(cwd, 'routes.eligian'))).map;
    twoCalls = (await compileFile(path.join(cwd, 'two-calls.eligian'))).map;
  });

  afterAll(() => {
    fs.rmSync(cwd, { recursive: true, force: true });
  });

  describe('routeErrorLocation (spec 061 phase 3)', () => {
    it('locates the call of the action the message names', () => {
      const located = routeErrorLocation(map, clickFailed('other'));
      expect(located?.location).toMatchObject(callOf('other'));
      expect(path.basename(located?.location.file ?? '')).toBe('routes.eligian');
      expect(located?.exact).toBe(true);
      expect(located?.alternatives).toEqual([]);
    });

    it('takes the phase of the message', () => {
      const error = clickFailed('other');
      const message = error.message.replace('(start)', '(end)');
      expect(message).not.toBe(error.message);
      expect(routeErrorLocation(map, { ...error, message })).toBeUndefined();
    });

    it('gives nothing for an action name that is not in the map', () => {
      expect(routeErrorLocation(map, clickFailed('nope'))).toBeUndefined();
    });

    it('gives the first call and the others as alternatives without an action name', () => {
      const located = routeErrorLocation(map, { message: UNKNOWN, ...OP });
      expect(located?.location).toMatchObject(callOf('go'));
      expect(located?.exact).toBe(false);
      const others = located?.alternatives.map(({ operation }) => operation.location);
      expect(others).toContainEqual(expect.objectContaining(callOf('other')));
      expect(others?.map(location => location?.line)).not.toContain(navigateLine);
    });

    it('gives the other call as the only alternative when two fit', () => {
      const located = routeErrorLocation(twoCalls, { message: UNKNOWN, ...OP });
      expect(located?.location).toMatchObject(callOf('go', TWO_CALLS));
      expect(located?.exact).toBe(false);
      expect(located?.alternatives.map(({ operation }) => operation.location)).toEqual([
        expect.objectContaining(callOf('other', TWO_CALLS)),
      ]);
    });

    it('leaves the generated route actions out for an unknown route only', () => {
      expect(routeErrorLocation(map, { message: UNKNOWN, ...LITERAL_OP })).toBeUndefined();
      expect(
        routeErrorLocation(map, { message: 'outer', cause: UNKNOWN, ...LITERAL_OP })
      ).toBeUndefined();
      const known = routeErrorLocation(map, { message: 'the engine is gone', ...LITERAL_OP });
      expect(known?.location.line).toBe(navigateLine);
    });

    it('takes only event actions for an eventbus report', () => {
      const located = routeErrorLocation(map, {
        message: `Error in eventbus listener for "dom-mutation": ${UNKNOWN}`,
        ...OP,
      });
      expect(located?.location).toMatchObject(callOf('jump'));
      expect(located?.exact).toBe(true);
      expect(located?.alternatives).toEqual([]);
    });

    it.each([
      [
        'EngineServices',
        (n: string) =>
          `[EngineServices] navigateToRoute('${n}'): engine.navigate() failed Error: x`,
      ],
      [
        'RouteHistoryAdapter',
        (n: string) =>
          `[RouteHistoryAdapter] Navigating to route '${n}' from the URL failed; the URL shows the current route again. Error: x`,
      ],
    ])('gives the declaration of a route %s could not reach', (_source, message) => {
      const located = routeErrorLocation(map, { message: message('b') });
      expect(located?.location).toMatchObject(positionOf(ROUTES, 'route "b" at'));
      expect(located?.exact).toBe(true);
      expect(located?.alternatives).toEqual([]);
      expect(routeErrorLocation(map, { message: message('zz') })).toBeUndefined();
    });

    it('gives nothing for an unknown route in the URL or another error', () => {
      const url =
        "[RouteHistoryAdapter] The URL names an unknown route 'zz'; the home route is shown. Known routes: 'a', 'b'";
      expect(routeErrorLocation(map, { message: url })).toBeUndefined();
      expect(
        routeErrorLocation(map, {
          message: 'some error',
          operationSystemName: 'selectElement',
          operationIndex: 0,
          operationPath: [{ systemName: 'selectElement', index: 0 }],
        })
      ).toBeUndefined();
    });
  });

  describe('describeRouteError', () => {
    it('is the message and its cause, with the location', () => {
      const error = clickFailed('other');
      expect(describeRouteError(map, error)).toEqual({
        message: `${error.message}: ${UNKNOWN}`,
        located: routeErrorLocation(map, error),
      });
    });

    it('is the message only without a cause', () => {
      const message = `Error in eventbus listener for "dom-mutation": ${UNKNOWN}`;
      expect(describeRouteError(map, { message, ...OP })?.message).toBe(message);
    });

    it('appends the other places', () => {
      const { line, column } = callOf('other', TWO_CALLS);
      expect(
        describeRouteError(twoCalls, { message: 'outer', cause: UNKNOWN, ...OP })?.message
      ).toBe(`outer: ${UNKNOWN} [or at two-calls.eligian:${line}:${column}]`);
    });

    it('keeps the text of a route error without a place', () => {
      const error = clickFailed('nope');
      const described = describeRouteError(map, error);
      expect(described?.message).toBe(`${error.message}: ${UNKNOWN}`);
      expect(described).not.toHaveProperty('located');
    });

    it('is undefined for another error', () => {
      expect(describeRouteError(map, { message: 'some error', cause: 'why' })).toBeUndefined();
    });
  });
});
