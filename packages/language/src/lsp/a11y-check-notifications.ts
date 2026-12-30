/**
 * The accessibility check in the editor: the language server sends the findings of a program, in
 * its source, layout and stylesheets, with this notification, a while after it validated the
 * program (as ELIGIUS_LINT_NOTIFICATION does for Eligius' lint).
 */
export const A11Y_CHECK_NOTIFICATION = 'eligian/accessibilityCheck';

/** The diagnostic source of an accessibility finding */
export const A11Y_CHECK_SOURCE = 'Eligian accessibility';
