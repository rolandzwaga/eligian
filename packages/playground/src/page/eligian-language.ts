/**
 * Eligian for CodeMirror: the colours come from the grammar of the VS Code extension, read by the
 * same rules as the code on the website (website/highlight.mjs).
 */
import { HighlightStyle, StreamLanguage, type StringStream } from '@codemirror/language';
import { tags } from '@lezer/highlight';
import { classFrom, rulesOf } from '../../../../website/highlight.mjs';
import grammar from '../../../language/syntaxes/eligian.tmLanguage.json';

interface Rule {
  readonly name?: string;
  readonly end?: string;
  readonly captures?: Readonly<Record<string, { readonly name: string }>>;
  readonly inner: readonly Rule[];
  readonly start: RegExp;
}

interface State {
  /** The comment or string that is not closed yet */
  open: Rule | undefined;
  /** The rest of a match with several scopes: where each ends, and its scope */
  parts: Array<readonly [end: number, scope: string | undefined]>;
  /** How many brackets are open, for the indentation */
  depth: number;
}

const rules: readonly Rule[] = rulesOf(grammar);

/** The scopes of the grammar as the names of CodeMirror's tags */
const tagOf: (scope: string) => string | undefined = classFrom([
  ['comment', 'comment'],
  ['string', 'string'],
  ['constant.numeric', 'number'],
  ['keyword.other.unit', 'number'],
  ['constant.language', 'atom'],
  ['storage', 'atom'],
  ['variable.language', 'atom'],
  ['keyword.control', 'keyword'],
  ['entity.name.function', 'macroName'],
  ['variable.other.constant', 'typeName'],
  ['variable', 'variableName'],
]);
const token = (scope: string | undefined) => (scope ? (tagOf(scope) ?? null) : null);

/** On the whole line: the rules look at what is before the position too */
function match(regex: RegExp, stream: StringStream): RegExpExecArray | null {
  regex.lastIndex = stream.pos;
  return regex.exec(stream.string);
}

/** Goes on in a string or comment, to its end or that of the line */
function readOpen(rule: Rule, stream: StringStream, state: State): string | null {
  const end = new RegExp(rule.end ?? '$', 'my');
  while (!stream.eol()) {
    const escape = rule.inner.map(({ start }) => match(start, stream)?.[0]).find(Boolean);
    const closing = escape ? null : match(end, stream);
    stream.pos += (escape ?? closing?.[0])?.length || (closing ? 0 : 1);
    if (closing) {
      state.open = undefined;
      break;
    }
  }
  // `//` ends with its line
  if (stream.eol() && rule.end === '(?=$)') state.open = undefined;
  return token(rule.name);
}

function read(stream: StringStream, state: State): string | null {
  const part = state.parts.shift();
  if (part) {
    stream.pos = part[0];
    return token(part[1]);
  }
  if (state.open) return readOpen(state.open, stream, state);
  for (const rule of rules) {
    const found = match(rule.start, stream);
    if (!found?.[0]) continue;
    if (rule.end) {
      stream.pos += found[0].length;
      state.open = rule;
      return readOpen(rule, stream, state);
    }
    if (rule.captures) {
      let end = stream.pos;
      state.parts = found
        .slice(1)
        .map((group, i) => [(end += group?.length ?? 0), rule.captures?.[i + 1]?.name] as const)
        .filter(([to], i, all) => to > (all[i - 1]?.[0] ?? stream.pos));
      return read(stream, state);
    }
    stream.pos += found[0].length;
    if (/^[([{]$/.test(found[0])) state.depth += 1;
    if (/^[)\]}]$/.test(found[0])) state.depth = Math.max(0, state.depth - 1);
    return token(rule.name);
  }
  stream.next();
  return null;
}

export const eligianLanguage = StreamLanguage.define<State>({
  name: 'eligian',
  startState: () => ({ open: undefined, parts: [], depth: 0 }),
  copyState: ({ open, parts, depth }) => ({ open, parts: [...parts], depth }),
  token: read,
  indent: ({ depth }, after, { unit }) =>
    Math.max(0, /^\s*[)\]}]/.test(after) ? depth - 1 : depth) * unit,
  languageData: {
    commentTokens: { line: '//', block: { open: '/*', close: '*/' } },
    indentOnInput: /^\s*[)\]}]$/,
  },
});

/** The dark colours of VS Code, which the code on the website has too (website/styles.css) */
export const colours = HighlightStyle.define([
  // A little lighter than in VS Code: it has to be readable on the current line too
  { tag: tags.comment, color: '#7cae66' },
  { tag: [tags.string, tags.attributeValue], color: '#ce9178' },
  { tag: [tags.number, tags.unit, tags.color], color: '#b5cea8' },
  { tag: [tags.atom, tags.tagName, tags.bool, tags.className], color: '#569cd6' },
  { tag: [tags.keyword, tags.definitionKeyword], color: '#c586c0' },
  { tag: tags.macroName, color: '#dcdcaa' },
  { tag: tags.typeName, color: '#4fc1ff' },
  { tag: [tags.variableName, tags.propertyName, tags.attributeName], color: '#9cdcfe' },
]);
