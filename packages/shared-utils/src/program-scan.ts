/**
 * What can be read from the text of an `.eligian` file without the parser: for tools that do not
 * load the compiler, or that read a source which need not parse. Where there is a parsed document,
 * use that.
 *
 * Imported as `@eligian/shared-utils/program-scan`; it depends on nothing.
 */

/** What the text scan reads from a program. */
export interface ProgramScan {
  readonly library: boolean;
  readonly timelines: readonly string[];
  readonly languages: readonly string[];
  readonly extensions: boolean;
  /** The path of the `layout` import, as written */
  readonly layout: string | undefined;
  /** Whether it has an interaction: `on click "#next" …`, `on key "ArrowRight" …` */
  readonly interactions: boolean;
}

export interface Token {
  readonly kind: 'word' | 'string' | 'punct';
  /** Of a string: its value */
  readonly text: string;
  /** The offsets in the source, of a string with its quotes */
  readonly start: number;
  readonly end: number;
}

/** Langium's `ValueConverter.convertString` escapes (the grammar's STRING has no converter of its own). */
const ESCAPES: Readonly<Record<string, string>> = {
  b: '\b',
  f: '\f',
  n: '\n',
  r: '\r',
  t: '\t',
  v: '\v',
  '0': '\0',
};

const isDigit = (c: string): boolean => c >= '0' && c <= '9';
const isIdStart = (c: string): boolean => /[A-Za-z_]/.test(c);
const isIdPart = (c: string): boolean => /\w/.test(c);

/**
 * The grammar's tokens (`eligian.langium` terminals): `//` to the end of the line and `/* … *\/`
 * are hidden, strings are `"…"` or `'…'` with `\` escapes (they may span lines), words are IDs,
 * keywords and numbers; anything else is one punctuation character. An unterminated string or
 * block comment ends the token list with what was read.
 */
export const tokenize = (source: string): Token[] => readTokens(source).tokens;

/** The tokens, and where the reading stopped: the end, or an unterminated string or comment. */
function readTokens(source: string): { readonly tokens: Token[]; readonly end: number } {
  const tokens: Token[] = [];
  const n = source.length;
  let i = 0;
  while (i < n) {
    const c = source.charAt(i);
    const next = source.charAt(i + 1);
    if (c === '/' && next === '/') {
      while (i < n && source.charAt(i) !== '\n' && source.charAt(i) !== '\r') i++;
    } else if (c === '/' && next === '*') {
      const end = source.indexOf('*/', i + 2);
      if (end < 0) return { tokens, end: i };
      i = end + 2;
    } else if (c === '"' || c === "'") {
      let text = '';
      let j = i + 1;
      while (j < n && source.charAt(j) !== c) {
        const ch = source.charAt(j);
        if (ch === '\\') {
          j++;
          if (j >= n) return { tokens, end: i };
          const escaped = source.charAt(j);
          text += ESCAPES[escaped] ?? escaped;
        } else {
          text += ch;
        }
        j++;
      }
      if (j >= n) return { tokens, end: i };
      tokens.push({ kind: 'string', text, start: i, end: j + 1 });
      i = j + 1;
    } else if (isDigit(c)) {
      const start = i;
      while (i < n && isDigit(source.charAt(i))) i++;
      if (source.charAt(i) === '.' && isDigit(source.charAt(i + 1))) {
        i++;
        while (i < n && isDigit(source.charAt(i))) i++;
      }
      tokens.push({ kind: 'word', text: '', start, end: i });
    } else if (isIdStart(c)) {
      const start = i;
      while (i < n && isIdPart(source.charAt(i))) i++;
      tokens.push({ kind: 'word', text: source.slice(start, i), start, end: i });
    } else if (/\s/.test(c)) {
      i++;
    } else {
      tokens.push({ kind: 'punct', text: c, start: i, end: i + 1 });
      i++;
    }
  }
  return { tokens, end: i };
}

const isWord = (token: Token | undefined, text: string): boolean =>
  token?.kind === 'word' && token.text === text;
const isPunct = (token: Token | undefined, text: string): boolean =>
  token?.kind === 'punct' && token.text === text;

/**
 * `source` with its comments as spaces: every offset and line stays. What follows an unterminated
 * string or comment stays as it is.
 */
export function blankComments(source: string): string {
  const { tokens, end } = readTokens(source);
  // Between two tokens there are only comments and white space
  const gap = (from: number, to: number) => source.slice(from, to).replace(/\S/g, ' ');
  const parts = tokens.map(
    (token, index) =>
      gap(tokens[index - 1]?.end ?? 0, token.start) + source.slice(token.start, token.end)
  );
  return parts.join('') + gap(tokens[tokens.length - 1]?.end ?? 0, end) + source.slice(end);
}

/** The strings that come right after the word `keyword`: `timeline "…"`, `locales "…"`. */
export function stringsAfter(source: string, keyword: string): Token[] {
  const tokens = tokenize(source);
  return tokens.filter(
    (token, index) => token.kind === 'string' && isWord(tokens[index - 1], keyword)
  );
}

/** Where `timeline "<name>"` is in a source, from the keyword to the end of the name. */
export function timelineHeader(
  source: string,
  name: string
): { readonly start: number; readonly end: number } | undefined {
  const tokens = tokenize(source);
  const index = tokens.findIndex(
    (token, at) =>
      token.kind === 'string' && token.text === name && isWord(tokens[at - 1], 'timeline')
  );
  return index < 0 ? undefined : { start: tokens[index - 1]!.start, end: tokens[index]!.end };
}

/**
 * Spec 059 FR-002: a string-aware, comment-aware text scan; pure, synchronous, never throws.
 *
 * The first token decides `library` (the parser's choice between `Library` and `Program`); a
 * `languages { … }` block as the first token gives each entry's code (an entry is `*`? code
 * label); `timeline` followed by a string records the name and `extensions` followed by a string
 * records the block. Neither is checked for nesting: the parser's error recovery resynchronises on
 * the `timeline` keyword after an unclosed block, and so does the scan (a property named
 * `timeline` is followed by `:`, never by a string).
 */
export function scanProgram(source: string): ProgramScan {
  const tokens = tokenize(source);
  const library = isWord(tokens[0], 'library');
  const timelines: string[] = [];
  const languages: string[] = [];
  let extensions = false;
  let interactions = false;
  let layout: string | undefined;
  let i = 0;
  if (!library && isWord(tokens[0], 'languages') && isPunct(tokens[1], '{')) {
    let strings = 0;
    for (i = 2; i < tokens.length && !isPunct(tokens[i], '}'); i++) {
      const entry = tokens[i]!;
      if (entry.kind !== 'string') continue;
      if (strings % 2 === 0) languages.push(entry.text);
      strings++;
    }
    i++;
  }
  for (; i < tokens.length; i++) {
    const token = tokens[i]!;
    if (token.kind !== 'word') continue;
    const name = tokens[i + 1];
    if (name?.kind !== 'string') continue;
    if (token.text === 'timeline') timelines.push(name.text);
    else if (token.text === 'extensions') extensions = true;
    else if (token.text === 'layout') layout ??= name.text;
    else if (isWord(tokens[i - 1], 'on') && token.text !== 'event') interactions = true;
  }
  return { library, timelines, languages, extensions, layout, interactions };
}
