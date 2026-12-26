/** The panel's state: polls the agent and keeps what the views show. */
import { batch, computed, signal } from '@preact/signals';
import {
  type EngineCommand,
  type EngineState,
  type EngineSummary,
  type LoggedEvent,
  type PollResponse,
  parseDescription,
  parsePollResponse,
  type TimelineDescription,
} from '../protocol.js';
import { ask, type InspectedPage } from './connection.js';

/**
 * - `connecting`: no answer yet, or the page is loading
 * - `no-agent`: the page was not loaded with the agent
 * - `no-engine`: the agent is there, but no engine registered
 */
export type Status = 'connecting' | 'no-agent' | 'no-engine' | 'connected';

export const POLL_MS = 100;
/** The most events the panel keeps */
const MAX_EVENTS = 5000;

export function createSession(page: InspectedPage) {
  const status = signal<Status>('connecting');
  const hint = signal<PollResponse['hint']>(null);
  const engines = signal<readonly EngineSummary[]>([]);
  const engine = signal<number | null>(null);
  const state = signal<EngineState | null>(null);
  const timelines = signal<readonly TimelineDescription[]>([]);
  const allEvents = signal<readonly LoggedEvent[]>([]);
  const missed = signal(false);
  const failure = signal<string | null>(null);

  let session: string | undefined;
  let lastSeq = 0;
  let lastFailure = 0;
  let describedEngine: number | null = null;
  let timer: ReturnType<typeof setTimeout> | undefined;
  let stopped = false;

  const reset = () => {
    lastSeq = 0;
    lastFailure = 0;
    describedEngine = null;
    engine.value = null;
    state.value = null;
    timelines.value = [];
    allEvents.value = [];
    missed.value = false;
    failure.value = null;
  };

  const accept = (response: PollResponse) => {
    if (response.session !== session) {
      // Another page load: its engines, events and counters start over
      session = response.session;
      const after = lastSeq;
      reset();
      // This answer was about the old counters; the next poll asks again
      if (after > 0) return;
    }
    engines.value = response.engines;
    hint.value = response.hint;
    if (!response.engines.some(({ id }) => id === engine.value)) {
      engine.value = response.engines[0]?.id ?? null;
      state.value = null;
      timelines.value = [];
    } else {
      state.value = response.state;
    }
    status.value = engine.value === null ? 'no-engine' : 'connected';
    if (response.missed) missed.value = true;
    if (response.events.length > 0) {
      lastSeq = response.events[response.events.length - 1].seq;
      allEvents.value = [...allEvents.value, ...response.events].slice(-MAX_EVENTS);
    }
    if (response.failure && response.failure.count > lastFailure) {
      lastFailure = response.failure.count;
      failure.value = response.failure.message;
    }
  };

  const describe = async (id: number) => {
    const answer = await ask(page, { type: 'describe', engine: id });
    const description = answer.agent ? parseDescription(answer.text) : undefined;
    if (description && engine.value === id) {
      timelines.value = description;
      describedEngine = id;
    }
  };

  /** One round: the state and the new events, and the timelines of an engine that is new. */
  const poll = async (): Promise<void> => {
    try {
      const answer = await ask(page, { type: 'poll', engine: engine.value, after: lastSeq });
      const response = answer.agent ? parsePollResponse(answer.text) : undefined;
      if (response) {
        batch(() => accept(response));
      } else {
        batch(() => {
          session = undefined;
          reset();
          engines.value = [];
          status.value = answer.agent ? 'connecting' : 'no-agent';
        });
      }
      if (engine.value !== null && engine.value !== describedEngine) await describe(engine.value);
    } catch {
      // The page is loading, or closed: the next round tries again
      status.value = 'connecting';
    }
  };

  const loop = async () => {
    await poll();
    if (!stopped) timer = setTimeout(loop, POLL_MS);
  };

  return {
    status,
    hint,
    engines,
    engine,
    state,
    timelines,
    /** The events of the chosen engine, oldest first */
    events: computed(() => allEvents.value.filter(event => event.engine === engine.value)),
    missed,
    failure,
    poll,
    start: () => void loop(),
    stop: () => {
      stopped = true;
      clearTimeout(timer);
    },
    chooseEngine: (id: number) => {
      batch(() => {
        engine.value = id;
        state.value = null;
        timelines.value = [];
      });
    },
    clearEvents: () => {
      allEvents.value = [];
      missed.value = false;
    },
    dismissFailure: () => {
      failure.value = null;
    },
    command: async (command: EngineCommand) => {
      if (engine.value === null) return;
      failure.value = null;
      // The page went away: the poll shows it
      await ask(page, { type: 'command', engine: engine.value, command }).catch(() => {});
    },
    reload: () => {
      status.value = 'connecting';
      return page.reloadWithAgent();
    },
  };
}

export type Session = ReturnType<typeof createSession>;
