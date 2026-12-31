/**
 * What the speaker view and the stage tell each other. The channel is their own, so no message of
 * a program can be on it (those are on channels that start with `eligius:`).
 */

/** Where the stage is. It leads: the speaker view shows this and nothing it assumed itself. */
export interface StageState {
  readonly type: 'stage';
  /** Differs for every page load */
  readonly stage: string;
  /** Of the speaker data that belongs to this build */
  readonly version: string;
  readonly timeline: string;
  readonly position: number;
  readonly duration?: number;
  readonly playing: boolean;
  /** At its end; `position` is its duration then */
  readonly ended: boolean;
  /** A hidden page gets no frames, so its timeline stands still */
  readonly visible: boolean;
  /** The last request that was carried out, or failed with `problem` */
  readonly handled?: string;
  readonly problem?: 'needs-click' | 'failed';
}

export type SpeakerAction =
  | { readonly do: 'play' }
  | { readonly do: 'pause' }
  | { readonly do: 'go'; readonly timeline: string; readonly position: number };

export type SpeakerMessage =
  | { readonly type: 'ask' }
  | {
      readonly type: 'request';
      readonly id: string;
      readonly stage: string;
      readonly action: SpeakerAction;
    };

/** Two presentations on one site have a channel each: that of their directory. */
export function speakerChannelName(address: string): string {
  return `eligian-speaker:${new URL('.', address).pathname}`;
}

export const randomId = (): string =>
  Array.from(crypto.getRandomValues(new Uint32Array(3)), part => part.toString(36)).join('-');
