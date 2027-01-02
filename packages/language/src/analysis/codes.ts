import { A11Y_CODES } from '../a11y/a11y-codes.js';
import { TIMELINE_REVIEW_CODES } from '../compiler/timeline-review.js';
import { CSS_CODES } from '../css/css-check-codes.js';
import { HTML_CODES } from '../html/html-check-codes.js';
import { diagnosticCode, isDiagnosticCode } from '../validators/codes.js';

/** The codes of the analysis (spec 069), and which kind of finding a code is. */
export const ANALYSIS_CODES = [
  'unused-import',
  'unused-action',
  'unused-constant',
  'unused-parameter',
  'unused-event-label',
  'unused-host-declaration',
  'unused-locale-key',
  'unused-file',
  'repeated-operations',
  'same-action',
  'action-for-one-program',
  'large-action',
  'milliseconds-expected',
  'selected-twice',
  'does-nothing',
  'interaction-twice',
  'result-not-used',
  'ignore-invalid',
  'ignore-unused',
] as const;
export type AnalysisCode = (typeof ANALYSIS_CODES)[number];

/** What `eligian check --only` can choose, and what an option or a setting turns off */
export const FINDING_KINDS = ['unused', 'duplicates', 'structure', 'complexity', 'hints'] as const;
export type FindingKind = (typeof FINDING_KINDS)[number];

const KINDS: Readonly<Record<string, FindingKind>> = {
  'ignore-unused': 'unused',
  'message-unused': 'unused',
  'css-unused-class': 'unused',
  'repeated-operations': 'duplicates',
  'same-action': 'structure',
  'action-for-one-program': 'structure',
  'large-action': 'complexity',
  'milliseconds-expected': 'hints',
  'selected-twice': 'hints',
  'does-nothing': 'hints',
  'interaction-twice': 'hints',
  'result-not-used': 'hints',
};

/** The kind of a code; undefined for what has none yet */
export const findingKind = (code: string): FindingKind | undefined =>
  code.startsWith('unused-') ? 'unused' : KINDS[code];

export const REVIEW_CODES = [
  'controller-imbalance',
  'class-never-removed',
  'class-removed-early',
  'state-not-restored',
  ...TIMELINE_REVIEW_CODES,
  'asset-file-missing',
  'asset-address-computed',
  'host-operation-in-block-without-select',
  'lottie-web-not-installed',
  'gsap-not-installed',
] as const;
export type ReviewCode = (typeof REVIEW_CODES)[number];

const REVIEW: ReadonlySet<string> = new Set(REVIEW_CODES);
const CSS: ReadonlySet<string> = new Set(CSS_CODES);

/** The checks of one program (program-checks.ts), in the order of their findings */
export const PROGRAM_CHECKS = ['lint', 'review', 'css', 'html', 'a11y'] as const;
export type ProgramCheck = (typeof PROGRAM_CHECKS)[number];

/** The check of a program that gives this code; undefined for the other codes */
export function programCheckOf(code: string): ProgramCheck | undefined {
  if (code.startsWith('eligius-')) return 'lint';
  if (CSS.has(code)) return 'css';
  if (code.startsWith('html-')) return 'html';
  if (code.startsWith('a11y-')) return 'a11y';
  return REVIEW.has(code) ? 'review' : undefined;
}

/** The codes a library gets only from the programs that import it. */
export const IMPORTER_DRIVEN_CODES: ReadonlySet<string> = new Set([
  diagnosticCode('route-unknown'),
  diagnosticCode('route-navigation-reruns'),
]);

const IN_ELIGIAN: ReadonlySet<string> = new Set([
  ...ANALYSIS_CODES.filter(code => code !== 'unused-file' && !code.startsWith('ignore-')),
  ...REVIEW_CODES,
  ...HTML_CODES,
  ...A11Y_CODES,
]);

/**
 * The errors that a comment can silence (spec 072, D8): they rest on what is inferred about the
 * whole program, and a page of somebody's own can make them untrue. Any other error is about
 * something that the engine refuses, and stays.
 */
const SILENCEABLE_ERRORS: ReadonlySet<string> = new Set([
  diagnosticCode('selector_not_in_layout'),
  diagnosticCode('global-data-not-set'),
  diagnosticCode('variable-not-set'),
  diagnosticCode('element-gone'),
  diagnosticCode('controller-not-added'),
]);
export const canSilenceError = (code: string): boolean => SILENCEABLE_ERRORS.has(code);

/** Whether an Eligian file can have a finding with this code */
export const isFindingCode = (code: string): boolean =>
  isDiagnosticCode(code) || IN_ELIGIAN.has(code) || /^eligius-[EW]\d+$/.test(code);
