/** The state of the sidebar in the Elements panel: the history of the chosen element. */
import { batch, signal } from '@preact/signals';
import { type ElementResponse, parseElementResponse } from '../protocol.js';
import { ask, type InspectedPage, reloadAndRecord } from './connection.js';
import { createSourceReader } from './source-index.js';

export const ELEMENT_POLL_MS = 250;

export function createElementSession(page: InspectedPage) {
  const status = signal<'connecting' | 'no-agent' | 'connected'>('connecting');
  const response = signal<ElementResponse | null>(null);
  const { sources, reset, read } = createSourceReader(page);

  let lastText: unknown;
  let timer: ReturnType<typeof setTimeout> | undefined;
  let stopped = false;

  /** One round. There is no event for "another element" or "it changed", so it asks each time. */
  const poll = async (): Promise<void> => {
    try {
      const answer = await ask(page, { type: 'element' }, true);
      if (!answer.agent) {
        lastText = undefined;
        batch(() => {
          reset();
          response.value = null;
          status.value = 'no-agent';
        });
        return;
      }
      if (answer.text !== lastText) {
        lastText = answer.text;
        const next = parseElementResponse(answer.text) ?? null;
        batch(() => {
          if (next?.session !== response.value?.session) reset();
          response.value = next;
        });
      }
      status.value = response.value ? 'connected' : 'connecting';
      await read(response.value?.build ?? null);
    } catch {
      // The page is loading, or closed: the next round tries again
      status.value = 'connecting';
    }
  };

  const loop = async () => {
    await poll();
    if (!stopped) timer = setTimeout(loop, ELEMENT_POLL_MS);
  };

  return {
    status,
    response,
    sources,
    poll,
    start: () => void loop(),
    stop: () => {
      stopped = true;
      clearTimeout(timer);
    },
    record: async (on: boolean) => {
      await ask(page, { type: 'record', on }).catch(() => {});
    },
    reloadAndRecord: () => {
      status.value = 'connecting';
      return reloadAndRecord(page);
    },
  };
}

export type ElementSession = ReturnType<typeof createElementSession>;
