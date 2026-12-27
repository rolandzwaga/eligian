/** The seek check of the panel: `agent/check-timeline.ts` over the inspected page. */
import { signal } from '@preact/signals';
import {
  type CheckedPage,
  type CheckProgress,
  checkTimeline,
  type SeekReport,
  visitsOf,
} from '../agent/check-timeline.js';
import { CHECK_KEY, parseCheckResponse, type TimelineDescription } from '../protocol.js';
import { ask, type InspectedPage } from './connection.js';

class Cancelled extends Error {}

export function createSeekCheck(page: InspectedPage) {
  const progress = signal<CheckProgress | null>(null);
  const report = signal<SeekReport | null>(null);
  const failure = signal<string | null>(null);
  let cancelled = false;

  const checked: CheckedPage = {
    status: async () => {
      const answer = await ask(page, { type: 'check' }).catch(() => undefined);
      return answer?.agent ? parseCheckResponse(answer.text) : undefined;
    },
    load: async plan => {
      const text = JSON.stringify(JSON.stringify(plan));
      const kept = await page.evaluate(
        `(() => { try { sessionStorage.setItem(${JSON.stringify(CHECK_KEY)}, ${text}); return true; } catch { return false; } })()`
      );
      if (kept !== true) {
        throw new Error('The page may not use sessionStorage, which the check needs.');
      }
      await page.reloadWithAgent();
    },
    wait: async ms => {
      if (cancelled) throw new Cancelled();
      await new Promise(resolve => setTimeout(resolve, ms));
    },
    onProgress: now => {
      progress.value = now;
    },
  };

  const run = async (engine: number, timeline: TimelineDescription): Promise<void> => {
    if (progress.value) return;
    cancelled = false;
    progress.value = { timeline: timeline.uri, path: 'linear', done: 0, total: visitsOf(timeline) };
    const hash = await page.evaluate('location.hash').catch(() => undefined);
    // The paths change the route in the URL: a reload must come back to the one the user was at
    const restoreUrl = async () => {
      if (typeof hash !== 'string') return;
      const url = `location.pathname + location.search + ${JSON.stringify(hash)}`;
      await page.evaluate(`history.replaceState(history.state, '', ${url})`).catch(() => {});
    };
    failure.value = null;
    report.value = null;
    try {
      const found = await checkTimeline(checked, engine, timeline);
      await restoreUrl();
      report.value = found;
    } catch (error) {
      await restoreUrl();
      if (error instanceof Cancelled) await page.reloadWithAgent().catch(() => {});
      else failure.value = error instanceof Error ? error.message : String(error);
    } finally {
      progress.value = null;
    }
  };

  return {
    /** Null when no check runs */
    progress,
    /** What the last check found */
    report,
    failure,
    run,
    cancel: () => {
      cancelled = true;
    },
  };
}

export type SeekCheck = ReturnType<typeof createSeekCheck>;
