/**
 * What is wrong with HTML as it is written (spec 072, phase 8). A browser makes something of every
 * text, so nothing fails: it closes a tag somewhere else, or leaves an element out. Only what comes
 * out differently from what is written is reported.
 */
import { Tokenizer, type TokenizerCallbacks } from 'htmlparser2';

export interface HtmlProblem {
  readonly message: string;
  /** In the text */
  readonly start: number;
  readonly end: number;
}

const VOID: ReadonlySet<string> = new Set([
  ...['area', 'base', 'br', 'col', 'embed', 'hr', 'img', 'input', 'link', 'meta', 'param'],
  ...['source', 'track', 'wbr'],
]);

/** They may be left open: what comes after them closes them */
const CLOSES_ITSELF: ReadonlySet<string> = new Set([
  ...['li', 'dt', 'dd', 'p', 'rt', 'rp', 'optgroup', 'option', 'colgroup', 'caption', 'thead'],
  ...['tbody', 'tfoot', 'tr', 'td', 'th', 'html', 'head', 'body'],
]);

/** They close a `<p>` that is open */
const NOT_IN_P: ReadonlySet<string> = new Set([
  ...[
    'address',
    'article',
    'aside',
    'blockquote',
    'details',
    'div',
    'dl',
    'fieldset',
    'figcaption',
  ],
  ...['figure', 'footer', 'form', 'h1', 'h2', 'h3', 'h4', 'h5', 'h6', 'header', 'hr', 'main'],
  ...['menu', 'nav', 'ol', 'p', 'pre', 'section', 'table', 'ul'],
]);

/** What each closes of its own kind: a `<li>` the one before it */
const CLOSES: Readonly<Record<string, readonly string[]>> = {
  li: ['li'],
  dt: ['dt', 'dd'],
  dd: ['dt', 'dd'],
  option: ['option'],
  optgroup: ['option', 'optgroup'],
  rt: ['rt', 'rp'],
  rp: ['rt', 'rp'],
  td: ['td', 'th'],
  th: ['td', 'th'],
  tr: ['td', 'th', 'tr'],
  tbody: ['td', 'th', 'tr', 'thead', 'tbody', 'caption', 'colgroup'],
  tfoot: ['td', 'th', 'tr', 'thead', 'tbody', 'caption', 'colgroup'],
  thead: ['caption', 'colgroup'],
};

/** In another parent a browser leaves the element out, and keeps what is in it */
const ONLY_IN: Readonly<Record<string, readonly string[]>> = {
  tr: ['table', 'thead', 'tbody', 'tfoot'],
  td: ['tr'],
  th: ['tr'],
  tbody: ['table'],
  thead: ['table'],
  tfoot: ['table'],
  caption: ['table'],
  colgroup: ['table'],
  col: ['table', 'colgroup'],
  li: ['ul', 'ol', 'menu'],
};
const STAYS: ReadonlySet<string> = new Set(['li']);

const ALWAYS_ALLOWED: ReadonlySet<string> = new Set(['script', 'template']);
/** What may be in an element that only takes some */
const ONLY_HAS: Readonly<Record<string, readonly string[]>> = {
  ul: ['li'],
  ol: ['li'],
  menu: ['li'],
  table: ['caption', 'colgroup', 'col', 'thead', 'tbody', 'tfoot', 'tr'],
  thead: ['tr'],
  tbody: ['tr'],
  tfoot: ['tr'],
  tr: ['td', 'th'],
  select: ['option', 'optgroup', 'hr', 'button', 'legend', 'div', 'span', 'selectedcontent'],
};
/** One of these in another one ends the outer one */
const NOT_IN_ITSELF: ReadonlySet<string> = new Set(['a', 'button', 'form']);
/** Nothing of this goes for what is in them */
const FOREIGN: ReadonlySet<string> = new Set(['svg', 'math']);

const a = (name: string): string =>
  `${/^(?:[aeio]|h\d|[rs]p?$)/.test(name) ? 'an' : 'a'} <${name}>`;
const oneOf = (names: readonly string[]): string => names.map(name => `<${name}>`).join(', ');

/** Why `name` cannot be right in `parent`; undefined when it can */
export function misplaced(name: string, parent: string): string | undefined {
  const parents = ONLY_IN[name];
  if (parents && !parents.includes(parent)) {
    return `${a(name)} only goes in ${oneOf(parents)}, and this one is in ${a(parent)}${STAYS.has(name) ? '' : ': the browser leaves it out'}`;
  }
  const children = ONLY_HAS[parent];
  return children && !children.includes(name) && !ALWAYS_ALLOWED.has(name) && !name.includes('-')
    ? `${a(parent)} only takes ${oneOf(children.slice(0, 7))}, and not ${a(name)}${parent === 'table' ? ': the browser puts it before the table' : ''}`
    : undefined;
}

interface Open {
  readonly name: string;
  readonly start: number;
  readonly end: number;
  /** `<div/>` */
  readonly hasSlash?: boolean;
}

/** `parent`: the element that the text goes into, when that is known */
export function htmlProblems(html: string, parent?: string): readonly HtmlProblem[] {
  const problems: HtmlProblem[] = [];
  let open: readonly Open[] = [];
  let current: Open | undefined;
  /** Closed too early, and reported: their own end tag comes later */
  const ended: string[] = [];
  /** A `<p>` that another element closed, until its end tag comes */
  let closedP: Open | undefined;

  const report = ({ start, end }: Pick<Open, 'start' | 'end'>, message: string) =>
    problems.push({ start, end, message });
  const last = () => open[open.length - 1];
  const notClosed = (each: Open, otherwise: string) =>
    report(
      each,
      each.hasSlash
        ? `<${each.name}/> is not closed, because in HTML the / does nothing: write <${each.name}></${each.name}>`
        : otherwise
    );
  const isForeign = () => open.some(({ name }) => FOREIGN.has(name));

  /** What `name` closes without an end tag */
  const closeBefore = (tag: Open) => {
    const closes = CLOSES[tag.name] ?? [];
    const closed = open.findIndex(
      ({ name }, at) =>
        closes.includes(name) && open.slice(at).every(inside => CLOSES_ITSELF.has(inside.name))
    );
    if (closed >= 0) open = open.slice(0, closed);
    if (NOT_IN_P.has(tag.name) && last()?.name === 'p') {
      if (tag.name !== 'p') closedP = tag;
      open = open.slice(0, -1);
    }
  };

  const start = (tag: Open) => {
    const { name } = tag;
    if (isForeign()) return;
    closeBefore(tag);
    const around = last()?.name ?? parent;
    // A template takes what goes anywhere
    const place = around && around !== 'template' && misplaced(name, around);
    if (place) report(tag, place);
    if (NOT_IN_ITSELF.has(name) && [...open, { name: parent }].some(each => each.name === name)) {
      report(tag, `${a(name)} cannot be in another <${name}>`);
    }
  };

  const close = (name: string, place: Pick<Open, 'start' | 'end'>) => {
    if (VOID.has(name) && !isForeign()) return;
    const index = open.map(each => each.name).lastIndexOf(name);
    if (index < 0) {
      const known = ended.indexOf(name);
      if (known >= 0) {
        ended.splice(known, 1);
      } else if (name === 'p' && closedP) {
        report(
          closedP,
          `${a(closedP.name)} cannot be in a <p>: the browser ends the <p> before it`
        );
        closedP = undefined;
      } else {
        const hint = last() ? `: the last one that is open is <${last().name}>` : '';
        report(place, `</${name}> closes nothing${hint}`);
      }
      return;
    }
    for (const each of open.slice(index + 1)) {
      if (CLOSES_ITSELF.has(each.name)) continue;
      notClosed(
        each,
        `<${each.name}> is still open at the </${name}> that comes after it: close it first`
      );
      ended.push(each.name);
    }
    open = open.slice(0, index);
  };

  const callbacks: TokenizerCallbacks = {
    onopentagname: (from, to) => {
      current = { name: html.slice(from, to).toLowerCase(), start: from - 1, end: to };
      start(current);
    },
    onopentagend: () => {
      if (current && !VOID.has(current.name)) open = [...open, current];
      current = undefined;
    },
    onselfclosingtag: () => {
      // In HTML the slash means nothing
      const isVoid = !current || VOID.has(current.name) || isForeign() || FOREIGN.has(current.name);
      if (current && !isVoid) open = [...open, { ...current, hasSlash: true }];
      current = undefined;
    },
    onclosetag: (from, to) =>
      close(html.slice(from, to).toLowerCase(), { start: from - 2, end: to + 1 }),
    isInForeignContext: isForeign,
    onattribdata: () => {},
    onattribentity: () => {},
    onattribend: () => {},
    onattribname: () => {},
    oncdata: () => {},
    oncomment: () => {},
    ondeclaration: () => {},
    onend: () => {},
    onprocessinginstruction: () => {},
    ontext: () => {},
    ontextentity: () => {},
  };
  const tokenizer = new Tokenizer({ xmlMode: false, decodeEntities: false }, callbacks);
  tokenizer.write(html);
  tokenizer.end();

  for (const each of open) {
    if (!CLOSES_ITSELF.has(each.name)) notClosed(each, `<${each.name}> is never closed`);
  }
  return problems;
}
