/**
 * The addresses in a stylesheet: every `url(…)`, the string of an `@import` and those of an
 * `image-set(…)`. Read as a browser
 * does: a quoted address runs to its own closing quote, a backslash escapes, and comments and other
 * strings are skipped. The class check, the bundler and the preview use it.
 */

export interface CssAddress {
  /** The address, without quotes and escapes */
  readonly address: string;
  /** Where it is written: what is between the parentheses of `url(…)`, or the string itself */
  readonly start: number;
  readonly end: number;
  /** Where what holds it ends: behind the `)` of `url(…)`, or the same as `end` */
  readonly after: number;
}

const SPACE = /[ \t\r\n\f]*/y;
const COMMENTS_AND_SPACE = /(?:[ \t\r\n\f]+|\/\*[\s\S]*?(?:\*\/|$))*/y;
/** An unquoted address; with a quote, a `(` or a space in it a browser does not read it */
const UNQUOTED = /(?:\\[0-9a-f]{1,6}[ \t\r\n\f]?|\\[\s\S]|[^\\"'()\s]+)*/iy;
/** The rest of a `url(…)` that is not an address, up to its `)` */
const REMNANT = /(?:\\[\s\S]|[^\\)]+)*\)?/y;
const URL_OPEN = /url\(/iy;
const IMPORT = /@import(?![\w-])/iy;
const IMAGE_SET = /^(?:-webkit-)?image-set$/i;
const NAME = /(?:\\[\s\S]|[\w-]+|[^\0-\x7f]+)+/y;

/** The end of what `pattern` (sticky) matches at `at`; `at` itself when it does not match */
function skip(pattern: RegExp, css: string, at: number): number {
  pattern.lastIndex = at;
  return pattern.test(css) ? pattern.lastIndex : at;
}

const unescaped = (text: string): string =>
  text.replace(
    /\\(?:([0-9a-f]{1,6})(?:\r\n|[ \t\r\n\f])?|(\r\n|[\n\r\f])|([\s\S]))/gi,
    (_all, hex: string | undefined, _newline, character: string | undefined) => {
      if (hex === undefined) return character ?? '';
      const code = Number.parseInt(hex, 16);
      return code === 0 || code > 0x10ffff ? '\uFFFD' : String.fromCodePoint(code);
    }
  );

/** The end of the string at `at`, and whether it is closed: a line end ends it too */
function stringEnd(css: string, at: number): { readonly end: number; readonly closed: boolean } {
  let end = at + 1;
  while (end < css.length && css[end] !== css[at] && !/[\n\r\f]/.test(css[end])) {
    end += css[end] === '\\' ? (css.startsWith('\r\n', end + 1) ? 3 : 2) : 1;
  }
  return css[end] === css[at] ? { end: end + 1, closed: true } : { end, closed: false };
}

const isQuote = (character: string | undefined): boolean => character === '"' || character === "'";

/** The string at `at` as an address */
function quoted(css: string, at: number): CssAddress | undefined {
  const { end, closed } = stringEnd(css, at);
  return closed
    ? { address: unescaped(css.slice(at + 1, end - 1)).trim(), start: at, end, after: end }
    : undefined;
}

/** The `url(…)` whose content starts at `start`; only its end when it is not an address */
function urlAt(
  css: string,
  start: number
): { readonly after: number; readonly target?: CssAddress } {
  const at = skip(SPACE, css, start);
  if (isQuote(css[at])) {
    const string = quoted(css, at);
    if (!string) return { after: stringEnd(css, at).end };
    // What may follow the string, such as `crossorigin(…)`, stays as it is
    const close = skip(COMMENTS_AND_SPACE, css, string.end);
    const target =
      css[close] === ')'
        ? { ...string, start, end: close, after: close + 1 }
        : { ...string, start };
    return { after: target.after, target };
  }
  const contentEnd = skip(UNQUOTED, css, at);
  const close = skip(SPACE, css, contentEnd);
  if (css[close] !== ')') return { after: skip(REMNANT, css, contentEnd) };
  const after = close + 1;
  const address = unescaped(css.slice(at, contentEnd));
  return { after, target: { address, start, end: close, after } };
}

/** The target of an `@import`, whose parameters (`"a.css" screen`) start at `at` in `css` */
export function readImportTarget(css: string, at = 0): CssAddress | undefined {
  const start = skip(COMMENTS_AND_SPACE, css, at);
  if (isQuote(css[start])) return quoted(css, start);
  const content = skip(URL_OPEN, css, start);
  return content === start ? undefined : urlAt(css, content).target;
}

/** Every address in a stylesheet, or a part of one, in order. */
export function cssAddresses(css: string): CssAddress[] {
  const found: CssAddress[] = [];
  /** For every open parenthesis: whether it is that of an `image-set(` */
  const open: boolean[] = [];
  let at = 0;
  while (at < css.length) {
    if (css.startsWith('/*', at)) {
      at = skip(COMMENTS_AND_SPACE, css, at);
      continue;
    }
    if (isQuote(css[at])) {
      const picture = open[open.length - 1] ? quoted(css, at) : undefined;
      if (picture) found.push(picture);
      at = stringEnd(css, at).end;
      continue;
    }
    if (/[{};]/.test(css[at])) open.length = 0;
    else if (css[at] === ')') open.pop();
    const params = skip(IMPORT, css, at);
    const content = params === at ? skip(URL_OPEN, css, at) : at;
    if (params > at) {
      const target = readImportTarget(css, params);
      if (target) found.push(target);
      at = target?.after ?? params;
    } else if (content > at) {
      const { target, after } = urlAt(css, content);
      if (target) found.push(target);
      at = after;
    } else {
      // A whole name at once: `my-url(` is another function
      const end = skip(NAME, css, at);
      if (css[end] === '(') {
        open.push(IMAGE_SET.test(css.slice(at, end)));
        at = end + 1;
      } else {
        at = Math.max(end, at + 1);
      }
    }
  }
  return found;
}

const asString = (address: string): string =>
  `'${address.replace(/[\\']/g, '\\$&').replace(/[\n\r\f]/g, c => `\\${c.charCodeAt(0).toString(16)} `)}'`;

/** The stylesheet with other addresses; one that `rewrite` gives nothing for stays as written. */
export function rewriteCssAddresses(
  css: string,
  rewrite: (address: string) => string | undefined
): string {
  let out = '';
  let done = 0;
  for (const { address, start, end } of cssAddresses(css)) {
    const replacement = rewrite(address);
    if (replacement === undefined) continue;
    out += css.slice(done, start) + asString(replacement);
    done = end;
  }
  return out + css.slice(done);
}
