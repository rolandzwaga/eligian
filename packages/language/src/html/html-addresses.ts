/**
 * The addresses of files in HTML (a layout, or a piece that an operation puts in the page): of
 * pictures, sound, video and captions, also in `srcset`, `style` attributes and `<style>` elements.
 * One pass of htmlparser2 finds and replaces them, so comments and other attributes stay as written.
 */
import { QuoteType, Tokenizer } from 'htmlparser2';
import { rewriteCssAddresses } from '../css/css-addresses.js';

/** What to put in the place of an address; undefined leaves it as written. `at`: where its attribute or `<style>` is in the HTML. */
export type RewriteHtmlAddress = (address: string, at: number) => string | undefined;

/** The attributes with one address, by element */
const ADDRESS_ATTRIBUTES: Readonly<Record<string, readonly string[]>> = {
  img: ['src'],
  source: ['src'],
  video: ['src', 'poster'],
  audio: ['src'],
  track: ['src'],
  input: ['src'],
  embed: ['src'],
  image: ['href', 'xlink:href'],
  feimage: ['href', 'xlink:href'],
  use: ['href', 'xlink:href'],
};

/** `a.png 1x, b.png 2x`: as a browser reads it, so the comma in a data URI does not end it */
function rewriteSrcset(value: string, rewrite: (address: string) => string | undefined): string {
  return value.replace(
    /([\s,]*)(\S*,(?=\s|$)|\S+(?:\([^)]*\)|[^,(])*)/g,
    (all, before: string, candidate: string) => {
      const address = /^\S*/.exec(candidate)![0].replace(/,+$/, '');
      const replacement = address === '' ? undefined : rewrite(address);
      if (replacement === undefined) return all;
      // A space would end the address here
      return `${before}${replacement.replace(/\s/g, '%20')}${candidate.slice(address.length)}`;
    }
  );
}

const escaped = (value: string, quote: '"' | "'"): string =>
  value
    .replace(/&/g, '&amp;')
    .replace(/["']/g, mark => (mark !== quote ? mark : mark === '"' ? '&quot;' : '&#39;'));

/** The HTML with other addresses. */
export function rewriteHtmlAddresses(html: string, rewrite: RewriteHtmlAddress): string {
  let out = '';
  let done = 0;
  let element = '';
  let attribute = '';
  let attributeStart = 0;
  let value = '';

  const replace = (start: number, end: number, text: string): void => {
    out += html.slice(done, start) + text;
    done = end;
  };

  const rewritten = (at: number): string => {
    const one = (address: string) => rewrite(address, at);
    if (attribute === 'style') return rewriteCssAddresses(value, one);
    if (attribute === 'srcset' && (element === 'img' || element === 'source')) {
      return rewriteSrcset(value, one);
    }
    const holdsAddress = ADDRESS_ATTRIBUTES[element]?.includes(attribute) ?? false;
    return holdsAddress ? (one(value.trim()) ?? value) : value;
  };

  const tokenizer = new Tokenizer(
    {},
    {
      onopentagname(start, end) {
        element = html.slice(start, end).toLowerCase();
      },
      onattribname(start, end) {
        attribute = html.slice(start, end).toLowerCase();
        attributeStart = start;
        value = '';
      },
      onattribdata(start, end) {
        value += html.slice(start, end);
      },
      onattribentity(codepoint) {
        value += String.fromCodePoint(codepoint);
      },
      onattribend(quote, end) {
        if (value === '' || quote === QuoteType.NoValue) return;
        const replacement = rewritten(attributeStart);
        if (replacement === value) return;
        // The whole value: it can start with an entity, which has no place of its own
        const unquoted = quote === QuoteType.Unquoted;
        const mark = quote === QuoteType.Single ? "'" : '"';
        const start = html.indexOf('=', attributeStart) + 1;
        const lead = /^\s*/.exec(html.slice(start, end))?.[0].length ?? 0;
        const text = escaped(replacement, mark);
        if (unquoted) replace(start + lead, end, `"${text}"`);
        else replace(start + lead + 1, end - 1, text);
      },
      ontext(start, end) {
        if (element !== 'style') return;
        const css = html.slice(start, end);
        const replacement = rewriteCssAddresses(css, address => rewrite(address, start));
        if (replacement !== css) replace(start, end, replacement);
      },
      onclosetag() {
        element = '';
      },
      oncdata() {},
      oncomment() {},
      ondeclaration() {},
      onend() {},
      onopentagend() {},
      onprocessinginstruction() {},
      onselfclosingtag() {},
      ontextentity() {},
    }
  );
  tokenizer.write(html);
  tokenizer.end();
  return out + html.slice(done);
}
