/**
 * Key names of `on key "<keys>"` (Eligius' KeyboardController): validation at compile time, where
 * the engine would throw in the controller's `init`, and completion. Eligius says which names are
 * keys: comma separated shortcuts, each a key optionally preceded by `+`-joined modifiers, in any
 * case, also the `KeyboardEvent.key` names of the same keys (`ArrowRight`, `Escape`, `F1`).
 */
import { findInvalidKeyName, splitShortcuts } from 'eligius/metadata';

/** The flag of a KeyboardEvent, by what a modifier is called */
const MODIFIER_FLAGS = {
  shiftKey: ['⇧', 'shift'],
  altKey: ['⌥', 'alt', 'option'],
  ctrlKey: ['⌃', 'ctrl', 'control'],
  metaKey: ['⌘', 'cmd', 'meta', 'command'],
} as const;

/** hotkeys-js modifier names (lower case). */
const MODIFIERS: ReadonlySet<string> = new Set(Object.values(MODIFIER_FLAGS).flat());

/** Keys offered by completion after `on key "`, with what they are. */
export const KEY_COMPLETIONS: ReadonlyMap<string, string> = new Map([
  ['ArrowRight', 'Right arrow'],
  ['ArrowLeft', 'Left arrow'],
  ['ArrowUp', 'Up arrow'],
  ['ArrowDown', 'Down arrow'],
  ['space', 'Space bar (also toggles playback unless a KeyboardController takes it)'],
  ['Enter', 'Enter / Return'],
  ['Escape', 'Escape'],
  ['Home', 'Home'],
  ['End', 'End'],
  ['PageUp', 'Page up'],
  ['PageDown', 'Page down'],
  ['shift+ArrowRight', 'Shift + right arrow'],
  ['shift+ArrowLeft', 'Shift + left arrow'],
]);

/**
 * The first part of `keys` the KeyboardController cannot match, or undefined
 * when every shortcut is valid. `''` stands for empty keys. A space (the
 * `KeyboardEvent.key` of the space bar) means `space`.
 */
export function invalidKeyName(keys: string): string | undefined {
  if (keys.length === 0) return '';
  if (keys.trim() === '') return undefined;
  return splitShortcuts(keys)
    .map(findInvalidKeyName)
    .find(invalid => invalid !== undefined);
}

/** What a KeyboardEvent gets */
export type KeyPress = { readonly key: string } & Partial<
  Readonly<Record<keyof typeof MODIFIER_FLAGS, boolean>>
>;

/**
 * The event of pressing one shortcut, as `ctrl+b`; undefined when it is none. The key can also be
 * any single character, or a name that only `KeyboardEvent.key` has (`AudioVolumeUp`).
 */
export function keyPressOf(shortcut: string): KeyPress | undefined {
  if ([...shortcut].length === 1) return { key: shortcut };
  const parts = shortcut.split('+');
  // The plus key itself: `ctrl++`
  const key = shortcut.endsWith('++') ? '+' : (parts.pop() ?? '');
  const modifiers = (shortcut.endsWith('++') ? parts.slice(0, -2) : parts).map(part =>
    part.trim().toLowerCase()
  );
  const isKey =
    [...key].length === 1 ||
    findInvalidKeyName(key) === undefined ||
    /^[A-Z][A-Za-z0-9]+$/.test(key);
  if (!isKey || modifiers.some(modifier => !MODIFIERS.has(modifier))) return undefined;
  const flags = Object.entries(MODIFIER_FLAGS).filter(([, names]) =>
    modifiers.some(modifier => (names as readonly string[]).includes(modifier))
  );
  return { key, ...Object.fromEntries(flags.map(([flag]) => [flag, true])) };
}
