/** What the page and the frame with the presentation (page/frame.ts) say to each other */

import type { HostPayload } from '../../extension/media/host-registrations.js';
import type { EngineErrorInfo } from '../../language/src/compiler/eligian-map.js';
import type { RelayedMessage } from '../../shared-utils/src/message-relay.js';
import type { Compiled } from './protocol.js';

export type ToFrame =
  /** A new version of the program, with its stylesheets */
  | {
      readonly type: 'show';
      readonly compiled: Compiled;
      readonly css: readonly string[];
      readonly host?: HostPayload;
    }
  /** What the other presentation sent */
  | { readonly type: 'relay'; readonly message: RelayedMessage }
  /** Only the stylesheets changed: the presentation goes on */
  | { readonly type: 'css'; readonly css: readonly string[] }
  | { readonly type: 'play' }
  | { readonly type: 'pause' }
  | { readonly type: 'seek'; readonly position: number }
  | { readonly type: 'timeline'; readonly uri: string }
  | { readonly type: 'language'; readonly code: string };

/** What moves the timeline: the clock, or what the visitor does in the presentation */
export type MovedBy = 'clock' | 'scroll' | 'keys';

export type FromFrame =
  /** The frame is loaded and listens */
  | { readonly type: 'ready' }
  | {
      readonly type: 'state';
      readonly position: number;
      readonly duration?: number;
      readonly playing: boolean;
      readonly timeline: string;
      readonly movedBy: MovedBy;
    }
  /** For the other presentation */
  | { readonly type: 'relay'; readonly message: RelayedMessage }
  /** Without `actionId`, an operation of the init block, or no operation at all */
  | ({ readonly type: 'error'; readonly message: string } & Partial<EngineErrorInfo>);
