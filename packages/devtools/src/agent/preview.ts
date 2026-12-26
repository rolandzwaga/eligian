/**
 * A short, readable text for any value of the page, for the event log. It never runs page code:
 * getters are named, not read.
 */

const MAX_TEXT = 120;
/** The cause of an engine error comes after the action and the operation. */
const MAX_ERROR = 1000;
const MAX_ENTRIES = 5;

const shorten = (text: string, max = MAX_TEXT) =>
  text.length > max ? `${text.slice(0, max)}…` : text;

function describeElement(element: Element): string {
  const id = element.id ? `#${element.id}` : '';
  const classes = [...element.classList].map(name => `.${name}`).join('');
  return `<${element.tagName.toLowerCase()}${id}${classes}>`;
}

function isJQuery(value: object): value is ArrayLike<Element> {
  return 'jquery' in value && 'length' in value;
}

function entry(value: object, key: string, depth: number): string {
  const property = Object.getOwnPropertyDescriptor(value, key);
  return property && 'value' in property ? describe(property.value, depth) : '(getter)';
}

function describe(value: unknown, depth: number): string {
  if (typeof value === 'string') return JSON.stringify(shorten(value));
  if (typeof value === 'function') return `ƒ ${value.name || 'anonymous'}`;
  if (typeof value === 'bigint') return `${value}n`;
  if (typeof value !== 'object' || value === null) return String(value);
  if (value instanceof Error) return shorten(`${value.name}: ${value.message}`, MAX_ERROR);
  if (value instanceof Element) return shorten(describeElement(value));
  if (isJQuery(value)) {
    const elements = Array.from(value)
      .slice(0, MAX_ENTRIES)
      .map(item => describe(item, 0));
    return `$(${elements.join(', ')}${value.length > MAX_ENTRIES ? ', …' : ''})`;
  }
  const keys = Object.keys(value);
  const shown = keys.slice(0, MAX_ENTRIES);
  const rest = keys.length > MAX_ENTRIES ? ', …' : '';
  if (Array.isArray(value)) {
    if (depth === 0) return `Array(${value.length})`;
    return `[${shown.map(key => entry(value, key, depth - 1)).join(', ')}${rest}]`;
  }
  if (depth === 0) return '{…}';
  return `{${shown.map(key => `${key}: ${entry(value, key, depth - 1)}`).join(', ')}${rest}}`;
}

export function preview(value: unknown): string {
  try {
    return describe(value, 2);
  } catch {
    // A proxy, or an object of another realm that refuses to be read
    return '(unreadable)';
  }
}
