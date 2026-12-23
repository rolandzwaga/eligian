// Colours code at build time with a TextMate grammar: the one of the VS Code extension, so the
// website shows Eligian as the editor does. Used for the page of the specification (specs.mjs)
// and for the editor window with the source of the landing page (build.mjs).
export const escapeHtml = text =>
  text.replace(/[&<>"]/g, c => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;' })[c]);

/** Picks the class of a scope from a list of [how the scope starts, class] */
export const classFrom = list => scope => list.find(([start]) => scope.startsWith(start))?.[1];

/** The rules of a TextMate grammar as one flat list, in the order in which they are tried */
export function rulesOf(grammar) {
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

/**
 * Colours code with the rules: at every position the first one that fits.
 *
 * @param classOf gives the class for a scope (and the text that has it), or nothing
 * @returns HTML in which no element runs on over the end of a line
 */
export function highlight(code, rules, classOf) {
  const paint = (text, scope) => {
    const name = text && scope && classOf(scope, text);
    if (!name) return escapeHtml(text);
    return text.replace(/.+/g, line => `<i class="${name}">${escapeHtml(line)}</i>`);
  };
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
        html += paint(code.slice(position, end), rule.name);
      } else if (rule.captures) {
        // The groups of these rules follow each other and together are the whole match
        const groups = match.slice(1).map(group => group ?? '');
        if (groups.join('') !== match[0]) throw new Error(`Gap between the groups of ${rule.match}`);
        html += groups.map((group, i) => paint(group, rule.captures[i + 1]?.name)).join('');
      } else {
        html += paint(match[0], rule.name);
      }
      position = end;
      continue scan;
    }
    html += escapeHtml(code[position++]);
  }
  return html;
}
