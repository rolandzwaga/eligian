/**
 * The part of the tool that runs in the page. It is there before the page creates its engine
 * (a content script at `document_start`, or the script of *Reload with DevTools*), collects the
 * engines that register with the hook, and answers the panel.
 *
 * It does nothing but keep the registrations until the panel polls. When the polls stop, it stops
 * listening and recording.
 */
import type { IDevtoolsEngine, IDevtoolsHook } from 'eligius';
import {
  type AgentRequest,
  CHECK_KEY,
  type CheckPlan,
  type CheckResponse,
  type CheckResult,
  type CommandFailure,
  type ElementResponse,
  type EngineCommand,
  type EngineState,
  LISTENING_KEY,
  MESSAGE_NOT_SENT,
  MESSAGE_REFUSED,
  MESSAGE_SENT,
  type PollResponse,
  parseCheckPlan,
  RECORDING_KEY,
  TIME_EVENT,
} from '../protocol.js';
import { boundariesOf, describeTimelines } from './describe.js';
import { ElementHistory, type Moment } from './element-history.js';
import { EventLog } from './event-log.js';
import { preview } from './preview.js';
import { Recorder } from './recorder.js';
import { runPath } from './seek-check.js';

/** The script that `eligian dev` adds to its pages; it names the build. */
const DEV_SCRIPT = 'script[data-build-id][src="/__eligian/client.js"]';
const SOURCES_URL = '/__eligian/sources';
/** The panel polls ten times a second; a hidden page's timers run once a second at best. */
const LEASE_MS = 5000;
/** How a page writes the current route in its URL */
const ROUTE_HASH = '#/';
/** Positions closer than this are the same one. */
const EPSILON = 1e-6;

type PollRequest = Extract<AgentRequest, { type: 'poll' }>;

interface RegisteredEngine extends IDevtoolsEngine {
  readonly id: number;
  stopListening?: () => void;
}

interface Check {
  readonly plan: CheckPlan;
  done: number;
  failure: string | null;
  result: CheckResult | null;
}

export interface AgentHook extends IDevtoolsHook {
  /**
   * Answers with JSON text, undefined for a request that has no answer. `selected` is what the user
   * chose in the Elements panel, for the request that is about it.
   */
  request(request: AgentRequest, selected?: unknown): string | undefined;
}

export class Agent implements AgentHook {
  private readonly session = `${Date.now()}-${Math.random()}`;
  private readonly engines = new Map<number, RegisteredEngine>();
  private readonly log = new EventLog();
  private readonly elements: ElementHistory;
  private readonly recorder: Recorder;
  private recording = false;
  /** The source index by build, undefined while it is fetched */
  private readonly sources = new Map<string, string | undefined>();
  private lastId = 0;
  private unsupported = false;
  private failure: CommandFailure | null = null;
  private lastPoll = 0;
  private leaseTimer: ReturnType<typeof setInterval> | undefined;
  /** The seek check that this page load is for */
  private check: Check | undefined;

  constructor(private readonly page: Window) {
    this.elements = new ElementHistory(page.document, () => this.onlyMoment());
    this.recorder = new Recorder(this.elements);
    const plan = parseCheckPlan(this.storage(storage => storage.getItem(CHECK_KEY)));
    this.storage(storage => storage.removeItem(CHECK_KEY));
    if (plan) this.check = { plan, done: 0, failure: null, result: null };
    else if (this.storage(storage => storage.getItem(LISTENING_KEY)) === null) return;
    this.listen();
    this.recording = plan !== undefined || this.isToRecord();
    if (this.recording) this.elements.start();
  }

  registerEngine(registration: IDevtoolsEngine): void {
    if (registration.protocolVersion !== 1) {
      this.unsupported = true;
      return;
    }
    const engine: RegisteredEngine = { ...registration, id: ++this.lastId };
    this.engines.set(engine.id, engine);
    engine.engine.on('destroyed', () => {
      engine.stopListening?.();
      this.engines.delete(engine.id);
    });
    if (this.leaseTimer !== undefined) this.listenTo(engine);
    if (this.recording) this.observe(engine);
    if (this.check?.plan.engine === engine.id) this.prepareCheck(engine, this.check);
  }

  request(request: AgentRequest, selected?: unknown): string | undefined {
    if (request.type === 'poll') return JSON.stringify(this.poll(request));
    if (request.type === 'element') return JSON.stringify(this.element(selected));
    if (request.type === 'check') return JSON.stringify(this.checked());
    if (request.type === 'record') {
      this.record(request.on);
      return undefined;
    }
    if (request.type === 'sources') return this.sourcesOf(request.build);
    const engine = this.engines.get(request.engine);
    if (!engine) return undefined;
    if (request.type === 'describe') {
      return JSON.stringify(describeTimelines(engine.configuration, engine.engine.routes));
    }
    void this.run(engine, request.command);
    return undefined;
  }

  private poll({ engine: id, after, revision }: PollRequest): PollResponse {
    this.keepListening();
    const engine = id === null ? undefined : this.engines.get(id);
    return {
      session: this.session,
      engines: [...this.engines.values()].map(({ id, configuration }) => ({
        id,
        label: String(configuration.containerSelector),
      })),
      state: engine ? stateOf(engine) : null,
      ...this.log.after(after),
      recording: this.recording,
      ...this.recorder.after(revision),
      build: this.build(),
      failure: this.failure,
      hint: this.hint(),
    };
  }

  private element(selected: unknown): ElementResponse {
    this.keepListening();
    // A text node: what happens to it is in the history of its element
    const element = selected instanceof Text ? selected.parentElement : selected;
    return {
      session: this.session,
      engines: this.engines.size,
      recording: this.recording,
      build: this.build(),
      element:
        element instanceof Element
          ? { label: preview(element), ...this.elements.of(element) }
          : null,
    };
  }

  private checked(): CheckResponse {
    this.keepListening();
    const { plan, done = 0, failure = null, result = null } = this.check ?? {};
    const { session } = this;
    return { session, id: plan?.id ?? null, build: this.build(), done, failure, result };
  }

  /**
   * The page must not start its presentation, or go to the route in its URL: what that does would
   * be in the state of every path.
   */
  private prepareCheck(registered: RegisteredEngine, check: Check): void {
    const { engine } = registered;
    engine.start = async () => {};
    const { history, location } = this.page;
    if (location.hash.startsWith(ROUTE_HASH)) {
      history.replaceState(history.state, '', location.pathname + location.search);
    }
    const run = async () => {
      try {
        check.result = await runPath(registered, check.plan, {
          page: this.page,
          elements: this.elements,
          recorder: this.recorder,
          onProgress: () => check.done++,
          isAbandoned: () => this.leaseTimer === undefined,
        });
      } catch (error) {
        check.failure = error instanceof Error ? error.message : String(error);
      }
      Reflect.deleteProperty(engine, 'start');
      if (!this.isToRecord()) this.record(false);
    };
    // After the page's own `init().then(start)`
    engine.on('initialized', () => setTimeout(run, 0));
  }

  private isToRecord(): boolean {
    return this.storage(storage => storage.getItem(RECORDING_KEY)) !== null;
  }

  private build(): string | null {
    return this.page.document.querySelector(DEV_SCRIPT)?.getAttribute('data-build-id') ?? null;
  }

  /** With several engines nobody knows whose position belongs to a change outside an operation. */
  private onlyMoment(): Moment | null {
    const [first, ...others] = this.engines.values();
    return first && others.length === 0 ? momentOf(first) : null;
  }

  /** A bundle that `eligian` made is recognised, also when it runs an Eligius without the hook. */
  private hint(): PollResponse['hint'] {
    if (this.engines.size > 0) return null;
    if (this.unsupported) return 'unsupported';
    const loaded = this.page.document.readyState === 'complete';
    return loaded && 'EligiusBundled' in this.page ? 'unregistered' : null;
  }

  private async run({ engine, configuration }: RegisteredEngine, command: EngineCommand) {
    try {
      switch (command.name) {
        case 'play':
          await engine.start();
          break;
        case 'pause':
          engine.pause();
          break;
        case 'stop':
          await engine.stop();
          break;
        case 'seek':
          if (command.timelineUri === engine.currentTimelineUri) {
            await engine.seek(command.position);
          } else {
            await engine.switchTimeline(command.timelineUri, command.position);
          }
          break;
        case 'step': {
          engine.pause();
          const timeline = describeTimelines(configuration, engine.routes).find(
            ({ uri }) => uri === engine.currentTimelineUri
          );
          const from = engine.position;
          const boundaries = timeline ? boundariesOf(timeline) : [];
          const target =
            command.direction === 1
              ? boundaries.find(position => position > from + EPSILON)
              : boundaries.reverse().find(position => position < from - EPSILON);
          if (target !== undefined) await engine.seek(target);
          break;
        }
        case 'navigate':
          await engine.navigate(command.route);
          break;
      }
    } catch (error) {
      const message = error instanceof Error ? error.message : String(error);
      this.failure = { count: (this.failure?.count ?? 0) + 1, message };
    }
  }

  private record(on: boolean): void {
    if (on === this.recording) return;
    this.recording = on;
    this.storage(storage =>
      on ? storage.setItem(RECORDING_KEY, '1') : storage.removeItem(RECORDING_KEY)
    );
    if (on) this.elements.start();
    else this.elements.stop();
    for (const engine of this.engines.values()) {
      if (on) this.observe(engine);
      else engine.services.operationObserver = undefined;
    }
    if (!on) this.recorder.stop();
  }

  private observe(engine: RegisteredEngine): void {
    engine.services.operationObserver = this.recorder.observerOf({
      id: engine.id,
      at: () => momentOf(engine),
    });
  }

  /** The panel cannot wait for an answer: it asks again until the text is there. */
  private sourcesOf(build: string): string | undefined {
    if (!this.sources.has(build)) {
      this.sources.set(build, undefined);
      this.page
        .fetch(`${SOURCES_URL}?build=${encodeURIComponent(build)}`)
        .then(response => response.text())
        // An older `eligian dev`, or one that stopped: the panel then has no links
        .catch(() => '{}')
        .then(text => this.sources.set(build, text));
    }
    return this.sources.get(build);
  }

  private keepListening(): void {
    this.lastPoll = Date.now();
    this.listen();
  }

  private listen(): void {
    if (this.leaseTimer !== undefined) return;
    this.lastPoll = Date.now();
    this.storage(storage => storage.setItem(LISTENING_KEY, '1'));
    this.leaseTimer = setInterval(() => {
      if (Date.now() - this.lastPoll > LEASE_MS) this.stopListening();
    }, LEASE_MS);
    for (const engine of this.engines.values()) this.listenTo(engine);
  }

  private stopListening(): void {
    clearInterval(this.leaseTimer);
    this.leaseTimer = undefined;
    this.storage(storage => storage.removeItem(LISTENING_KEY));
    this.record(false);
    for (const engine of this.engines.values()) {
      engine.stopListening?.();
      engine.stopListening = undefined;
    }
  }

  private listenTo(registered: RegisteredEngine): void {
    const { id, engine, eventbus, services } = registered;
    const add = (
      name: string,
      topic: string | undefined,
      args: readonly string[],
      position = engine.position
    ) =>
      this.log.add({
        engine: id,
        time: performance.now(),
        position: Number.isFinite(position) ? position : 0,
        name,
        topic: topic ?? null,
        args,
      });
    const stopEvents = eventbus.registerEventlistener({
      handleEvent: (name, topic, args) =>
        // The position it announces: `engine.position` can be a moment behind
        add(name, topic, args.map(preview), name === TIME_EVENT ? Number(args[0]) : undefined),
    });
    // Eligius 4.14. A message that arrives is an event already
    services.messageObserver = {
      messageSent: (name, args) => add(MESSAGE_SENT, name, args.map(preview)),
      messageDropped: ({ direction, name, args, reason }) =>
        add(direction === 'send' ? MESSAGE_NOT_SENT : MESSAGE_REFUSED, name, [
          reason,
          ...(Array.isArray(args) ? args : args === undefined ? [] : [args]).map(preview),
        ]),
    };
    registered.stopListening = () => {
      stopEvents();
      services.messageObserver = undefined;
    };
  }

  /** `sessionStorage` throws in a page that blocks it (a sandbox, blocked cookies). */
  private storage<T>(use: (storage: Storage) => T): T | null {
    try {
      return use(this.page.sessionStorage);
    } catch {
      return null;
    }
  }
}

export const momentOf = ({ engine }: Pick<IDevtoolsEngine, 'engine'>): Moment => ({
  timeline: engine.currentTimelineUri ?? '',
  position: engine.position,
});

function stateOf({ engine }: RegisteredEngine): EngineState {
  const { duration } = engine;
  return {
    timelineUri: engine.currentTimelineUri ?? '',
    position: engine.position,
    duration: duration !== undefined && Number.isFinite(duration) ? duration : null,
    playState: engine.playState,
    route: engine.currentRoute?.name ?? null,
  };
}

/** Puts the agent on the page, unless one is there already. */
export function installAgent(page: Window): void {
  const target = page as Window & { __ELIGIUS_DEVTOOLS_HOOK__?: IDevtoolsHook };
  target.__ELIGIUS_DEVTOOLS_HOOK__ ??= new Agent(page);
}
