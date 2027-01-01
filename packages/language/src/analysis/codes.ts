/** The codes of the analysis (spec 069), and which kind of finding a code is. */
export const ANALYSIS_CODES = [
  'unused-import',
  'unused-action',
  'unused-constant',
  'unused-parameter',
  'unused-event-label',
  'unused-host-declaration',
  'unused-locale-key',
  'ignore-invalid',
  'ignore-unused',
] as const;
export type AnalysisCode = (typeof ANALYSIS_CODES)[number];

/** What `eligian check --only` can choose */
export const FINDING_KINDS = ['unused'] as const;
export type FindingKind = (typeof FINDING_KINDS)[number];

/** The kind of a code; undefined for what has none yet */
export const findingKind = (code: string): FindingKind | undefined =>
  code.startsWith('unused-') ||
  code === 'ignore-unused' ||
  code === 'message-unused' ||
  code === 'css-unused-class'
    ? 'unused'
    : undefined;
