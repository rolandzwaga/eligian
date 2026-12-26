import { type LoggedEvent, TIME_EVENT, type TracedOperation } from '../protocol.js';

/** Every word must occur in the subject; a word with `-` before it must not. */
function matcher(text: string): (subject: string) => boolean {
  const words = text.toLowerCase().split(/\s+/).filter(Boolean);
  return subject => {
    const lower = subject.toLowerCase();
    return words.every(word =>
      word.length > 1 && word.startsWith('-')
        ? !lower.includes(word.slice(1))
        : lower.includes(word)
    );
  };
}

/** By name and topic. The time updates are left out unless asked for: there are ten a second. */
export function filterEvents(
  events: readonly LoggedEvent[],
  text: string,
  withTime: boolean
): readonly LoggedEvent[] {
  const matches = matcher(text);
  return events.filter(
    ({ name, topic }) => (withTime || name !== TIME_EVENT) && matches(`${name}:${topic ?? ''}`)
  );
}

/** By operation, action, status and what the program gives the operation. */
export function filterOperations(
  operations: readonly TracedOperation[],
  text: string
): readonly TracedOperation[] {
  if (text.trim() === '') return operations;
  const matches = matcher(text);
  return operations.filter(({ name, actionName, status, values }) => {
    const own = values.filter(value => value.own).map(({ before }) => before);
    return matches([name, actionName, status, ...own].join(' '));
  });
}
