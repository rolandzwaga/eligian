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
  parseSourceIndex,
  type SourceIndex,
  type TimelineDescription,
  type TracedOperation,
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
const MAX_OPERATIONS = 5000;

/** `known` with the new and changed operations, in the order they started. */
function merge(
  known: readonly TracedOperation[],
  changes: readonly TracedOperation[]
): readonly TracedOperation[] {
  const bySeq = new Map(known.map(operation => [operation.seq, operation]));
  for (const operation of changes) bySeq.set(operation.seq, operation);
  return [...bySeq.values()].sort((a, b) => a.seq - b.seq).slice(-MAX_OPERATIONS);
}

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
  const recording = signal(false);
  const allOperations = signal<readonly TracedOperation[]>([]);
  const operationsMissed = signal(false);
  const sources = signal<SourceIndex | null>(null);

  let session: string | undefined;
  let lastSeq = 0;
  let lastRevision = 0;
  /** Operations that started before *Clear*: one that ends later must not come back */
  let clearedUpTo = 0;
  /** The build whose source index is there, or was asked for in vain */
  let indexedBuild: string | null = null;
  let lastFailure = 0;
  let describedEngine: number | null = null;
  let timer: ReturnType<typeof setTimeout> | undefined;
  let stopped = false;

  const reset = () => {
    lastSeq = 0;
    lastRevision = 0;
    clearedUpTo = 0;
    indexedBuild = null;
    lastFailure = 0;
    describedEngine = null;
    engine.value = null;
    state.value = null;
    timelines.value = [];
    allEvents.value = [];
    missed.value = false;
    failure.value = null;
    recording.value = false;
    allOperations.value = [];
    operationsMissed.value = false;
    sources.value = null;
  };

  const accept = (response: PollResponse) => {
    if (response.session !== session) {
      // Another page load: its engines, events and counters start over
      session = response.session;
      const stale = lastSeq > 0 || lastRevision > 0;
      reset();
      // This answer was about the old counters; the next poll asks again
      if (stale) return;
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
    recording.value = response.recording;
    if (response.operationsMissed) operationsMissed.value = true;
    if (response.operations.length > 0) {
      lastRevision = response.operations[response.operations.length - 1].revision;
      const changes = response.operations.filter(({ seq }) => seq > clearedUpTo);
      if (changes.length > 0) allOperations.value = merge(allOperations.value, changes);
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

  /** The page fetches the index: an answer without text means it is not there yet. */
  const readSources = async (build: string) => {
    const answer = await ask(page, { type: 'sources', build });
    if (!answer.agent || typeof answer.text !== 'string') return;
    indexedBuild = build;
    sources.value = parseSourceIndex(answer.text) ?? null;
  };

  /** One round: the state and the new events, and the timelines of an engine that is new. */
  const poll = async (): Promise<void> => {
    try {
      const answer = await ask(page, {
        type: 'poll',
        engine: engine.value,
        after: lastSeq,
        revision: lastRevision,
      });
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
      if (response?.build && response.build !== indexedBuild) await readSources(response.build);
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
    /** What the user chose in the lists; the views come and go with the page, this stays */
    view: {
      tab: signal<'Events' | 'Operations'>('Events'),
      eventFilter: signal(''),
      withTime: signal(false),
      operationFilter: signal(''),
    },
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
    recording,
    /** The recorded operations of the chosen engine, in the order they started */
    operations: computed(() =>
      allOperations.value.filter(operation => operation.engine === engine.value)
    ),
    operationsMissed,
    /** Where the program is written; null when the page does not come from `eligian dev` */
    sources,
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
    clearOperations: () => {
      clearedUpTo = allOperations.value[allOperations.value.length - 1]?.seq ?? clearedUpTo;
      allOperations.value = [];
      operationsMissed.value = false;
    },
    record: async (on: boolean) => {
      await ask(page, { type: 'record', on }).catch(() => {});
    },
    reloadAndRecord: async () => {
      await ask(page, { type: 'record', on: true }).catch(() => {});
      status.value = 'connecting';
      await page.reloadWithAgent();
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
