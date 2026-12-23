// Makes the page of the language specification (LANGUAGE_SPEC.md) for build.mjs: the sheet with the
// text, the table of contents beside it, and code in the colours that the VS Code extension's
// grammar gives it. A link to a heading that does not exist fails the build.
import { Marked } from 'marked';

const escapeHtml = text =>
  text.replace(/[&<>"]/g, c => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;' })[c]);

// ---- Code -------------------------------------------------------------------

/** The scopes of a TextMate grammar that get a colour, by how they start */
const COLOURS = [
  ['comment', 'c'],
  ['string', 's'],
  ['constant', 'n'],
  ['keyword.other.unit', 'n'],
  ['keyword.operator', ''],
  ['entity.name.function', 'f'],
  ['variable', 'v'],
  ['punctuation.definition.variable', 'v'],
  ['keyword', 'k'],
  ['storage', 'k'],
  ['support', 'k'],
];
const colourOf = scope => COLOURS.find(([start]) => scope?.startsWith(start))?.[1] ?? '';
const paint = (text, colour) =>
  colour && text ? `<i class="${colour}">${escapeHtml(text)}</i>` : escapeHtml(text);

/** The rules of a TextMate grammar as one flat list, in the order in which they are tried */
function rulesOf(grammar) {
  const flat = patterns =>
    patterns.flatMap(rule => {
      if (rule.include) {
        const included = grammar.repository[rule.include.slice(1)];
        return flat(included.match || included.begin ? [included] : included.patterns);
      }
      const inner = rule.patterns ? flat(rule.patterns) : [];
      return [{ ...rule, inner, start: new RegExp(rule.match ?? rule.begin, 'my') }];
    });
  return flat(grammar.patterns);
}

/** Colours code with the rules: at every position the first one that fits */
function highlight(code, rules) {
  const at = (regex, position) => {
    regex.lastIndex = position;
    return regex.exec(code);
  };
  let html = '';
  let position = 0;
  scan: while (position < code.length) {
    for (const rule of rules) {
      const match = at(rule.start, position);
      if (!match?.[0]) continue;
      let end = position + match[0].length;
      if (rule.end) {
        const last = new RegExp(rule.end, 'my');
        while (end < code.length) {
          const escape = rule.inner.map(({ start }) => at(start, end)).find(Boolean);
          const closing = escape ? null : at(last, end);
          if (closing) {
            end += closing[0].length;
            break;
          }
          end += escape?.[0].length || 1;
        }
        html += paint(code.slice(position, end), colourOf(rule.name));
      } else if (rule.captures) {
        // The groups of these rules follow each other and together are the whole match
        const groups = match.slice(1).map(group => group ?? '');
        if (groups.join('') !== match[0]) throw new Error(`Gap between the groups of ${rule.match}`);
        html += groups.map((group, i) => paint(group, colourOf(rule.captures[i + 1]?.name))).join('');
      } else {
        html += paint(match[0], colourOf(rule.name));
      }
      position = end;
      continue scan;
    }
    html += escapeHtml(code[position++]);
  }
  return html;
}

/** For the few blocks in other languages: names of properties, strings, numbers and comments */
const plainRules = rulesOf({
  patterns: [
    { name: 'comment', match: '//.*$|/\\*[\\s\\S]*?\\*/|(?<=^|\\s)# .*$' },
    { name: 'entity.name.function', match: '"[^"\\n]*"(?=\\s*:)' },
    { name: 'string', match: '"[^"\\n]*"|\'[^\'\\n]*\'' },
    { name: 'constant', match: '(?<![\\w.#-])\\d+(?:\\.\\d+)?\\b|\\b(?:true|false|null)\\b' },
  ],
});

/** For the grammar: the names it defines, its keywords and its comments */
const grammarRules = rulesOf({
  patterns: [
    { name: 'comment', match: '//.*$' },
    { name: 'entity.name.function', match: '^\\w+(?=\\s*:=)' },
    { name: 'string', match: "'[^'\\n]*'" },
  ],
});

// ---- The page ----------------------------------------------------------------

const LANES = ['narrator', 'hare', 'tortoise'];

/** The id that GitHub gives a heading, so a link to a section works there and here */
const slugOf = text =>
  text
    .toLowerCase()
    .replace(/[^\p{L}\p{N}\s_-]/gu, '')
    .trim()
    .replace(/\s/g, '-');
/** Without the number of the feature that a section came with */
const withoutFeature = text => text.replace(/\s*(?:\(| - )(?:Feature|Spec|idea) [^)]*\)?$/i, '');

/**
 * @param markdown the text of LANGUAGE_SPEC.md
 * @param grammar the TextMate grammar of the VS Code extension
 * @returns the title and version, and the HTML of <body>
 */
export function specsPage({ markdown, grammar, sourceUrl }) {
  // The start: title, facts, recent changes. The contents are made here, from the headings.
  const start = markdown.match(
    /^# (.+)\n\n\*\*Version\*\*: (\S+)\n\*\*Last Updated\*\*: (\S+)\n\*\*Status\*\*: .+\n\n([\s\S]+?)\n---\n\n## Table of Contents\n[\s\S]+?\n---\n/
  );
  if (!start) throw new Error('LANGUAGE_SPEC.md does not start as website/specs.mjs expects');
  const [whole, title, version, updated, changes] = start;

  const eligian = rulesOf(grammar);
  const used = new Map();
  const headings = [];
  const links = [];
  const marked = new Marked({
    renderer: {
      heading({ depth, text }) {
        const slug = slugOf(text);
        const count = used.get(slug) ?? 0;
        used.set(slug, count + 1);
        const id = count ? `${slug}-${count}` : slug;
        const html = marked.parseInline(withoutFeature(text));
        headings.push({ depth, id, html });
        const lane = depth === 2 ? ` class="${LANES[headings.filter(h => h.depth === 2).length % 3]}"` : '';
        return `<h${depth} id="${id}"${lane}><a href="#${id}">${html}</a></h${depth}>\n`;
      },
      code({ text, lang }) {
        const rules = { eligian, bnf: eligian, text: [], '': text.includes(' := ') ? grammarRules : [] };
        return `<pre tabindex="0"><code>${highlight(text, rules[lang ?? ''] ?? plainRules)}</code></pre>\n`;
      },
      link({ href, tokens }) {
        links.push(href);
        return `<a href="${escapeHtml(href)}">${this.parser.parseInline(tokens)}</a>`;
      },
      // There is no HTML in the specification: this is a <name> outside code
      html: ({ text }) => escapeHtml(text),
    },
  });
  const wide = html =>
    html
      .replace(/<table>[\s\S]*?<\/table>/g, table => `<div class="wide" tabindex="0">${table}</div>`)
      .replace(/<td>(\d{4}-\d\d-\d\d)<\/td>/g, '<td><time>$1</time></td>');
  const changesHtml = wide(marked.parse(changes));
  const text = wide(marked.parse(markdown.slice(whole.length).replace(/\n---\n\n\*\*End of Specification\*\*\s*$/, '\n')));

  const ids = new Set(headings.map(({ id }) => id));
  const broken = links.filter(href => (href.startsWith('#') ? !ids.has(href.slice(1)) : !/^https?:/.test(href)));
  if (broken.length) throw new Error(`Links in LANGUAGE_SPEC.md that lead nowhere: ${broken.join(', ')}`);

  // Two levels: the chapters, and the sections of the chapter you are in
  const chapters = [];
  for (const { depth, id, html } of headings) {
    if (depth === 2) chapters.push({ id, html, sections: [] });
    else if (depth === 3) chapters[chapters.length - 1].sections.push(`<li><a href="#${id}">${html}</a></li>`);
  }
  const contents = chapters
    .map(
      ({ id, html, sections }, i) =>
        `<li class="${LANES[(i + 1) % 3]}"><a href="#${id}">${html}</a>${sections.length ? `<ol>${sections.join('')}</ol>` : ''}</li>`
    )
    .join('\n');
  const date = new Date(updated).toLocaleDateString('en-GB', { dateStyle: 'long', timeZone: 'UTC' });

  const body = `<a class="skip" href="#text">Skip to the text</a>
<header>
  <a class="name" href="../"><img src="../icon.svg" alt="" width="36" height="36">Eligian</a>
  <nav aria-label="Main">
    <a href="../tour/">Tour</a>
    <a href="./" aria-current="page">Specs</a>
    <a href="https://github.com/rolandzwaga/eligian">GitHub</a>
  </nav>
  <button type="button" popovertarget="contents">Contents</button>
</header>
<nav id="contents" popover aria-label="Contents">
  <ol>
${contents}
  </ol>
</nav>
<main id="text" tabindex="-1">
  <h1>${title.split(' ').map(word => `<span>${escapeHtml(word)}</span>`).join(' ')}</h1>
  <p class="facts">Version ${escapeHtml(version)}, updated <time datetime="${escapeHtml(updated)}">${date}</time>. <a href="${sourceUrl}">Read it on GitHub</a></p>
  <article>
    <details>
      <summary>What changed lately</summary>
      ${changesHtml}
    </details>
${text}  </article>
</main>
<script>${follow}</script>`;
  return { version, updated, body };
}

/** Marks the section you are reading in the contents, and moves the playhead there */
const follow = `
  const contents = document.querySelector('#contents');
  const links = new Map([...contents.querySelectorAll('a')].map(a => [a.hash.slice(1), a]));
  const headings = [...document.querySelectorAll('article :is(h2, h3)')];
  let current = null;
  const show = () => {
    const atEnd = innerHeight + scrollY >= document.documentElement.scrollHeight - 2;
    let heading = null;
    for (const h of headings) {
      if (!atEnd && h.getBoundingClientRect().top > innerHeight * 0.25) break;
      heading = h;
    }
    const link = heading ? links.get(heading.id) : null;
    if (link !== current) {
      current?.removeAttribute('aria-current');
      for (const li of contents.querySelectorAll('.here')) li.classList.remove('here');
      link?.setAttribute('aria-current', 'location');
      link?.closest('#contents > ol > li').classList.add('here');
      current = link;
      place();
    }
  };
  const place = () => {
    contents.classList.toggle('playing', Boolean(current));
    if (!current || !current.offsetParent) return;
    const top = current.getBoundingClientRect().top - contents.getBoundingClientRect().top + contents.scrollTop;
    contents.style.setProperty('--at', top + current.offsetHeight / 2 + 'px');
    contents.scrollTop = top - contents.clientHeight / 3;
  };
  let waiting = false;
  addEventListener('scroll', () => {
    if (waiting) return;
    waiting = true;
    requestAnimationFrame(() => {
      waiting = false;
      show();
    });
  }, { passive: true });
  addEventListener('resize', place);
  contents.addEventListener('toggle', place);
  contents.addEventListener('click', event => {
    if (event.target.closest('a') && contents.matches(':popover-open')) contents.hidePopover();
  });
  show();
`;
