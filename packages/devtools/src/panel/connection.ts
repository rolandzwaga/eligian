import { type AgentRequest, LISTENING_KEY, RECORDING_KEY } from '../protocol.js';

/** The inspected page, as the panel reaches it. */
export interface InspectedPage {
  /** The value of an expression in the page; rejects when it throws or the page is unreachable */
  evaluate(expression: string): Promise<unknown>;
  /** Reload the page with the agent in it, whatever the site */
  reloadWithAgent(): Promise<void>;
}

/** What the page has: no agent, or the agent's answer. */
export type Answer = { readonly agent: false } | { readonly agent: true; readonly text: unknown };

const HOOK = 'window.__ELIGIUS_DEVTOOLS_HOOK__';

/**
 * A value as JavaScript for `evaluate`. JSON is that already; the escapes keep it whole wherever
 * the code is put, such as in a `<script>`.
 */
export const literal = (value: unknown): string =>
  JSON.stringify(value).replace(
    /[<>\u2028\u2029]/g,
    char => `\\u${char.charCodeAt(0).toString(16).padStart(4, '0')}`
  );

export async function ask(
  page: InspectedPage,
  request: AgentRequest,
  /** Also give the agent the element that is chosen in the Elements panel */
  withSelected = false
): Promise<Answer> {
  // Firefox has no `$0` until something is chosen
  const selected = withSelected ? ", typeof $0 === 'undefined' ? null : $0" : '';
  const value = await page.evaluate(
    `typeof ${HOOK}?.request === 'function' ? {text: ${HOOK}.request(${literal(request)}${selected})} : null`
  );
  if (typeof value !== 'object' || value === null) return { agent: false };
  return { agent: true, text: (value as { text?: unknown }).text };
}

/** Loads the page again and records from the first operation, also in a page without the agent. */
export async function reloadAndRecord(page: InspectedPage): Promise<void> {
  // The agent of the next page load reads these when it starts
  const remember = [LISTENING_KEY, RECORDING_KEY]
    .map(key => `sessionStorage.setItem(${literal(key)}, '1')`)
    .join(';');
  await page.evaluate(`try { ${remember} } catch {}`).catch(() => {});
  await page.reloadWithAgent();
}
