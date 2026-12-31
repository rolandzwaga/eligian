/**
 * What the page and the worker say to each other beside the language server protocol. Every message
 * has `playground`, which none of the protocol's has.
 */
import type { compileWithMap } from '@eligian/language';
import type { Effect } from 'effect';
import type { FileContent } from './node/files.js';

/** What the compiler gives: the configuration, where its parts come from, and the shaders */
export type Compiled = Effect.Success<ReturnType<typeof compileWithMap>>;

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
  readonly error?: string;
};
