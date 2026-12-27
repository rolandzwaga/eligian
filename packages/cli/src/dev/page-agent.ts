/**
 * The agent of Eligius DevTools in the pages of `eligian dev`, so that `eligian_inspect` works
 * without the browser extension (spec 062 phase 5). Built as `dist/page-agent.js` and served in front
 * of the dev client, before the bundle creates its engine.
 *
 * With the extension there is an agent already: then both use that one. It does no work until
 * something asks (see `packages/devtools/src/agent/agent.ts`).
 */
import {
  type AgentHook,
  CHECK_KEY,
  installAgent,
  LISTENING_KEY,
  RECORDING_KEY,
} from '@eligian/devtools/agent';
import {
  type InspectAnswer,
  type InspectMessage,
  MAX_ELEMENTS,
  PLAYHEAD_KEY,
} from './inspect-messages.js';

const ANSWER_URL = '/__eligian/inspect/answer';

export interface PageInspector {
  /** Answers a request of `eligian_inspect` */
  readonly answer: (message: InspectMessage) => Promise<void>;
  /** The agent stops recording when nobody asks for some seconds */
  readonly keep: () => void;
}

type InspectedWindow = Window & {
  __ELIGIUS_DEVTOOLS_HOOK__?: Partial<AgentHook>;
  __eligianInspect?: PageInspector;
};

export function installInspector(page: InspectedWindow): void {
  installAgent(page);
  const { document } = page;

  const textsOf = (message: InspectMessage): (string | null)[] => {
    const agent = page.__ELIGIUS_DEVTOOLS_HOOK__;
    if (!agent?.request) throw new Error('another tool took the place of the Eligius agent');
    if ('reload' in message) {
      // The agent of the next page load reads these when it starts
      page.sessionStorage.setItem(LISTENING_KEY, '1');
      page.sessionStorage.setItem(RECORDING_KEY, '1');
      if (message.at) page.sessionStorage.setItem(PLAYHEAD_KEY, JSON.stringify(message.at));
      return [];
    }
    if ('check' in message) {
      page.sessionStorage.setItem(CHECK_KEY, JSON.stringify(message.check));
      return [];
    }
    const { request, selector } = message;
    if (selector === undefined) return [agent.request(request) ?? null];
    return [...document.querySelectorAll(selector)]
      .slice(0, MAX_ELEMENTS)
      .map(element => agent.request?.(request, element) ?? null);
  };

  page.__eligianInspect = {
    answer: async message => {
      const visible = document.visibilityState === 'visible';
      let answer: InspectAnswer;
      try {
        answer = { id: message.id, visible, texts: textsOf(message) };
      } catch (error) {
        const text = error instanceof Error ? error.message : String(error);
        answer = { id: message.id, visible, texts: [], error: text };
      }
      await page.fetch(ANSWER_URL, { method: 'POST', body: JSON.stringify(answer) });
      const loads = 'reload' in message || 'check' in message;
      if (loads && answer.error === undefined) page.location.reload();
    },
    keep: () => {
      const end = Number.MAX_SAFE_INTEGER;
      page.__ELIGIUS_DEVTOOLS_HOOK__?.request?.({
        type: 'poll',
        engine: null,
        after: end,
        revision: end,
      });
    },
  };
}

installInspector(window);
