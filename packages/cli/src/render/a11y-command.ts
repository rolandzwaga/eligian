/** `eligian a11y <patterns...>`: the options, what it says, and the exit code. */
import * as fs from 'node:fs/promises';
import chalk from 'chalk';
import { expandPatterns, isLibrary, otherFile } from '../check/files.js';
import { displayPath, escapeData, escapeProperty } from '../check/reporters.js';
import { type AccessibilityFinding, type AccessibilityResult, checkAccessibility } from './a11y.js';
import { parseSize } from './render-options.js';
import { isForUser } from './session.js';

const EXIT_FAILED = 1;
const EXIT_USAGE = 2;

export const A11Y_FORMATS = ['pretty', 'github', 'json'] as const;

/** One program in the answer of `--format json` */
export type AccessibilityFileReport = {
  readonly file: string;
  readonly warnings: readonly string[];
} & (AccessibilityResult | { readonly failure: string });

export interface AccessibilityReport {
  readonly files: readonly AccessibilityFileReport[];
}

/** What no tool can say, after every run */
export const NOT_CHECKED =
  'Not checked: what only a click or a key brings on the page, and whether a text says the right thing. Try it with the keyboard alone, and with a screen reader.';

const usage = (message: string) => {
  console.error(`Error: ${message}`);
  return EXIT_USAGE;
};

const MAX_SELECTORS = 3;

/** `on #a, #b, #c and 4 more; at 2.9 s of "main" and 3 other positions` */
export function whereFound({
  selectors,
  timeline,
  position,
  positions,
  wcag,
}: Omit<AccessibilityFinding, 'code' | 'message' | 'place'>): string {
  const more = selectors.length - MAX_SELECTORS;
  const others = positions - 1;
  return [
    `on ${selectors.slice(0, MAX_SELECTORS).join(', ')}${more > 0 ? ` and ${more} more` : ''}`,
    `; at ${Number(position.toFixed(2))} s of "${timeline}"`,
    others > 0 ? ` and ${others} other position${others === 1 ? '' : 's'}` : '',
    wcag.length > 0 ? ` (WCAG ${wcag.join(', ')})` : '',
  ].join('');
}

function pretty(report: AccessibilityFileReport, cwd: string): string[] {
  const name = displayPath(report.file, cwd);
  if ('failure' in report) return [chalk.red(`${name}: ${report.failure}`)];
  if (report.skipped !== undefined) return [chalk.red(`${name}: not checked, ${report.skipped}`)];
  const lines = (finding: AccessibilityFinding) => {
    const { code, message, place } = finding;
    return [
      `  ${displayPath(place.file, cwd)}:${place.line}:${place.column}  ${chalk.yellow(code)}  ${message}`,
      `      ${whereFound(finding)}`,
    ];
  };
  const positions = report.timelines.reduce((sum, timeline) => sum + timeline.positions, 0);
  const summary = `${name}: ${positions} positions of ${report.timelines.length} timelines, ${report.findings.length} findings`;
  return [
    report.findings.length === 0 ? chalk.green(`✓ ${summary}`) : chalk.yellow(summary),
    ...report.findings.flatMap(lines),
    ...(report.review.length === 0
      ? []
      : ['  Look at these yourself, the rules cannot tell:', ...report.review.flatMap(lines)]),
  ];
}

/** Annotations of GitHub Actions; what a person has to look at is left out */
function github(report: AccessibilityFileReport, cwd: string): string[] {
  const failure = 'failure' in report ? report.failure : report.skipped;
  if (failure !== undefined || 'failure' in report) {
    return [
      `::error file=${escapeProperty(displayPath(report.file, cwd))}::${escapeData(failure ?? '')}`,
    ];
  }
  return report.findings.map(finding => {
    const { code, message, place } = finding;
    return `::warning file=${escapeProperty(displayPath(place.file, cwd))},line=${place.line},col=${place.column},title=${escapeProperty(code)}::${escapeData(`${message}\n${whereFound(finding)}`)}`;
  });
}

export async function runA11y(
  patterns: readonly string[],
  options: Record<string, unknown>
): Promise<number> {
  const size = parseSize(String(options.size));
  if (!size) {
    return usage(
      `--size must be <width>x<height>, both even and from 16 to 4096 (got "${options.size}")`
    );
  }
  const format = A11Y_FORMATS.find(one => one === options.format);
  if (!format) {
    return usage(`--format must be one of ${A11Y_FORMATS.join(', ')} (got "${options.format}")`);
  }
  const cwd = process.cwd();
  const other = otherFile(patterns, cwd);
  if (other) return usage(other);
  const files: string[] = [];
  for (const file of await expandPatterns(patterns, cwd)) {
    if (!isLibrary(await fs.readFile(file, 'utf8'))) files.push(file);
  }
  if (files.length === 0) return usage(`no .eligian program matches ${patterns.join(' ')}`);

  const reports: AccessibilityFileReport[] = [];
  for (const file of files) {
    const warnings: string[] = [];
    const report = await checkAccessibility(file, {
      ...size,
      timelines: options.timeline as string[] | undefined,
      language: options.language as string | undefined,
      browser: options.browser as string | undefined,
      onWarning: text => {
        warnings.push(text);
        if (format === 'pretty') console.error(chalk.yellow(`warning: ${text}`));
      },
    }).then(
      (result): AccessibilityFileReport => ({ file, warnings, ...result }),
      (error: unknown): AccessibilityFileReport => {
        if (!isForUser(error)) throw error;
        return { file, warnings, failure: error.message };
      }
    );
    reports.push(report);
    if (format === 'json') continue;
    const lines = (format === 'pretty' ? pretty : github)(report, cwd);
    if (lines.length > 0) console.log(lines.join('\n'));
  }
  if (format === 'json') {
    console.log(JSON.stringify({ files: reports } satisfies AccessibilityReport));
  }
  if (format === 'pretty') console.log(NOT_CHECKED);
  const clean = reports.every(
    report => !('failure' in report) && report.skipped === undefined && report.findings.length === 0
  );
  return clean ? 0 : EXIT_FAILED;
}
