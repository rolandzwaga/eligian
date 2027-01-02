/**
 * The CSS that operations set: the fields of `setStyle`, `animate` and `tween` (spec 071), one of
 * the program checks, as the stylesheets are (css-check.ts). jQuery and GSAP have names and values
 * of their own, and what they make of a number decides whether it is right.
 */
import { AstUtils, GrammarUtils } from 'langium';
import type { CheckDiagnostic } from '../compiler/pipeline/check.js';
import type { Program } from '../generated/ast.js';
import { type StyleOperation, type StyleValue, styleValues } from '../typing/style-values.js';
import { isCertain, unknownProperty, valueProblem } from './css-check.js';
import type { CssCode } from './css-check-codes.js';
import { type CssNames, missingNames } from './css-names.js';

/** What Eligius and GSAP read in a `tween`, apart from CSS */
const TWEEN_NAMES: ReadonlySet<string> = new Set([
  ...['duration', 'delay', 'ease', 'repeat', 'repeatDelay', 'yoyo', 'yoyoEase', 'easeReverse'],
  ...['easeEach', 'stagger', 'keyframes', 'keepMotion', 'attr', 'css', 'id', 'data', 'overwrite'],
  ...['immediateRender', 'lazy', 'paused', 'reversed', 'inherit', 'startAt', 'repeatRefresh'],
  ...['runBackwards', 'clearProps', 'autoAlpha', 'alpha', 'autoRound'],
  ...['x', 'y', 'z', 'xPercent', 'yPercent', 'scale', 'scaleX', 'scaleY', 'rotate', 'rotateX'],
  ...['rotateY', 'rotateZ', 'rotation', 'rotationX', 'rotationY', 'rotationZ', 'skew', 'skewX'],
  ...['skewY', 'translateX', 'translateY', 'translateZ', 'transformOrigin', 'svgOrigin'],
  ...['smoothOrigin', 'transformPerspective', 'force3D'],
]);

/** From 0 to 1; browsers take the nearest for what is outside */
const FRACTIONS: ReadonlySet<string> = new Set([
  ...['opacity', 'fill-opacity', 'stroke-opacity', 'flood-opacity', 'stop-opacity'],
  ...['auto-alpha', 'alpha'],
]);

/** The properties whose numbers jQuery 4 makes pixels of (its `isAutoPx`) */
const AUTO_PX =
  /^(?:border(?:-(?:top|right|bottom|left))?(?:-width)?|(?:(?:margin|padding)-)?(?:top|right|bottom|left)|margin|padding|(?:(?:min|max)-)?(?:width|height))$/;

/** `fontSize` and `font-size` are the same */
const inCss = (name: string): string =>
  name === 'cssFloat' ? 'float' : name.replace(/[A-Z]/g, letter => `-${letter.toLowerCase()}`);

const asWritten = (name: string, css: string): string =>
  name.includes('-') ? css : css.replace(/-([a-z])/g, (_, letter: string) => letter.toUpperCase());

const isNumber = (text: string): boolean => /^[+-]?(\d+\.?\d*|\.\d+)(e[+-]?\d+)?$/i.test(text);

interface Problem {
  readonly code: CssCode;
  readonly message: string;
  /** About the name of the property, not its value */
  readonly ofName?: boolean;
  readonly suggestions: readonly string[];
  /** To put in the place of what is written */
  readonly replacement?: string;
}

const ENDS: ReadonlySet<string> = new Set(['show', 'hide', 'toggle']);

/** What is in the style in the end, for the values that CSS itself has to take */
function writtenAs(
  operation: StyleOperation,
  property: string,
  value: string | number | boolean
): readonly string[] | undefined {
  const text = String(value).trim();
  // Taken away, filled in while playing, or relative to what is there
  if (text === '' || text.startsWith('$') || /^[+\-*]=/.test(text)) return undefined;
  if (operation === 'setStyle') {
    return typeof value === 'number' && AUTO_PX.test(property) ? [`${text}px`] : [text];
  }
  if (operation === 'animate' && ENDS.has(text)) return undefined;
  // Both keep the unit that the style has
  return isNumber(text) ? [text, `${text}px`, `${text}%`, `${text}deg`] : [text];
}

function problemOf(
  { operation, property, value, field }: StyleValue,
  names: CssNames
): Problem | undefined {
  const css = inCss(property);
  if (property.startsWith('--') && field) {
    const suggestions = names.unreadVariable(property);
    if (suggestions) {
      return {
        code: 'css-unknown-variable',
        message: `Nothing reads '${property}', so setting it changes nothing.`,
        ofName: true,
        suggestions,
        ...(isCertain(property, suggestions) && { replacement: suggestions[0] }),
      };
    }
  }
  const [missing] = typeof value === 'string' ? missingNames(css, value, names) : [];
  if (missing) {
    const { code, message, name, suggestions } = missing;
    const first = isCertain(name, suggestions) ? suggestions[0] : undefined;
    return {
      code,
      message,
      suggestions,
      ...(first && { replacement: JSON.stringify(String(value).replace(name, first)) }),
    };
  }
  // Custom properties and vendor prefixes
  if (!/^[a-z]/i.test(property) || /^(webkit|moz|ms|o)-/.test(css)) return undefined;

  const numeric = value !== undefined && isNumber(String(value).trim()) ? Number(value) : undefined;
  if (numeric !== undefined && FRACTIONS.has(css) && (numeric < 0 || numeric > 1)) {
    const nearest = numeric < 0 ? 0 : 1;
    return {
      code: 'css-invalid-value',
      message: `Invalid value '${value}' for '${property}': it goes from 0 to 1, and browsers make it ${nearest}.`,
      suggestions: [],
    };
  }
  if (operation === 'tween' && TWEEN_NAMES.has(property)) return undefined;

  const meant = unknownProperty(css);
  if (meant) {
    // jQuery animates the numbers of an element too: `scrollTop`, `volume`
    if (!field || (operation === 'animate' && meant.length === 0) || /^scroll/.test(property)) {
      return undefined;
    }
    const suggestions = meant.map(name => asWritten(property, name));
    return {
      code: 'css-unknown-property',
      message: `Unknown CSS property '${property}': it has no effect.`,
      ofName: true,
      suggestions,
      ...(isCertain(css, meant) && { replacement: suggestions[0] }),
    };
  }
  const texts = value === undefined ? undefined : writtenAs(operation, css, value);
  const problems = texts?.map(text => valueProblem(css, text));
  const problem = problems?.every(each => each !== undefined) ? problems[0] : undefined;
  if (!problem) return undefined;
  if (numeric !== undefined && numeric !== 0 && !valueProblem(css, `${value}px`)) {
    return {
      code: 'css-invalid-value',
      message: `Invalid value '${value}' for '${property}': browsers ignore a number without a unit here.`,
      suggestions: [`${value}px`],
      replacement: `"${value}px"`,
    };
  }
  return { code: 'css-invalid-value', ...problem };
}

function diagnosticOf(style: StyleValue, names: CssNames): readonly CheckDiagnostic[] {
  const problem = problemOf(style, names);
  if (!problem) return [];
  const { operation, expression, field, action } = style;
  const { code, message, ofName, suggestions, replacement } = problem;
  const document = AstUtils.getDocument(expression);
  const node =
    ofName && field ? GrammarUtils.findNodeForProperty(field.$cstNode, 'key') : expression.$cstNode;
  if (!node) return [];
  const { start, end } = node.range;
  const range = {
    line: start.line + 1,
    column: start.character + 1,
    endLine: end.line + 1,
    endColumn: end.character + 1,
  };
  const quote = /^["']/.exec(node.text)?.[0] ?? '';
  const newText = ofName && replacement ? `${quote}${replacement}${quote}` : replacement;
  const through = action === undefined ? '' : ` (for '${operation}' in action '${action}')`;
  const hint = suggestions.length > 0 ? ` Did you mean: ${suggestions.join(', ')}?` : '';
  return [
    {
      file: document.uri.fsPath,
      severity: 'warning',
      message: `${message}${through}${hint}`,
      ...range,
      code,
      ...(suggestions.length > 0 && {
        data: { suggestions, ...(newText && { quickFix: { ...range, newText } }) },
      }),
    },
  ];
}

/** `checked`: what is done already, so a library that several programs use is reported once */
export function checkProgramStyles(
  program: Program,
  names: CssNames,
  checked: Set<string> = new Set()
): CheckDiagnostic[] {
  const own = AstUtils.getDocument(program).uri.fsPath;
  const found = styleValues(program).flatMap(value => diagnosticOf(value, names));
  const done = new Set(checked);
  for (const { file } of found) if (file !== own) checked.add(`styles ${file}`);
  return found.filter(({ file }) => file === own || !done.has(`styles ${file}`));
}
