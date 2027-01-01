/**
 * Spec 061 phase 3 (FR-013, A-1; SC-005): the contract with Eligius' wording.
 *
 * `routeErrorLocation` recognises route errors by the texts Eligius logs. Here the installed
 * `eligius` writes those texts itself, on a real engine, so a new wording fails a test. No Eligius
 * text is repeated in this file; `engine-error-format.spec.ts` covers the cases with literals.
 *
 * One engine at a time: one engine per window owns the URL.
 */
import * as fs from 'node:fs';
import * as os from 'node:os';
import * as path from 'node:path';
import { afterAll, afterEach, beforeAll, beforeEach, describe, expect, it, vi } from 'vitest';
import { type CompileResult, compileFile } from '../compile-file.js';
import { loadEligius, smokeWindow } from '../smoke/dom-environment.js';
import { errorDetails, routeErrorLocation } from '../smoke/engine-error-format.js';

type Eligius = Awaited<ReturnType<typeof loadEligius>>;
type Engine = ReturnType<InstanceType<Eligius['EngineFactory']>['createEngine']>['engine'];

const WAIT = { timeout: 5000 };

const LAYOUT = `<div id="stage"><button id="other"></button><button id="emit"></button><button id="to-far"></button><button id="to-a"></button></div>
`;
const STYLES = '#stage {}\n#other {}\n#emit {}\n#to-far {}\n#to-a {}\n.ready {}\n';
/** `ready` comes after the listeners, so a click never comes before its listener. */
const PROGRAM = `layout "./layout.html"
styles "./styles.css"

action go(name) [ navigateToRoute(name) ]
action other(name) [ navigateToRoute($operationdata.name) ]
action emit() [ broadcastEvent(["gone"], "dom-mutation") ]
action toFar() [ broadcastEvent(["far"], "dom-mutation") ]
on event "dom-mutation" action jump(name) [ navigateToRoute(name) ]

timeline "Main" in "#stage" using raf {
  route "a" at 0s
  route "far" at 5s
  on enter [
    on click "#other" run other("gone")
    on click "#emit" run emit()
    on click "#to-far" run toFar()
    on click "#to-a" navigate to route "a"
    with "#stage" { addClass("ready") }
  ]
  on leave [
    with "#stage" { removeClass("ready") }
    with "#other" { removeControllerFromElement("DOMEventListenerController") }
    with "#emit" { removeControllerFromElement("DOMEventListenerController") }
    with "#to-far" { removeControllerFromElement("DOMEventListenerController") }
    with "#to-a" { removeControllerFromElement("DOMEventListenerController") }
  ]
  at 0s..8s [ selectElement("#stage") ] []
}
`;

/** The 1-based line and column of `text` in the program, searched from the first `after`. */
function positionOf(text: string, after = ''): { line: number; column: number } {
  const from = PROGRAM.indexOf(after);
  const offset = PROGRAM.indexOf(text, from);
  if (from < 0 || offset < 0) throw new Error(`'${after}' … '${text}' is not in the program`);
  const before = PROGRAM.slice(0, offset).split('\n');
  return { line: before.length, column: before[before.length - 1].length + 1 };
}
const callOf = (action: string) => positionOf('navigateToRoute(', `action ${action}(`);

describe("route errors in the installed Eligius' wording (spec 061 phase 3)", () => {
  let cwd: string;
  let compiled: CompileResult;
  let window: Awaited<ReturnType<typeof smokeWindow>>;
  let eligius: Eligius;
  let engine: Engine | undefined;
  let consoleError: ReturnType<typeof spyOnConsole>;
  let consoleWarn: ReturnType<typeof spyOnConsole>;

  const spyOnConsole = (method: 'error' | 'warn') =>
    vi.spyOn(console, method).mockImplementation(() => {});

  beforeAll(async () => {
    cwd = fs.mkdtempSync(path.join(os.tmpdir(), 'eligian-route-contract-'));
    const write = (file: string, content: string) =>
      fs.writeFileSync(path.join(cwd, file), content);
    write('layout.html', LAYOUT);
    write('styles.css', STYLES);
    write('main.eligian', PROGRAM);
    compiled = await compileFile(path.join(cwd, 'main.eligian'));
    window = await smokeWindow();
    eligius = await loadEligius();
  });

  afterAll(() => {
    fs.rmSync(cwd, { recursive: true, force: true });
  });

  beforeEach(() => {
    consoleError = spyOnConsole('error');
    consoleWarn = spyOnConsole('warn');
  });

  afterEach(async () => {
    try {
      await engine?.destroy();
    } finally {
      engine = undefined;
      vi.restoreAllMocks();
      window.history.replaceState(null, '', '/');
    }
  });

  /** An initialised engine that owns the URL, as in a bundle of a program with routes. */
  async function initEngine(): Promise<Engine> {
    window.document.body.innerHTML = '<div id="app"></div>';
    const { EngineFactory, EligiusResourceImporter } = eligius;
    ({ engine } = new EngineFactory(new EligiusResourceImporter(), window, {
      routeHistory: true,
    }).createEngine({ ...compiled.config, containerSelector: '#app', cssFiles: [] }));
    await engine.init();
    return engine;
  }

  /** Clicks the button once its listener is attached. */
  async function click(id: string): Promise<void> {
    // init() of a stopped engine does not run the timeline actions at 0; a seek does
    await (await initEngine()).seek(0);
    const { document } = window;
    await vi.waitFor(
      () => expect(document.getElementById('stage')?.classList.contains('ready')).toBe(true),
      WAIT
    );
    document
      .getElementById(id)
      ?.dispatchEvent(new window.MouseEvent('click', { bubbles: true, cancelable: true }));
  }

  /** The one report on `spy`, as the dev client posts it, with its location. */
  async function reportOn(spy: typeof consoleError) {
    await vi.waitFor(() => expect(spy).toHaveBeenCalled(), WAIT);
    expect(spy).toHaveBeenCalledTimes(1);
    const args: unknown[] = spy.mock.calls[0];
    const message = args
      .map(value => (value instanceof Error ? value.message : String(value)))
      .join(' ');
    const details = errorDetails(args, message);
    return { details, located: routeErrorLocation(compiled.map, { message, ...details }) };
  }

  /** The media is shorter than the configuration says: `far` cannot be reached. */
  const shortenTimeline = () =>
    vi.spyOn(eligius.RafPositionSource.prototype, 'getDuration').mockReturnValue(2);

  it('the action name', async () => {
    await click('other');
    const { located } = await reportOn(consoleError);
    expect(located?.location).toMatchObject(callOf('other'));
    expect(located?.alternatives).toEqual([]);
    expect(located?.exact).toBe(true);
  });

  it('the event listener', async () => {
    await click('emit');
    const { located } = await reportOn(consoleError);
    expect(located?.location).toMatchObject(callOf('jump'));
    expect(located?.alternatives).toEqual([]);
  });

  it('an unknown route', async () => {
    await click('other');
    const { details, located } = await reportOn(consoleError);
    expect(details.cause).toContain('gone');

    const navigateLine = positionOf('navigate to route').line;
    expect(located?.location.line).not.toBe(navigateLine);
    expect(located?.alternatives).toEqual([]);

    // The generated action of `navigate to route` calls with a literal, so at index 0: that path
    // leads to the statement, except when Eligius' text says that the route is unknown
    const literalCall = {
      message: '',
      operationSystemName: details.operationSystemName,
      operationIndex: 0,
      operationPath: [{ systemName: 'navigateToRoute', index: 0 }],
    };
    expect(routeErrorLocation(compiled.map, literalCall)?.location.line).toBe(navigateLine);
    expect(
      routeErrorLocation(compiled.map, { ...literalCall, cause: details.cause })
    ).toBeUndefined();
  });

  it('an unreachable route from the URL', async () => {
    shortenTimeline();
    window.history.replaceState(null, '', '/#/far');
    await initEngine();
    const { located } = await reportOn(consoleWarn);
    expect(located?.location).toMatchObject(positionOf('route "far"'));
  });

  it('an unreachable route from an operation', async () => {
    shortenTimeline();
    await click('to-far');
    const { located } = await reportOn(consoleError);
    expect(located?.location).toMatchObject(positionOf('route "far"'));
  });
});
