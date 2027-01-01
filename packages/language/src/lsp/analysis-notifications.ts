/**
 * The analysis of the project (spec 069) in the editor: the language server sends what it finds in
 * a file and its translations with this notification, a while after a validation (as
 * ELIGIUS_LINT_NOTIFICATION does for Eligius' lint). `programUri` can be a library here.
 */
export const ANALYSIS_NOTIFICATION = 'eligian/analysis';

/** The diagnostic source of such a finding */
export const ANALYSIS_SOURCE = 'Eligian';
