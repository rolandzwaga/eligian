/**
 * Quick fix for unknown CSS classes and ids with suggestions (audit feature
 * idea #18) and for a text that is not in a fixed list: "Unknown CSS ID in selector: 'tok-timelin'. Did you mean:
 * tok-timeline?" offers *Change to 'tok-timeline'*, which replaces the name
 * inside the string the diagnostic is on (a selector or class-name literal,
 * passed to an operation or to an action parameter).
 */
import type { LangiumDocument } from 'langium';
import { type CodeAction, CodeActionKind, type Diagnostic } from 'vscode-languageserver-protocol';
import { messageText } from '../utils/diagnostic-message.js';

const CODES = new Set([
  'unknown_css_class',
  'unknown_css_class_in_selector',
  'unknown_css_id_in_selector',
  'parameter_type',
  'refused-value',
  'unknown-field',
  'operation-data-not-set',
  'comparison-never-equal',
  'controller-not-added',
  'event-not-heard',
  'unknown-language',
  'global-data-not-set',
  'variable-not-set',
  'storage-key-not-saved',
]);

/** The finding is on the whole value, and not on a name in it */
const WHOLE = new Set(['parameter_type', 'refused-value', 'comparison-never-equal']);

const HINT = 'Did you mean: ';

/** The names at the end of a message: `… Did you mean: red, rend?` */
function suggestedIn(message: string): readonly string[] {
  const start = message.lastIndexOf(HINT);
  return start >= 0 && message.endsWith('?')
    ? message.slice(start + HINT.length, -1).split(', ')
    : [];
}

/**
 * What to write in the place of `text`, for the CSS that operations set (style-check.ts). Those
 * findings come back from the editor without their data, so the message has to say it.
 */
function cssReplacements({ code, message }: Diagnostic, text: string): readonly string[] {
  const suggested = suggestedIn(messageText(message));
  const quote = /^["']/.exec(text)?.[0] ?? '';
  if (code === 'css-unknown-variable' || code === 'css-unknown-animation') {
    const [, name] = /'([^']+)'/.exec(messageText(message)) ?? [];
    return name && text.includes(name) ? suggested.map(other => text.replace(name, other)) : [];
  }
  if (code === 'css-unknown-property') return suggested.map(name => `${quote}${name}${quote}`);
  // `rgb()` is only the name of a function
  return code === 'css-invalid-value'
    ? suggested.filter(value => /^-?[\d.]+px$/.test(value)).map(value => `"${value}"`)
    : [];
}

/** A number of which the nearest that fits is known (`-5` → `0`) is only replaced by that when it is written there */
const isNumber = (text: string): boolean => /^-?(?:\d+(?:\.\d+)?|\.\d+)$/.test(text);

const escapeRegExp = (value: string) => value.replace(/[.*+?^${}()|[\]\\]/g, '\\$&');

export function didYouMeanCodeActions(
  document: LangiumDocument,
  diagnostics: readonly Diagnostic[]
): CodeAction[] {
  const actions: CodeAction[] = [];
  for (const diagnostic of diagnostics) {
    const { code, suggestions = [] } = (diagnostic.data ?? {}) as {
      code?: string;
      suggestions?: readonly string[];
    };
    const text = document.textDocument.getText(diagnostic.range);
    cssReplacements(diagnostic, text).forEach((newText, index) => {
      actions.push({
        title: `Change to ${newText}`,
        kind: CodeActionKind.QuickFix,
        diagnostics: [diagnostic],
        isPreferred: index === 0,
        edit: { changes: { [document.uri.toString()]: [{ range: diagnostic.range, newText }] } },
      });
    });
    if (!code || !CODES.has(code)) continue;
    // A value outside a fixed list is the whole string, or the name of a field; a selector or class name is a part of it
    const unknown = WHOLE.has(code)
      ? /^(["']?)(.+)\1$/.exec(text)?.[2]
      : // `$operationdata.dimensons`: the range is the name after the point
        /'(?:\$\w+\.)?([^']+)'/.exec(messageText(diagnostic.message))?.[1];
    if (!unknown || suggestions.length === 0) continue;
    if (suggestions.every(isNumber) && !isNumber(unknown)) continue;

    // The name inside the string the diagnostic covers (`.name` / `#name` / `name`)
    const prefix =
      code === 'unknown_css_id_in_selector'
        ? '#'
        : code.includes('selector')
          ? '\\.'
          : '(?<![\\w-])';
    const match = new RegExp(`${prefix}(${escapeRegExp(unknown)})(?![\\w-])`).exec(text);
    if (!match) continue;
    const startOffset =
      document.textDocument.offsetAt(diagnostic.range.start) +
      match.index +
      match[0].length -
      unknown.length;
    const range = {
      start: document.textDocument.positionAt(startOffset),
      end: document.textDocument.positionAt(startOffset + unknown.length),
    };

    suggestions.forEach((suggestion, index) => {
      actions.push({
        title: `Change to '${suggestion}'`,
        kind: CodeActionKind.QuickFix,
        diagnostics: [diagnostic],
        isPreferred: index === 0,
        edit: { changes: { [document.uri.toString()]: [{ range, newText: suggestion }] } },
      });
    });
  }
  return actions;
}
