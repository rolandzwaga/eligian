/** What the page and the frame with the presentation (frame.ts) say to each other */
import type { Compiled } from './protocol.js';

export type ToFrame =
  /** A new version of the program, with the text of its stylesheets */
  | { readonly type: 'show'; readonly compiled: Compiled; readonly css: string }
  /** Only the stylesheets changed: the presentation goes on */
  | { readonly type: 'css'; readonly css: string }
  | { readonly type: 'play' }
  | { readonly type: 'pause' }
  | { readonly type: 'seek'; readonly position: number };

export type FromFrame =
  /** The frame is loaded and listens */
  | { readonly type: 'ready' }
  | {
      readonly type: 'state';
      readonly position: number;
      readonly duration?: number;
      readonly playing: boolean;
    }
  | { readonly type: 'error'; readonly message: string };
