/// <reference types="wxt/vite-builder-env" />
/** The inspected page through the browser's DevTools API. */
import { browser } from 'wxt/browser';
import type { InspectedPage } from './connection.js';

interface EvalFailure {
  readonly isError?: boolean;
  readonly isException?: boolean;
  readonly description?: string;
  readonly value?: string;
}

const { inspectedWindow } = browser.devtools;

/** Firefox answers with a promise of `[value, failure]`, Chrome calls back with the two. */
function evaluateRaw(expression: string): Promise<[unknown, EvalFailure | undefined]> {
  if (import.meta.env.FIREFOX) {
    return (inspectedWindow.eval as any)(expression);
  }
  return new Promise(resolve => {
    inspectedWindow.eval(expression, (value: unknown, failure?: EvalFailure) =>
      resolve([value, failure])
    );
  });
}

export const inspectedPage: InspectedPage = {
  async evaluate(expression) {
    const [value, failure] = await evaluateRaw(expression);
    if (failure?.isError || failure?.isException) {
      throw new Error(failure.value ?? failure.description ?? 'The page did not answer');
    }
    return value;
  },
  async reloadWithAgent() {
    // The content script of `localhost`, for this one page load. WXT types the paths in generated
    // files, which this package does without
    const runtime = browser.runtime as unknown as { getURL(path: string): string };
    const response = await fetch(runtime.getURL('/content-scripts/agent.js'));
    inspectedWindow.reload({ injectedScript: await response.text() });
  },
};
