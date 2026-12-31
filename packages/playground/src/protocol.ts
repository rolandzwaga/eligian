/**
 * What the page and the worker say to each other beside the language server protocol. Every message
 * has `playground`, which none of the protocol's has.
 */
import type { compileWithMap } from '@eligian/language';
import type { Effect } from 'effect';
import type { HostPayload } from '../../extension/media/host-registrations.js';
import type { FileContent } from './node/files.js';

/** What the compiler gives: the configuration, where its parts come from, and the shaders */
export type Compiled = Effect.Success<ReturnType<typeof compileWithMap>>;

/** Why the host module of a program cannot run */
export interface HostProblem {
  readonly message: string;
  readonly path: string;
  /** From 0 */
  readonly position?: { readonly line: number; readonly character: number };
}

export type ToWorker =
  /** Before the language server hears of a change, so that it reads the new content */
  | {
      readonly playground: 'files';
      readonly set?: Readonly<Record<string, FileContent>>;
      readonly remove?: readonly string[];
    }
  /**
   * Compiles the program at a path, from the files. With `media`, the address of the folder with the
   * pictures, sound and films, what comes back is ready for the frame.
   */
  | {
      readonly playground: 'compile';
      readonly id: number;
      readonly path: string;
      readonly media?: string;
    };

export type FromWorker = {
  readonly playground: 'compiled';
  readonly id: number;
  /** Absent when the program has errors; the language server reports those with their places */
  readonly compiled?: Compiled;
  /** With `media`: the text of each stylesheet */
  readonly css?: readonly string[];
  /** With `media`: the module that the program names under `extensions`, as code */
  readonly host?: HostPayload;
  readonly hostProblem?: HostProblem;
  readonly error?: string;
};
