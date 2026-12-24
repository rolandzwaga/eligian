/** Keyboard timelines (`using keyboard`) in the preview: the arrow keys move them, not the clock. */

interface TimelineLike {
  readonly uri: string;
  readonly positionSource?: { readonly systemName?: string };
}

/** Whether the timeline `uri` is driven by the arrow keys. */
export function isKeyboardTimeline(
  timelines: readonly TimelineLike[] | undefined,
  uri: string
): boolean {
  return (
    timelines?.find(timeline => timeline.uri === uri)?.positionSource?.systemName ===
    'KeyboardStepSource'
  );
}
