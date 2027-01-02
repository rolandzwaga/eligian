/**
 * `eligian smoke` runner (audit idea #21): plays every timeline of a compiled
 * presentation on the real Eligius engine in jsdom and collects what fails at
 * runtime, located in the .eligian source through the Eligian map (#14).
 *
 * Per timeline: switch to it (its `on enter` runs), seek to every distinct
 * start and end time and to its end (each event's start and end operations
 * run), then switch to the next (its `on leave` runs; the last one is
 * stopped). Collected:
 * - the engine's `error` events (a failing start or end operation, also inside
 *   called actions), located with `locateEngineError`
 * - unhandled promise rejections and `console.error` output while it runs; route errors are
 *   located with `describeRouteError`
 * - what Eligius does in vain and says nothing of (silent-failures.ts): a selector that matches
 *   nothing (an error with `strict`), a calculation without a number, global data that is not set
 *   and a broadcast that nobody hears
 *
 * Media timelines (video / audio) are walked too: jsdom plays no media, so a fake clock stands in
 * for the media element while the run lasts (media-clock.ts; spec 058 phase 3, FR-035–FR-038).
 *
 * With a scenario (spec 058 FR-034), a fresh engine then runs its steps after the walk, with the
 * program's CSS injected (scenario.ts). Its `domEquals` assertions are checked once that engine is
 * gone, each against one more fresh engine (`checkDomEquals`, FR-015).
 *
 * With `determinism` (spec 058 phase 3, FR-030), every played timeline then runs on three more
 * fresh engines, and one more per route position (spec 061 phase 3, FR-033), whose DOM states are
 * compared at every boundary and route position (determinism.ts).
 */
import * as nodePath from 'node:path';
import {
  type EligianMap,
  type EngineErrorInfo,
  type HostModule,
  locateEngineError,
  operationLists,
  type SourceLocation,
} from '@eligian/language';
import { scanLayoutElements } from '@eligian/language/mcp';
import { followsMotion } from '@eligian/shared-utils/gsap';
import { HOST_KINDS } from '@eligian/shared-utils/host-module';
import { createMessageRelay, relayTransport } from '@eligian/shared-utils/message-relay';
import type {
  IDevtoolsHook,
  IEligiusResourceRegistrations,
  IEngineConfiguration,
  IEngineFactoryOptions,
  IOperationObserver,
  TMotion,
} from 'eligius';
import { inlineCssImports } from '../bundler/css-imports.js';
import { type LoadedHostModule, loadHostModule } from '../dev/host-module.js';
import { findTimeline, namedTimelines } from '../timeline-choice.js';
import type { Trace, TraceFilter } from '../trace/trace.js';
import { boundaries } from './boundaries.js';
import { describe } from './describe.js';
import { checkDeterminism, type DeterminismEnvironment, pathStates } from './determinism.js';
import {
  clearBrowserStorage,
  dropAnimations,
  injectStyles,
  loadEligius,
  restoreAttributes,
  restorePage,
  smokeWindow,
  useProjectFiles,
  useProjectGsap,
} from './dom-environment.js';
import {
  describeRouteError,
  engineErrorText,
  errorDetails,
  inFile,
  SELECTOR_MISS,
} from './engine-error-format.js';
import { InitPhaseFailure, initFailureProblems, initPhase } from './init-failure.js';
import { installMediaClock, mediaDurations } from './media-clock.js';
import { checkDomEquals, runScenario, type Scenario, type ScenarioStepResult } from './scenario.js';
import { silentFailures } from './silent-failures.js';
import { startSmokeTrace } from './smoke-trace.js';

/** The code of every smoke problem (spec 058 FR-032; plan C1). */
export const SMOKE_CODES = [
  'smoke-compile-failed',
  'smoke-engine-error',
  'smoke-console-error',
  'smoke-console-warn',
  'smoke-unhandled-rejection',
  'smoke-uncaught-exception',
  'smoke-selector-miss',
  'smoke-no-value',
  'smoke-not-a-number',
  'smoke-event-not-heard',
  'smoke-step-timeout',
  'smoke-run-failed',
  'smoke-host-export-missing',
  'host-operation-returned-non-object',
  'smoke-unknown-timeline',
  'scenario-selector-not-found',
  'scenario-unknown-timeline',
  'scenario-assertion-failed',
  'scenario-message-invalid',
  'smoke-timeout',
  'position-nondeterministic',
  'position-not-compared',
] as const;
export type SmokeCode = (typeof SMOKE_CODES)[number];

export interface SmokeProblem {
  readonly code: SmokeCode;
  readonly severity: 'error' | 'warning';
  readonly message: string;
  /** The timeline it happened in (its name), when known */
  readonly timeline?: string;
  /** The position (seconds) it happened at, when known */
  readonly time?: number;
  /** Where in the source: the failing operation, else its action */
  readonly location?: SourceLocation & { readonly file: string };
  /** The scenario step index */
  readonly step?: number;
  /** Scenario assertions: the expected value, as JSON text */
  readonly expected?: string;
  /** Scenario assertions: the actual value, as JSON text */
  readonly actual?: string;
}

export interface SmokeTimeline {
  readonly name: string;
  /** The positions the timeline was seeked to */
  readonly boundaries: number;
}

export interface SmokeResult {
  readonly timelines: readonly SmokeTimeline[];
  readonly problems: readonly SmokeProblem[];
  /** The scenario's step results */
  readonly steps?: readonly ScenarioStepResult[];
  readonly trace?: Trace;
}

/** Called as the run goes (streaming output). */
export interface SmokeListener {
  readonly timeline?: (timeline: SmokeTimeline) => void;
  readonly problem?: (problem: SmokeProblem) => void;
  readonly step?: (step: ScenarioStepResult) => void;
  readonly trace?: (trace: Trace) => void;
}

export interface SmokeOptions {
  /** A selector that matches no element is an error, and not a warning */
  readonly strict?: boolean;
  /** Whether the program has a layout; without one, its elements are in a page that smoke does not have */
  readonly hasLayout?: boolean;
  /** Idea #24: the program's host module, registered with the engine */
  readonly host?: HostModule;
  /** Spec 060 FR-013: the program's shader templates (compileFile's `templates`), registered with the engine */
  readonly templates?: Readonly<Record<string, string>>;
  /** Longest a single step (init, seek, switch) may take (default 10 s) */
  readonly stepTimeoutMs?: number;
  /** Source names by config timeline index (timelineNames) */
  readonly names?: readonly string[];
  /** Timeline declarations by config index (smoke-command's timelineLocations): FR-031's fallback */
  readonly timelineLocations?: readonly (SourceLocation | undefined)[];
  /** Play only these timelines (source names); an unknown one is a smoke-unknown-timeline problem */
  readonly timelines?: readonly string[];
  readonly scenario?: Scenario;
  /** The directory the config's relative cssFiles resolve against (the program's directory) */
  readonly sourceDir?: string;
  readonly listener?: SmokeListener;
  /**
   * Spec 058 phase 3 (FR-030): also compare the DOM at every boundary reached by linear play, a
   * straight seek and a seek back from the end, and at every route position also by a jump to the
   * route on a fresh page (`position-nondeterministic`)
   */
  readonly determinism?: boolean;
  /** Spec 062 phase 5: also record the operations of the scenario, or of the walk without one */
  readonly trace?: TraceFilter;
  /** The directory that the places in the trace start from (default: the working directory) */
  readonly cwd?: string;
  /**
   * Test-only (SC-009(8), SC-020): called each time a reference engine is built for the
   * determinism paths or a `domEquals` assertion (`DeterminismEnvironment.createEngine`); the walk
   * and scenario engines do not count
   */
  readonly onReferenceEngine?: () => void;
  /**
   * Test-only (spec 060 FR-019, R-5): resources merged into the engine's registrations, map by
   * map, after the host module's (a name in both: this one). smoke-command, eligian_smoke and
   * the CLI never set it.
   */
  readonly registrations?: Partial<IEligiusResourceRegistrations>;
}

type TimelineConfig = IEngineConfiguration['timelines'][number];

/** The id of the element the presentation is rendered into. */
const ROOT_ID = 'eligian-smoke-root';

/** Time for the operations a step started (most are synchronous) to finish. */
const SETTLE_MS = 5;

/** The longest a step waits for its animation frame (spec 060 FR-032). */
const FRAME_FALLBACK_MS = 100;

/** A step that did not finish in time (smoke-step-timeout). */
class StepTimeoutError extends Error {}

/**
 * Play every timeline of `config` (compiled from the file `map.source`) and
 * report what fails.
 */
export async function smokeConfig(
  config: IEngineConfiguration,
  map: EligianMap,
  options: SmokeOptions = {}
): Promise<SmokeResult> {
  const eligius = await loadEligius();
  const { EngineFactory, EligiusResourceImporter } = eligius;
  // Eligius 4.7: tween and runChoreography use the gsap the presentation installed
  useProjectGsap(options.sourceDir);
  useProjectFiles(options.sourceDir);
  const window = await smokeWindow();
  restorePage(window);
  window.document.body.innerHTML = `<div id="${ROOT_ID}"></div>`;

  const problems: SmokeProblem[] = [];
  // Where the walk is; the scenario starts from a clean one
  let context: { timeline?: string; time?: number } = {};
  // The one report path: every problem, also to the listener
  const report = (problem: SmokeProblem) => {
    const full = { ...context, ...problem };
    problems.push(full);
    options.listener?.problem?.(full);
  };
  const timelines: SmokeTimeline[] = [];
  const played = (timeline: SmokeTimeline) => {
    timelines.push(timeline);
    options.listener?.timeline?.(timeline);
  };

  // A report names a timeline as the source does: the uri of a video or audio timeline is its file
  const named = namedTimelines(config, { timelineNames: options.names });
  const names = named.map(({ name }) => name);
  const uris = config.timelines.map(({ uri }) => uri);
  const nameOfUri = (uri: string) => names[uris.indexOf(uri)] ?? uri;
  // --timeline: only the listed timelines
  const selected = options.timelines?.map(name => findTimeline(named, name)?.index ?? name);
  if (selected) {
    for (const name of selected.filter(name => typeof name === 'string')) {
      report({
        code: 'smoke-unknown-timeline',
        severity: 'error',
        message: `timeline '${name}' is not declared (declared: ${names.map(n => `'${n}'`).join(', ')})`,
      });
    }
  }
  const walked = config.timelines.filter(
    (_, index) => selected === undefined || selected.includes(index)
  );
  // Skips the walk only: a scenario still runs
  if (walked.length === 0 && options.scenario === undefined) return { timelines, problems };

  // With --timeline the others are still there, because a menu or a navigation can name them. The
  // engine starts on the first one, so those that are walked come first.
  const runnableWith = (timelines: TimelineConfig[]): IEngineConfiguration => ({
    ...config,
    containerSelector: `#${ROOT_ID}`,
    cssFiles: [],
    timelines,
  });
  const runnable = runnableWith([
    ...walked,
    ...config.timelines.filter(timeline => !walked.includes(timeline)),
  ]);

  // FR-035: the media clock, only while this run lasts (FR-038)
  const durations = mediaDurations(config);
  const restoreClock = installMediaClock(window, src => durations.get(src));
  const inVain = silentFailures(map, {
    strict: options.strict === true,
    hasHost: options.host !== undefined,
    hasLayout: options.hasLayout !== false,
    operations: new Set(
      operationLists(config).flatMap(({ operations }) => operations.map(op => op.systemName))
    ),
    readGlobals: eligius.addGlobalsToOperation,
    report,
  });
  const restore = captureRuntime(window, report, map, inVain.missed);
  const timeout = options.stepTimeoutMs ?? 10000;
  let steps: ScenarioStepResult[] | undefined;
  let recording: ReturnType<typeof startSmokeTrace> | undefined;
  let trace: Trace | undefined;
  const startTrace = () => {
    if (!options.trace) return;
    recording = startSmokeTrace(window, options.trace, {
      map,
      cwd: options.cwd ?? process.cwd(),
      timelineName: nameOfUri,
    });
  };
  const finishTrace = () => {
    if (!recording) return;
    trace = recording.finish();
    recording = undefined;
    options.listener?.trace?.(trace);
  };
  // For the next engine: the body and the attributes that host code gave the page. What it added to
  // the head stays, because its module does not run again to add it for the next engine.
  const resetPage = () => {
    restoreAttributes(window);
    window.document.body.innerHTML = `<div id="${ROOT_ID}"></div>`;
  };
  try {
    // Idea #24: the declared host operations, controllers and functions
    let registrations: Partial<PickedHost> = {};
    let hostSetup: LoadedHostModule['setup'];
    let hostAsksForMotion = false;
    if (options.host) {
      const loaded = await loadHostModule(options.host);
      hostSetup = loaded.setup;
      hostAsksForMotion = loaded.asksForMotion === true;
      // FR-033: an operation that returns no object hands the next one an empty bag
      registrations = wrapHostOperations(loaded.registrations, name =>
        report({
          code: 'host-operation-returned-non-object',
          severity: 'error',
          message: `host operation ${name} returned no object: return the operation data, or the next operation gets an empty one`,
          location: inFile(operationLocation(map, name), map),
        })
      );
      for (const name of loaded.missing) {
        report({
          code: 'smoke-host-export-missing',
          severity: 'error',
          message: `the extensions module ${options.host.path} does not export ${name}`,
        });
      }
    }
    const resources = mergeRegistrations(
      { ...registrations, ...(options.templates ? { templates: options.templates } : {}) },
      options.registrations
    );
    let setupFailed = false;
    const createEngine = (
      configuration: IEngineConfiguration,
      motion: TMotion = 'full',
      messages: IEngineFactoryOptions['messages'] = false,
      /** The reference engines do what the walk did: nothing is said twice */
      observed = true
    ) => {
      clearBrowserStorage();
      const hooked = window as Window & { __ELIGIUS_DEVTOOLS_HOOK__?: IDevtoolsHook };
      if (observed) {
        hooked.__ELIGIUS_DEVTOOLS_HOOK__ = {
          registerEngine: registration => {
            const observers = [inVain, ...(recording ? [recording] : [])].map(each =>
              each.observerOf(registration)
            );
            registration.services.operationObserver = allOf(observers);
          },
        };
      }
      const { engine, eventbus } = new EngineFactory(
        new EligiusResourceImporter(resources),
        window,
        {
          input: { playToggle: false, resize: false },
          motion,
          messages,
        }
      ).createEngine(configuration);
      delete hooked.__ELIGIUS_DEVTOOLS_HOOK__;
      engine.on('error', error => {
        const info = error as unknown as EngineErrorInfo & { message: string; cause?: unknown };
        const located = locateEngineError(map, info);
        const timelineUri = located?.action.timelineUri;
        report({
          code: 'smoke-engine-error',
          severity: 'error',
          message: engineErrorText(info, located, map),
          ...(timelineUri !== undefined ? { timeline: nameOfUri(timelineUri) } : {}),
          location: inFile(located?.location, map),
        });
      });
      // The host module's setup, before init() as in the bundle; reported for the first engine only
      try {
        hostSetup?.({ engine, eventbus });
      } catch (error) {
        if (!setupFailed) {
          report({
            code: 'smoke-engine-error',
            severity: 'error',
            message: `the setup function of the extensions module ${options.host?.path} failed: ${describe(error)}`,
          });
        }
        setupFailed = true;
      }
      return engine;
    };

    // Spec 060 FR-032: one animation frame after the settle, for the writes Eligius makes on the
    // next frame (a released animateParameter binding), so `stop` cannot run `on leave` first;
    // raced against a timeout so a window without frames cannot hang a step
    const nextFrame = () =>
      new Promise<void>(resolve => {
        const fallback = setTimeout(resolve, FRAME_FALLBACK_MS);
        window.requestAnimationFrame(() => {
          clearTimeout(fallback);
          resolve();
        });
      });
    const step = async (what: string, run: () => unknown, waits = 0) => {
      await withTimeout(Promise.resolve(run()), timeout + waits, what);
      await new Promise(resolve => setTimeout(resolve, SETTLE_MS));
      await nextFrame();
      recording?.sample();
    };

    // The reference engines of determinism and domEquals: fresh ones over `configuration`
    const referenceEnvironment = async (
      configuration: IEngineConfiguration,
      motion?: TMotion
    ): Promise<DeterminismEnvironment> => ({
      window,
      createEngine: () => {
        options.onReferenceEngine?.();
        return createEngine(configuration, motion, false, false);
      },
      step,
      layoutIds: [...scanLayoutElements(config.layoutTemplate).ids],
      css: await readCssFiles(config.cssFiles, options.sourceDir),
      resetPage,
      nameOf: ({ uri }) => nameOfUri(uri),
    });

    if (walked.length > 0) {
      if (!options.scenario) startTrace();
      const engine = createEngine(runnable);
      await step(
        'init',
        initPhase('start', () => engine.init())
      );
      for (const [index, timeline] of walked.entries()) {
        const name = names[config.timelines.indexOf(timeline)];
        Object.assign(context, { timeline: name, time: 0 });
        if (index > 0)
          await step(`switch to '${name}'`, () => engine.switchTimeline(timeline.uri, 0));
        const positions = boundaries(timeline);
        for (const position of positions) {
          context.time = position;
          await step(`seek ${position}s in '${name}'`, () => engine.seek(position));
        }
        played({ name, boundaries: positions.length });
      }
      // The last timeline's on leave
      await step('stop', () => engine.stop());
      await step(
        'destroy',
        initPhase('end', () => engine.destroy())
      );
      finishTrace();
    }

    // FR-034: the scenario, on a fresh engine after the walk (I-10)
    if (options.scenario) {
      context = {};
      resetPage();
      const removeStyles = injectStyles(
        window,
        await readCssFiles(config.cssFiles, options.sourceDir)
      );
      startTrace();
      // Every timeline, whatever --timeline says: a navigate step asks for its target
      const relay = createMessageRelay();
      const engine = createEngine(runnableWith(config.timelines), 'full', {
        transport: relayTransport(relay, 'program'),
      });
      const collected: ScenarioStepResult[] = [];
      steps = collected;
      try {
        await runScenario(engine, window, {
          config,
          map,
          names,
          scenario: options.scenario,
          step,
          report,
          sendMessage: messageSender(eligius, config, from =>
            relayTransport(relay, `scenario ${from}`)
          ),
          onStep: result => {
            collected.push(result);
            options.listener?.step?.(result);
          },
        });
        await step('scenario stop', () => engine.stop());
        await step(
          'scenario destroy',
          initPhase('end', () => engine.destroy())
        );
      } catch (error) {
        // A started engine keeps playing until it is destroyed
        engine.destroy().catch(() => {});
        throw error;
      } finally {
        removeStyles();
        finishTrace();
      }
      // FR-015 (P6): domEquals, once the scenario engine is gone; one reference engine per
      // assertion, over every timeline as the scenario's (none without domEquals)
      const { scenario } = options;
      if (scenario.assertions?.some(assertion => assertion.domEquals !== undefined)) {
        const env = await referenceEnvironment(runnableWith(config.timelines));
        await checkDomEquals(
          scenario,
          collected,
          async (timelineName, kind, at) => {
            const timeline = findTimeline(named, timelineName)?.timeline;
            if (!timeline) throw new Error(`domEquals: no timeline '${timelineName}'`);
            const states = await pathStates(env, timeline, kind, [at]);
            return states.get(at) ?? {};
          },
          report
        );
      }
    }

    // FR-030: three fresh engines per played timeline and one per route position, after the walk and the scenario
    if (options.determinism === true && walked.length > 0) {
      context = {};
      const check = {
        names,
        timelines: walked,
        timelineLocations: options.timelineLocations,
        report,
        found: new Set<string>(),
      };
      await checkDeterminism(await referenceEnvironment(runnable), config, map, check);
      // Spec 065: again for who asked for less motion, when something follows that (Eligius'
      // `motion` option; the bundle has it on `'system'`)
      if (hostAsksForMotion || followsMotion(config)) {
        await checkDeterminism(await referenceEnvironment(runnable, 'reduced'), config, map, {
          ...check,
          circumstance: ' with reduced motion',
        });
      }
    }
  } catch (error) {
    if (error instanceof InitPhaseFailure) {
      // Spec 060 FR-020 (C-6): an init failure is not in the walk's last timeline
      context = {};
      for (const problem of initFailureProblems(error, map)) report(problem);
    } else {
      report({
        code: error instanceof StepTimeoutError ? 'smoke-step-timeout' : 'smoke-run-failed',
        severity: 'error',
        message: error instanceof Error ? error.message : String(error),
      });
    }
  } finally {
    // A run that stopped halfway: what was recorded until then
    finishTrace();
    await dropAnimations();
    restore();
    restoreClock();
  }
  return { timelines, problems, ...(steps ? { steps } : {}), ...(trace ? { trace } : {}) };
}

/** One observer that tells several */
const allOf = (observers: readonly IOperationObserver[]): IOperationObserver => ({
  beforeOperation: (...args) => {
    for (const observer of observers) observer.beforeOperation?.(...args);
  },
  afterOperation: (...args) => {
    for (const observer of observers) observer.afterOperation?.(...args);
  },
  operationFailed: (...args) => {
    for (const observer of observers) observer.operationFailed?.(...args);
  },
});

type PickedHost = LoadedHostModule['registrations'];

/** The resource map kinds `mergeRegistrations` combines. */
const RESOURCE_KINDS = [...HOST_KINDS, 'templates', 'json'] as const;

/**
 * The host module's registrations with the test-only ones over them (spec 060 FR-019), map by
 * map; a kind empty in both is left out.
 */
function mergeRegistrations(
  host: Partial<PickedHost> & Pick<IEligiusResourceRegistrations, 'templates'>,
  test: Partial<IEligiusResourceRegistrations> = {}
): IEligiusResourceRegistrations {
  const merged: Record<string, Record<string, unknown>> = {};
  const sources = [host as Partial<IEligiusResourceRegistrations>, test];
  for (const kind of RESOURCE_KINDS) {
    const map: Record<string, unknown> = Object.assign({}, ...sources.map(source => source[kind]));
    if (Object.keys(map).length > 0) merged[kind] = map;
  }
  return merged as IEligiusResourceRegistrations;
}

/**
 * The texts of the config's CSS files, read relative to the program's directory (FR-034 item 2),
 * with the local stylesheets they import.
 */
function readCssFiles(cssFiles: readonly string[], sourceDir = process.cwd()): Promise<string[]> {
  return Promise.all(
    cssFiles.map(async file => (await inlineCssImports(nodePath.resolve(sourceDir, file))).css)
  );
}

/**
 * Collect `console.error`, uncaught exceptions, unhandled rejections and `selectElement`
 * misses while the presentation runs, and mute its `console.log` output;
 * returns the function that stops it.
 */
function captureRuntime(
  window: Window,
  report: (problem: SmokeProblem) => void,
  map: EligianMap,
  onSelectorMiss: (selector: string) => void
): () => void {
  const { error, warn, log, info, debug } = console;
  // The presentation's log() operations are not part of the report
  console.log = () => {};
  console.info = () => {};
  console.debug = () => {};
  console.error = (...args: unknown[]) => {
    const text = args.map(describe).join(' ');
    // Node's own runtime warnings (`(node:1234) TimeoutNegativeWarning: …`) are not the presentation's
    if (/^\(node:\d+\)/.test(text)) return;
    // Spec 061 phase 3 (FR-036): a route error gets its cause, which names the route, and its source
    const route = describeRouteError(map, { message: text, ...errorDetails(args, text) });
    report({
      code: 'smoke-console-error',
      severity: 'error',
      message: route?.message ?? text,
      ...(route?.located ? { location: route.located.location } : {}),
    });
  };
  console.warn = (...args: unknown[]) => {
    const text = args.map(describe).join(' ');
    const miss = SELECTOR_MISS.exec(text);
    if (miss) {
      onSelectorMiss(miss[1]);
      return;
    }
    report({ code: 'smoke-console-warn', severity: 'warning', message: text });
  };
  const onRejection = (reason: unknown) => {
    report({
      code: 'smoke-unhandled-rejection',
      severity: 'error',
      message: `unhandled rejection: ${describe(reason)}`,
    });
  };
  // A timer can throw the same again and again
  const thrown = new Set<string>();
  const onException = (error: unknown) => {
    const text = describe(error);
    if (thrown.has(text)) return;
    thrown.add(text);
    report({
      code: 'smoke-uncaught-exception',
      severity: 'error',
      message: `uncaught exception: ${text}`,
    });
  };
  // jsdom catches what a listener or an animation frame throws, and tells the window
  const onWindowError = ({ error }: ErrorEvent) => onException(error);
  process.on('unhandledRejection', onRejection);
  process.on('uncaughtException', onException);
  window.addEventListener('error', onWindowError);
  return () => {
    Object.assign(console, { error, warn, log, info, debug });
    process.off('unhandledRejection', onRejection);
    process.off('uncaughtException', onException);
    window.removeEventListener('error', onWindowError);
  };
}

/** The source of the first call of an operation (a host operation's name is its systemName). */
function operationLocation(map: EligianMap, systemName: string): SourceLocation | undefined {
  for (const action of Object.values(map.actions)) {
    for (const operation of [...action.start, ...action.end]) {
      if (operation.systemName === systemName && operation.location) return operation.location;
    }
  }
  return undefined;
}

type Operation = (this: unknown, operationData: unknown) => unknown;

/**
 * FR-033: each host operation, wrapped to report a result (or resolved value) that is not an
 * object, once per operation name; the value is passed on unchanged.
 */
function wrapHostOperations(
  registrations: PickedHost,
  onNonObject: (name: string) => void
): PickedHost {
  const reported = new Set<string>();
  const check = (name: string, value: unknown) => {
    if ((typeof value === 'object' && value !== null) || reported.has(name)) return;
    reported.add(name);
    onNonObject(name);
  };
  const operations: Record<string, never> = {};
  for (const [name, original] of Object.entries(registrations.operations)) {
    const operation = original as Operation;
    const wrapped: Operation = function (this: unknown, operationData) {
      const value = operation.call(this, operationData);
      if (isThenable(value)) {
        // A rejection is the engine's to report
        value.then(
          resolved => check(name, resolved),
          () => {}
        );
      } else check(name, value);
      return value;
    };
    operations[name] = wrapped as never;
  }
  return { ...registrations, operations };
}

function isThenable(value: unknown): value is PromiseLike<unknown> {
  return (
    typeof value === 'object' &&
    value !== null &&
    typeof (value as { then?: unknown }).then === 'function'
  );
}

async function withTimeout<T>(promise: Promise<T>, ms: number, what: string): Promise<T> {
  let timer: ReturnType<typeof setTimeout> | undefined;
  const timeout = new Promise<never>((_, reject) => {
    timer = setTimeout(
      () => reject(new StepTimeoutError(`${what} did not finish within ${ms} ms`)),
      ms
    );
  });
  try {
    return await Promise.race([promise, timeout]);
  } finally {
    clearTimeout(timer);
  }
}

/** The other presentations of a scenario, by name: they send what the steps say. */
function messageSender(
  { Eventbus, MessageAdapter }: Awaited<ReturnType<typeof loadEligius>>,
  { messages }: IEngineConfiguration,
  transport: (from: string) => ConstructorParameters<typeof MessageAdapter>[3]
): (name: string, args: readonly unknown[], from?: string) => void {
  const senders = new Map<string, InstanceType<typeof MessageAdapter>>();
  return (name, args, from = '') => {
    if (!messages) throw new Error('the program has no messages: it needs a channel');
    const known = senders.get(from);
    const sender =
      known ??
      new MessageAdapter({ on: () => () => {} }, new Eventbus(), messages, transport(from));
    if (!known) {
      sender.connect();
      senders.set(from, sender);
    }
    sender.send(name, args);
  };
}
