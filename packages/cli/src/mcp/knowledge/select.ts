/**
 * What `eligian_docs` returns of the docs: the entry an id means, one section of a chunk, and a
 * body without the compiled JSON of its examples.
 */
import type { IndexEntry } from './types.js';

/** A chunk, or one `##` section of it. */
export interface Selection {
  readonly entry: IndexEntry;
  /** The heading as it is in the chunk */
  readonly section?: string;
}

/** `Keyboard deck`, `keyboard-deck` and `KEYBOARD DECK` are the same heading. */
const slug = (text: string): string =>
  text
    .toLowerCase()
    .replace(/[^a-z0-9]+/g, '-')
    .replace(/^-|-$/g, '');

const FENCE = /^(`{3,})/;

/** The `##` headings of a body with their first and last line, outside fenced blocks. */
function sections(lines: readonly string[]): { heading: string; start: number; end: number }[] {
  const found: { heading: string; start: number; end: number }[] = [];
  let fence: string | undefined;
  lines.forEach((line, index) => {
    const marks = FENCE.exec(line)?.[1];
    if (marks !== undefined) {
      if (fence === undefined) fence = marks;
      else if (marks.length >= fence.length) fence = undefined;
      return;
    }
    if (fence !== undefined || !line.startsWith('## ')) return;
    const last = found[found.length - 1];
    if (last) last.end = index;
    found.push({ heading: line.slice(3).trim(), start: index, end: lines.length });
  });
  return found;
}

/** The text of one section with its heading. */
export function sectionOf(body: string, heading: string): string | undefined {
  const lines = body.split('\n');
  const found = sections(lines).find(section => section.heading === heading);
  return found && lines.slice(found.start, found.end).join('\n').trim();
}

/**
 * The entry (and section) an id means: an id of the index, `<id>#<heading>`, or the bare name of
 * an operation, example, starter or controller, as the AGENTS.md block lists them.
 */
export function resolveId(
  id: string,
  index: readonly IndexEntry[],
  body: (id: string) => string | undefined
): Selection | undefined {
  const at = id.indexOf('#');
  const wanted = at === -1 ? id : id.slice(0, at);
  const heading = (entry: IndexEntry, text: string): string | undefined =>
    sections((body(entry.id) ?? '').split('\n')).find(
      section => slug(section.heading) === slug(text)
    )?.heading;

  const exact = index.find(entry => entry.id === wanted);
  const named = exact ? [exact] : index.filter(entry => entry.id.split('/')[1] === wanted);
  const [entry] = named;
  if (entry !== undefined && named.length === 1) {
    if (at === -1) return { entry };
    const section = heading(entry, id.slice(at + 1));
    return section === undefined ? undefined : { entry, section };
  }
  if (at !== -1 || !wanted.endsWith('Controller')) return undefined;
  const controllers = index.find(candidate => candidate.id === 'controllers');
  const section = controllers && heading(controllers, wanted);
  return controllers && section !== undefined ? { entry: controllers, section } : undefined;
}

const COMPILED = /\n*^(`{3,})json compiled\n[\s\S]*?\n\1$/gm;

/** The body without the compiled JSON the generator puts after each example. */
export const withoutCompiled = (body: string): string => body.replace(COMPILED, '');
