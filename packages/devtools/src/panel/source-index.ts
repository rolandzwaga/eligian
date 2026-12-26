/** Where the program is written, for a page of `eligian dev`. */
import { signal } from '@preact/signals';
import { parseSourceIndex, type SourceIndex } from '../protocol.js';
import { ask, type InspectedPage } from './connection.js';

export function createSourceReader(page: InspectedPage) {
  /** Null when the page does not come from `eligian dev` */
  const sources = signal<SourceIndex | null>(null);
  /** The build whose source index is there, or was asked for in vain */
  let indexedBuild: string | null = null;
  return {
    sources,
    reset: () => {
      indexedBuild = null;
      sources.value = null;
    },
    /** The page fetches the index: an answer without text means it is not there yet. */
    read: async (build: string | null) => {
      if (build === null || build === indexedBuild) return;
      const answer = await ask(page, { type: 'sources', build });
      if (!answer.agent || typeof answer.text !== 'string') return;
      indexedBuild = build;
      sources.value = parseSourceIndex(answer.text) ?? null;
    },
  };
}
