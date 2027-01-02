import type { Element } from '../html/markup.js';

/** The attributes that make an element a control of its own when both are there */
export const ROLE_AND_TAB_STOP = ['role', 'tabindex'] as const;

const NATIVE: ReadonlySet<string> = new Set(['button', 'select', 'textarea', 'summary']);

/** Whether the keyboard reaches the element and a screen reader says what it is */
export function isOperable({ name, attribs }: Element): boolean {
  if (NATIVE.has(name)) return true;
  if (name === 'a' || name === 'area') return 'href' in attribs;
  if (name === 'input') return attribs.type?.toLowerCase() !== 'hidden';
  if (name === 'audio' || name === 'video') return 'controls' in attribs;
  if ('contenteditable' in attribs) return attribs.contenteditable.toLowerCase() !== 'false';
  return Boolean(attribs.role?.trim()) && Number.parseInt(attribs.tabindex, 10) >= 0;
}
