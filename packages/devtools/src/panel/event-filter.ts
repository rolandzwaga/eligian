import { type LoggedEvent, TIME_EVENT } from '../protocol.js';

/**
 * Every word must occur in the event's name or topic; a word with `-` before it must not. The
 * time updates are left out unless asked for: there are ten a second.
 */
export function filterEvents(
  events: readonly LoggedEvent[],
  text: string,
  withTime: boolean
): readonly LoggedEvent[] {
  const words = text.toLowerCase().split(/\s+/).filter(Boolean);
  return events.filter(({ name, topic }) => {
    if (!withTime && name === TIME_EVENT) return false;
    const subject = `${name}:${topic ?? ''}`.toLowerCase();
    return words.every(word =>
      word.length > 1 && word.startsWith('-')
        ? !subject.includes(word.slice(1))
        : subject.includes(word)
    );
  });
}
