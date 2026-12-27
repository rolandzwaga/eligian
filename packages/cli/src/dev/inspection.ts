/**
 * The part of `eligian dev` that passes requests of the MCP tool `eligian_inspect` to the page and
 * its answers back (spec 062 phase 5): over the event stream to the page, by a POST from it.
 */
import { randomUUID } from 'node:crypto';
import * as fs from 'node:fs/promises';
import type * as http from 'node:http';
import { parseCheckPlan } from '@eligian/devtools/agent';
import type { InspectAnswer, InspectRequest } from './inspect-messages.js';

/** Hundreds of operations with their data */
export const MAX_ANSWER_BYTES = 32 * 1024 * 1024;
const ANSWER_TIMEOUT_MS = 5000;
/** The page goes on recording this long after the last request */
const KEEP_MS = 10 * 60 * 1000;
/** The agent stops after 5 s without a question. A hidden page's own timers would be too slow */
const KEEP_INTERVAL_MS = 2000;

export interface InspectReply {
  readonly status: number;
  readonly body: InspectAnswer | { readonly error?: string };
}

const GONE: InspectReply = { status: 409, body: { error: 'no page is open' } };
/** While one loads for the check, another would answer */
const SEVERAL: InspectReply = {
  status: 422,
  body: {
    error: 'the seek check needs one open page: close the other tabs with it, then ask again',
  },
};

export function createInspection() {
  /** The one that was loaded last is asked */
  const pages: http.ServerResponse[] = [];
  const waiting = new Map<
    string,
    { readonly page: http.ServerResponse; readonly finish: (reply: InspectReply) => void }
  >();
  let lastRequest = 0;
  let keeping: ReturnType<typeof setInterval> | undefined;

  const send = (page: http.ServerResponse, event: string, data: unknown) =>
    page.write(`event: ${event}\ndata: ${JSON.stringify(data)}\n\n`);

  const stopKeeping = () => {
    clearInterval(keeping);
    keeping = undefined;
  };
  const keepRecording = () => {
    lastRequest = Date.now();
    keeping ??= setInterval(() => {
      const page = pages[pages.length - 1];
      if (Date.now() - lastRequest > KEEP_MS) stopKeeping();
      else if (page) send(page, 'inspect-keep', {});
    }, KEEP_INTERVAL_MS);
  };

  return {
    connect: (page: http.ServerResponse): void => {
      pages.push(page);
    },
    disconnect: (page: http.ServerResponse): void => {
      const index = pages.indexOf(page);
      if (index >= 0) pages.splice(index, 1);
      for (const request of waiting.values()) {
        if (request.page === page) request.finish(GONE);
      }
    },
    ask: async (request: unknown): Promise<InspectReply> => {
      if (!isRequest(request)) return { status: 400, body: { error: 'not a request' } };
      const page = pages[pages.length - 1];
      if (!page) return GONE;
      if ('check' in request && pages.length > 1) return SEVERAL;
      keepRecording();
      const id = randomUUID();
      return new Promise(resolve => {
        const finish = (reply: InspectReply) => {
          clearTimeout(timer);
          waiting.delete(id);
          resolve(reply);
        };
        const timer = setTimeout(
          () => finish({ status: 504, body: { error: 'the page did not answer' } }),
          ANSWER_TIMEOUT_MS
        );
        waiting.set(id, { page, finish });
        send(page, 'inspect', { ...request, id });
      });
    },
    /** Whether something waits for this answer. */
    receive: (answer: unknown): boolean => {
      if (!isAnswer(answer)) return false;
      waiting.get(answer.id)?.finish({ status: 200, body: answer });
      return true;
    },
    close: stopKeeping,
  };
}

const isRecord = (value: unknown): value is Record<string, unknown> =>
  typeof value === 'object' && value !== null;

const isRequest = (value: unknown): value is InspectRequest =>
  isRecord(value) &&
  (value.reload === true ||
    parseCheckPlan(JSON.stringify(value.check)) !== undefined ||
    (isRecord(value.request) &&
      (value.selector === undefined || typeof value.selector === 'string')));

export const isAnswer = (value: unknown): value is InspectAnswer =>
  isRecord(value) &&
  typeof value.id === 'string' &&
  typeof value.visible === 'boolean' &&
  Array.isArray(value.texts) &&
  value.texts.every(text => text === null || typeof text === 'string') &&
  (value.error === undefined || typeof value.error === 'string');

let script: Promise<string> | undefined;

/** `dist/page-agent.js`: beside the CLI's bundle, or from the sources when the tests run. */
export function pageAgentScript(): Promise<string> {
  const bundled = import.meta.url.endsWith('/dist/cli.mjs');
  const file = new URL(bundled ? './page-agent.js' : '../../dist/page-agent.js', import.meta.url);
  // Without it the page plays as before; only `eligian_inspect` gets no answer
  script ??= fs.readFile(file, 'utf8').catch(() => '');
  return script;
}
