/**
 * The part of the tool that runs in the page. It is there before the page creates its engine
 * (a content script at `document_start`, or the script of *Reload with DevTools*), collects the
 * engines that register with the hook, and answers the panel.
 *
 * It does nothing but keep the registrations until the panel polls. When the polls stop, it stops
 * listening.
 */
import type { IDevtoolsEngine, IDevtoolsHook } from 'eligius';
import {
  type AgentRequest,
  type CommandFailure,
  type EngineCommand,
  type EngineState,
  type PollResponse,
  TIME_EVENT,
} from '../protocol.js';
import { boundariesOf, describeTimelines } from './describe.js';
import { EventLog } from './event-log.js';
import { preview } from './preview.js';

/** Set while the panel is open, so after a reload the log has the events from the start. */
const LISTENING_KEY = 'eligius-devtools-listening';
/** The panel polls ten times a second; a hidden page's timers run once a second at best. */
const LEASE_MS = 5000;
/** Positions closer than this are the same one. */
const EPSILON = 1e-6;

interface RegisteredEngine extends IDevtoolsEngine {
  readonly id: number;
  stopListening?: () => void;
}

export interface AgentHook extends IDevtoolsHook {
  /** Answers with JSON text, undefined for a request that has no answer */
  request(request: AgentRequest): string | undefined;
}

export class Agent implements AgentHook {
  private readonly session = `${Date.now()}-${Math.random()}`;
  private readonly engines = new Map<number, RegisteredEngine>();
  private readonly log = new EventLog();
  private lastId = 0;
  private unsupported = false;
  private failure: CommandFailure | null = null;
  private lastPoll = 0;
  private leaseTimer: ReturnType<typeof setInterval> | undefined;

  constructor(private readonly page: Window) {
    if (this.storage(storage => storage.getItem(LISTENING_KEY)) !== null) this.listen();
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
  }

  request(request: AgentRequest): string | undefined {
    if (request.type === 'poll') return JSON.stringify(this.poll(request.engine, request.after));
    const engine = this.engines.get(request.engine);
    if (!engine) return undefined;
    if (request.type === 'describe') {
      return JSON.stringify(describeTimelines(engine.configuration, engine.engine.routes));
    }
    void this.run(engine, request.command);
    return undefined;
  }

  private poll(id: number | null, after: number): PollResponse {
    this.lastPoll = Date.now();
    this.listen();
    const engine = id === null ? undefined : this.engines.get(id);
    return {
      session: this.session,
      engines: [...this.engines.values()].map(({ id, configuration }) => ({
        id,
        label: String(configuration.containerSelector),
      })),
      state: engine ? stateOf(engine) : null,
      ...this.log.after(after),
      failure: this.failure,
      hint: this.hint(),
    };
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
    for (const engine of this.engines.values()) {
      engine.stopListening?.();
      engine.stopListening = undefined;
    }
  }

  private listenTo(registered: RegisteredEngine): void {
    const { id, engine, eventbus } = registered;
    registered.stopListening = eventbus.registerEventlistener({
      handleEvent: (name, topic, args) => {
        // The position it announces: `engine.position` can be a moment behind
        const position = name === TIME_EVENT ? Number(args[0]) : engine.position;
        this.log.add({
          engine: id,
          time: performance.now(),
          position: Number.isFinite(position) ? position : 0,
          name,
          topic: topic ?? null,
          args: args.map(preview),
        });
      },
    });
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
