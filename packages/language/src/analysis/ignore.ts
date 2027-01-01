/**
 * `// eligian-ignore unused-action, unused-constant` silences these findings on the next line with
 * code (spec 069, D7). One without a code, or that silences nothing, is a finding itself.
 */
import { CstUtils, isLeafCstNode, type LangiumDocument } from 'langium';
import { ANALYSIS_CODES } from './codes.js';
import type { Span } from './rule.js';

const IGNORE = /^(?:\/\/|\/\*+)\s*eligian-ignore\b[ \t:]*([^*\n\r]*)/;
const CODES: ReadonlySet<string> = new Set(
  ANALYSIS_CODES.filter(code => code.startsWith('unused-'))
);

export interface Ignore {
  readonly at: Span;
  readonly codes: readonly string[];
  /** What is wrong with the comment */
  readonly problem?: string;
  /** The line that it is about, from 0 */
  readonly line: number | undefined;
}

export function ignoresIn(document: LangiumDocument): readonly Ignore[] {
  const root = document.parseResult.value.$cstNode;
  if (!root || !document.textDocument.getText().includes('eligian-ignore')) return [];
  const leaves = CstUtils.streamCst(root).filter(isLeafCstNode).toArray();
  return leaves.flatMap(({ hidden, text, offset, end }, index) => {
    const match = hidden && IGNORE.exec(text);
    if (!match) return [];
    // What follows the codes is the reason: `unused-action -- the host starts it`
    const codes = match[1]
      .split(/\s--|\s—/)[0]
      .split(/[\s,]+/)
      .filter(Boolean);
    const unknown = codes.find(code => !CODES.has(code));
    const next = leaves.slice(index + 1).find(leaf => !leaf.hidden);
    return [
      {
        at: { offset, end },
        codes,
        line: next?.range.start.line,
        ...(codes.length === 0
          ? { problem: 'Name what to ignore, such as `// eligian-ignore unused-action`' }
          : unknown
            ? { problem: `'${unknown}' cannot be ignored. What can be: ${[...CODES].join(', ')}` }
            : {}),
      },
    ];
  });
}
