/** Reads LANGUAGE_SPEC.md for the specs that check what it says. */
import * as fs from 'node:fs';
import * as path from 'node:path';

export const SPEC = fs
  .readFileSync(path.resolve(__dirname, '../../../../LANGUAGE_SPEC.md'), 'utf8')
  .replace(/\r\n?/g, '\n');

export interface Fence {
  readonly lang: string;
  readonly body: string;
  /** The last non-blank line before the opening fence. */
  readonly before: string;
}

/** The fenced code blocks of `text`, in order. */
export function fencesOf(text: string): Fence[] {
  const lines = text.split('\n');
  const fences: Fence[] = [];
  let open: { lang: string; before: string; body: string[] } | undefined;
  let lastNonBlank = '';
  for (const line of lines) {
    if (open) {
      if (/^```\s*$/.test(line)) {
        fences.push({ lang: open.lang, body: open.body.join('\n'), before: open.before });
        open = undefined;
      } else {
        open.body.push(line);
      }
      continue;
    }
    const opening = /^```(\S*)\s*$/.exec(line);
    if (opening) {
      open = { lang: opening[1], before: lastNonBlank, body: [] };
      continue;
    }
    if (line.trim() !== '') lastNonBlank = line.trim();
  }
  return fences;
}

/**
 * The section from the line that starts with `headingPrefix` to the next heading of the same or a
 * higher level (lines inside code fences are not headings). Throws when the heading is missing.
 */
export function sectionOf(spec: string, headingPrefix: string): string {
  const lines = spec.split('\n');
  const start = lines.findIndex(line => line.startsWith(headingPrefix));
  if (start < 0) throw new Error(`LANGUAGE_SPEC.md has no heading "${headingPrefix}"`);
  const level = /^#+/.exec(headingPrefix)![0].length;
  const heading = new RegExp(`^#{1,${level}} `);
  let inFence = false;
  let end = lines.length;
  for (let i = start + 1; i < lines.length; i++) {
    if (/^```/.test(lines[i])) inFence = !inFence;
    else if (!inFence && heading.test(lines[i])) {
      end = i;
      break;
    }
  }
  return lines.slice(start, end).join('\n');
}

/** The `eligian` blocks of a section, without the `**Syntax**:` ones. */
export function eligianBlocks(section: string): string[] {
  return fencesOf(section)
    .filter(fence => fence.lang === 'eligian' && fence.before !== '**Syntax**:')
    .map(fence => fence.body);
}

export const isProgram = (block: string): boolean => /^timeline\s+"/m.test(block);

/** The lines of `text` from the one starting with `lead` up to the next blank line. */
export function paragraphOf(text: string, lead: string): string {
  const lines = text.split('\n');
  const start = lines.findIndex(line => line.startsWith(lead));
  if (start < 0) throw new Error(`no paragraph starting "${lead}"`);
  const rest = lines.slice(start);
  const blank = rest.findIndex(line => line.trim() === '');
  return (blank < 0 ? rest : rest.slice(0, blank)).join('\n');
}

export const lineStarting = (text: string, lead: string): string | undefined =>
  text.split('\n').find(line => line.startsWith(lead));
