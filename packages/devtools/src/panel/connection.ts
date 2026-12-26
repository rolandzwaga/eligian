import type { AgentRequest } from '../protocol.js';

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

export async function ask(page: InspectedPage, request: AgentRequest): Promise<Answer> {
  // JSON is JavaScript, so the request is safe to put in the expression
  const value = await page.evaluate(
    `typeof ${HOOK}?.request === 'function' ? {text: ${HOOK}.request(${JSON.stringify(request)})} : null`
  );
  if (typeof value !== 'object' || value === null) return { agent: false };
  return { agent: true, text: (value as { text?: unknown }).text };
}
