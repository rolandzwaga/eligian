/**
 * `eligian_inspect`'s side of the conversation with a page of `eligian dev` (spec 062 phase 5).
 * The page can be anything by now: its answers are checked, and their texts are only data.
 */
import * as http from 'node:http';
import {
  type AgentRequest,
  type CheckedPage,
  type ElementResponse,
  type EngineCommand,
  type LoggedEvent,
  type PollResponse,
  parseCheckResponse,
  parseDescription,
  parseElementResponse,
  parsePollResponse,
  parseSourceIndex,
  type SourceIndex,
  type TimelineDescription,
  type TracedOperation,
} from '@eligian/devtools/agent';
import type { DevServerRecord } from './dev-server-record.js';
import type { InspectAnswer, InspectRequest, Playhead } from './inspect-messages.js';
import { isAnswer } from './inspection.js';

/** A page that loads: its bundle runs, and the engine starts */
const LOAD_TIMEOUT_MS = 10_000;
const LOAD_INTERVAL_MS = 100;
/** Above the time the dev server waits for the page */
const REQUEST_TIMEOUT_MS = 10_000;
/** The agent answers in parts, of a few hundred: a smaller one is the last */
const LAST_PART = 100;
const MAX_PARTS = 200;

/** Says what to do about it. */
export class InspectError extends Error {}

export interface PageState {
  readonly visible: boolean;
  readonly poll: PollResponse;
}

export interface Recording {
  readonly operations: readonly TracedOperation[];
  readonly operationsMissed: boolean;
  readonly events: readonly LoggedEvent[];
}

const sleep = (ms: number, signal: AbortSignal) =>
  new Promise<void>((resolve, reject) => {
    const stop = () => {
      clearTimeout(timer);
      reject(signal.reason);
    };
    const timer = setTimeout(() => {
      signal.removeEventListener('abort', stop);
      resolve();
    }, ms);
    if (signal.aborted) stop();
    else signal.addEventListener('abort', stop, { once: true });
  });

export function createInspectClient({ port, secret }: DevServerRecord, signal: AbortSignal) {
  const url = `http://localhost:${port}/`;

  const send = (path: string, body?: unknown) =>
    new Promise<{ status: number; text: string }>((resolve, reject) => {
      const request = http.request(
        `${url}${path}`,
        {
          method: body === undefined ? 'GET' : 'POST',
          signal,
          timeout: REQUEST_TIMEOUT_MS,
          headers: body === undefined ? {} : { Authorization: `Bearer ${secret}` },
        },
        response => {
          const chunks: Buffer[] = [];
          response.on('data', (chunk: Buffer) => chunks.push(chunk));
          response.on('end', () =>
            resolve({
              status: response.statusCode ?? 0,
              text: Buffer.concat(chunks).toString('utf8'),
            })
          );
          response.on('error', reject);
        }
      );
      request.on('timeout', () => request.destroy(new Error('no answer')));
      request.on('error', reject);
      request.end(body === undefined ? undefined : JSON.stringify(body));
    });

  /** Undefined while no page is there to answer. */
  const tryAsk = async (request: InspectRequest): Promise<InspectAnswer | undefined> => {
    const { status, text } = await send('__eligian/inspect', request).catch(error => {
      if (signal.aborted) throw error;
      throw new InspectError(
        `\`eligian dev\` is not running any more at ${url}: start it again and open its page`
      );
    });
    if (status === 409 || status === 504) return undefined;
    if (status === 422) throw new InspectError(JSON.parse(text).error);
    if (status !== 200) {
      throw new InspectError(`${url} is not the \`eligian dev\` of this program: start it again`);
    }
    const answer: unknown = JSON.parse(text);
    if (!isAnswer(answer)) throw new InspectError(`${url} gave an answer that is none`);
    if (answer.error !== undefined) throw new InspectError(`the page answered: ${answer.error}`);
    return answer;
  };

  const ask = async (request: InspectRequest): Promise<InspectAnswer> => {
    const answer = await tryAsk(request);
    if (answer) return answer;
    throw new InspectError(`no page answered: open ${url} in a browser, then ask again`);
  };

  const understood = <T>(value: T | undefined): T => {
    if (value !== undefined) return value;
    throw new InspectError(
      'the page answers in another form: its Eligius DevTools extension and this eligian have ' +
        'different versions. Update both, or turn the extension off'
    );
  };

  const pollRequest = (engine: number | null, after = 0, revision = 0): InspectRequest => ({
    request: { type: 'poll', engine, after, revision } satisfies AgentRequest,
  });

  const stateOf = ({ texts, visible }: InspectAnswer): PageState => ({
    visible,
    poll: understood(parsePollResponse(texts[0])),
  });

  return {
    url,
    state: async (engine: number | null = null): Promise<PageState> =>
      stateOf(await ask(pollRequest(engine, Number.MAX_SAFE_INTEGER, Number.MAX_SAFE_INTEGER))),

    /** The state once an engine runs in the page, after a load that is not `session`. */
    loaded: async (session?: string): Promise<PageState> => {
      const end = Date.now() + LOAD_TIMEOUT_MS;
      let last: PageState | undefined;
      while (Date.now() < end) {
        const answer = await tryAsk(pollRequest(null));
        last = answer && stateOf(answer);
        if (last && last.poll.session !== session && last.poll.engines.length > 0) return last;
        // Nothing will come: no page is open, and none was asked to load
        if (!answer && session === undefined) break;
        await sleep(LOAD_INTERVAL_MS, signal);
      }
      throw new InspectError(
        last
          ? `the page at ${url} has no running presentation: the file with this url in .eligian/ ` +
              'beside the program (dev-errors.json or dev-errors.<port>.json) says what went wrong'
          : `no page answered: open ${url} in a browser, then ask again`
      );
    },

    reload: (at?: Playhead) => ask({ reload: true, ...(at ? { at } : {}) }),
    record: () => ask({ request: { type: 'record', on: true } }),
    command: (engine: number, command: EngineCommand) =>
      ask({ request: { type: 'command', engine, command } }),
    wait: (ms: number) => sleep(ms, signal),

    timelines: async (engine: number): Promise<readonly TimelineDescription[]> => {
      const { texts } = await ask({ request: { type: 'describe', engine } });
      return understood(parseDescription(texts[0]));
    },

    /** The page, for `checkTimeline`. */
    checked: {
      status: async () => {
        const answer = await tryAsk({ request: { type: 'check' } });
        return answer && understood(parseCheckResponse(answer.texts[0]));
      },
      load: async plan => {
        await ask({ check: plan });
      },
      wait: ms => sleep(ms, signal),
    } satisfies CheckedPage,

    /** Everything that the page still has of an engine. */
    recorded: async (engine: number): Promise<Recording> => {
      const operations = new Map<number, TracedOperation>();
      const events: LoggedEvent[] = [];
      let operationsMissed = false;
      let after = 0;
      let revision = 0;
      for (let part = 0; part < MAX_PARTS; part++) {
        const { poll } = stateOf(await ask(pollRequest(engine, after, revision)));
        if (part === 0) operationsMissed = poll.operationsMissed;
        for (const operation of poll.operations) {
          // One that ended in the meantime comes again
          operations.set(operation.seq, operation);
          revision = Math.max(revision, operation.revision);
        }
        for (const event of poll.events) {
          events.push(event);
          after = Math.max(after, event.seq);
        }
        if (poll.operations.length < LAST_PART && poll.events.length < LAST_PART) break;
      }
      return {
        operations: [...operations.values()]
          .filter(operation => operation.engine === engine)
          .sort((a, b) => a.seq - b.seq),
        operationsMissed,
        events: events.filter(event => event.engine === engine),
      };
    },

    /** The elements that match now, with their histories. */
    elements: async (
      selector: string
    ): Promise<readonly NonNullable<ElementResponse['element']>[]> => {
      const { texts } = await ask({ request: { type: 'element' }, selector });
      return texts.flatMap(text => understood(parseElementResponse(text)).element ?? []);
    },

    /** Null when the build is gone: the program changed, and the page is about to load again. */
    sources: async (build: string | null): Promise<SourceIndex | null> => {
      if (build === null) return null;
      const { text } = await send(`__eligian/sources?build=${encodeURIComponent(build)}`);
      return parseSourceIndex(text) ?? null;
    },
  };
}
