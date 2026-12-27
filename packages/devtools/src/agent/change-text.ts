/** What changed in an element, as a short text. */
import { preview } from './preview.js';

/** The most classes or style properties of one change */
const MAX_PARTS = 12;

const join = (parts: readonly string[]) =>
  parts.length > MAX_PARTS
    ? `${parts.slice(0, MAX_PARTS).join(', ')}, and ${parts.length - MAX_PARTS} more`
    : parts.join(', ');

const cut = (text: string) => (text.length > 120 ? `${text.slice(0, 120)}…` : text);

export const classesOf = (value: string | null) =>
  new Set((value ?? '').split(/\s+/).filter(Boolean));

function changedClasses(from: string | null, to: string | null): string[] {
  const before = classesOf(from);
  const after = classesOf(to);
  return [
    ...[...after].filter(name => !before.has(name)).map(name => `+${cut(name)}`),
    ...[...before].filter(name => !after.has(name)).map(name => `−${cut(name)}`),
  ];
}

/** What ends a part in which a `;` does not end the declaration, by what starts it */
const CLOSING: Readonly<Record<string, string>> = { '"': '"', "'": "'", '(': ')' };

/** Reads the text once: the page decides how long a style is. */
function declarationsOf(style: string): string[] {
  const declarations: string[] = [];
  let start = 0;
  let closing: string | undefined;
  for (let i = 0; i < style.length; i++) {
    const char = style[i];
    if (closing !== undefined) {
      if (char === closing) closing = undefined;
    } else if (char === ';') {
      declarations.push(style.slice(start, i));
      start = i + 1;
    } else {
      closing = CLOSING[char];
    }
  }
  declarations.push(style.slice(start));
  return declarations;
}

const styleOf = (value: string | null) =>
  new Map(
    declarationsOf(value ?? '').flatMap(declaration => {
      const colon = declaration.indexOf(':');
      const name = declaration.slice(0, colon).trim();
      return colon < 0 || name === '' ? [] : [[name, declaration.slice(colon + 1).trim()] as const];
    })
  );

function changedStyle(from: string | null, to: string | null): string[] {
  const before = styleOf(from);
  const after = styleOf(to);
  const names = [...new Set([...before.keys(), ...after.keys()])];
  return names
    .filter(name => before.get(name) !== after.get(name))
    .map(name => {
      const old = before.get(name);
      const current = after.get(name);
      if (current === undefined) return `${name} removed (was ${cut(old ?? '')})`;
      return old === undefined
        ? `${name}: ${cut(current)}`
        : `${name}: ${cut(old)} → ${cut(current)}`;
    });
}

export function changedAttribute(name: string, from: string | null, to: string | null): string {
  if (from === to) return 'the same again';
  if (name === 'class' || name === 'style') {
    const parts = name === 'class' ? changedClasses(from, to) : changedStyle(from, to);
    return parts.length > 0 ? join(parts) : 'the same again';
  }
  if (to === null) return `removed (was ${preview(from)})`;
  return from === null ? preview(to) : `${preview(from)} → ${preview(to)}`;
}

export function changedContent(change: {
  readonly added: readonly string[];
  readonly removed: readonly string[];
  readonly nodes: number;
}): string {
  const { added, removed, nodes } = change;
  const rest = nodes - added.length - removed.length;
  const named = [...added.map(name => `+${name}`), ...removed.map(name => `−${name}`)].join(', ');
  return rest > 0 ? `${named}, and ${rest} more` : named;
}
