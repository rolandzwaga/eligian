/**
 * Plays a scroll timeline (`using scroll`) in the preview.
 *
 * The position of a scroll timeline is the scroll offset of its container, so
 * starting the engine only makes it listen: nothing moves until something
 * scrolls. The preview's Play button scrolls the container in real time, one
 * second of the timeline per second.
 */

export interface ScrollPlayerOptions {
  /** The current timeline's scroll container; undefined when it is not a scroll timeline */
  readonly container: () => Element | null | undefined;
  /** The current timeline's duration in seconds */
  readonly duration: () => number | undefined;
  /** Whether the current timeline starts over at its end (the engine scrolls it back) */
  readonly loops: () => boolean;
}

export interface ScrollPlayer {
  /** Scroll on from the current offset. Does nothing without a container that can scroll. */
  play(): void;
  stop(): void;
  readonly playing: boolean;
}

export function createScrollPlayer(options: ScrollPlayerOptions): ScrollPlayer {
  let frame = 0;

  const stop = (): void => {
    cancelAnimationFrame(frame);
    frame = 0;
  };

  const play = (): void => {
    if (frame !== 0) return;
    const element = options.container();
    const duration = options.duration();
    if (!element || !duration) return;
    const length = () => element.scrollHeight - element.clientHeight;
    if (length() <= 0) return;

    const positionNow = () => (element.scrollTop / length()) * duration;
    // Within 1px of the bottom is the end (as in Eligius): play again from the start
    let position = length() - element.scrollTop < 1 ? 0 : positionNow();
    let lastTop = element.scrollTop;
    let lastTime = performance.now();

    const step = (time: number): void => {
      frame = 0;
      if (length() <= 0) return;
      // Somebody else scrolled (a seek, a loop reset): go on from there
      if (Math.abs(element.scrollTop - lastTop) > 1) position = positionNow();
      position = Math.min(position + Math.max(0, time - lastTime) / 1000, duration);
      lastTime = time;
      element.scrollTo({ top: (position / duration) * length(), behavior: 'instant' });
      lastTop = element.scrollTop;
      if (position < duration || options.loops()) frame = requestAnimationFrame(step);
    };
    frame = requestAnimationFrame(step);
  };

  return {
    play,
    stop,
    get playing() {
      return frame !== 0;
    },
  };
}
