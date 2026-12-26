// Makes the page of Eligius DevTools for build.mjs: the README and the privacy statement of
// packages/devtools, with the screenshots of the browser stores. The stores link to it, and to
// #privacy. A relative link in those texts fails the build: it would lead nowhere on the site.
import { Marked } from 'marked';
import { mainNav } from './header.mjs';
import { escapeHtml } from './highlight.mjs';

const LANES = ['narrator', 'hare', 'tortoise'];

const slugOf = text =>
  text
    .toLowerCase()
    .replace(/[^\p{L}\p{N}\s_-]/gu, '')
    .trim()
    .replace(/\s/g, '-');

/**
 * @param readme the text of README.md
 * @param privacy the text of PRIVACY.md, which becomes the last chapter
 * @param pictures the screenshots, with their names on the site
 * @returns the HTML of <body>
 */
export function devtoolsPage({ readme, privacy, pictures, sourceUrl }) {
  const [, title, text] = readme.match(/^# (.+)\n\n([\s\S]+)$/) ?? [];
  if (!title) throw new Error('packages/devtools/README.md does not start with its title');
  let chapters = 0;
  const marked = new Marked({
    renderer: {
      heading({ depth, text, tokens }) {
        const id = slugOf(text);
        const lane = depth === 2 ? ` class="${LANES[chapters++ % 3]}"` : '';
        return `<h${depth} id="${id}"${lane}><a href="#${id}">${this.parser.parseInline(tokens)}</a></h${depth}>\n`;
      },
      link({ href, tokens }) {
        if (!/^https?:/.test(href)) throw new Error(`A link of the DevTools that leads nowhere: ${href}`);
        return `<a href="${escapeHtml(href)}">${this.parser.parseInline(tokens)}</a>`;
      },
      // The texts have no HTML: this is an <iframe> outside code
      html: ({ text }) => escapeHtml(text),
    },
  });
  // The first chapter is under the pictures
  const start = text.indexOf('\n## ');
  const figures = pictures
    .map(({ file, alt }) => `<img src="${file}" alt="${escapeHtml(alt)}" width="1280" height="800">`)
    .join('\n    ');
  return `<a class="skip" href="#text">Skip to the text</a>
<header>
  ${mainNav('../')}
</header>
<main id="text" tabindex="-1">
  <h1>${title.split(' ').map(word => `<span>${escapeHtml(word)}</span>`).join(' ')}</h1>
  <p class="facts"><a href="${sourceUrl}">The source is on GitHub</a></p>
  <article>
${marked.parse(text.slice(0, start))}
    ${figures}
${marked.parse(text.slice(start))}
${marked.parse(privacy.replace(/^# /, '## '))}  </article>
</main>`;
}

/** After specs.css: there are no contents beside this sheet */
export const devtoolsCss = `
main { margin: 0 auto 1.25rem; }
article > img { display: block; width: 100%; max-width: 64rem; height: auto; border-radius: .9rem; box-shadow: 0 0 0 2px #e0e7ff; }
`;
