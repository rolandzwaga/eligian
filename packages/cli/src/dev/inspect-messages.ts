/** What `eligian_inspect`, `eligian dev` and the page say to each other (spec 062 phase 5). */
import type { AgentRequest } from '@eligian/devtools/agent';

/** The tool's request; the server passes it to the page with an `id`. */
export type InspectRequest =
  | {
      readonly request: AgentRequest;
      /** Ask about each element that matches */
      readonly selector?: string;
    }
  /** Load the page again and record from its first operation */
  | { readonly reload: true };

export type InspectMessage = InspectRequest & { readonly id: string };

/** The page's answer. */
export interface InspectAnswer {
  readonly id: string;
  /** False in a background tab or a covered window */
  readonly visible: boolean;
  /** The agent's answers: one, or one per element. Null where it has none */
  readonly texts: readonly (string | null)[];
  readonly error?: string;
}

/** The most elements that are asked about */
export const MAX_ELEMENTS = 10;
