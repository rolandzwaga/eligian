/**
 * The reporters of every Vitest configuration: a dot for a test that passes and the whole story of
 * one that fails. On GitHub also the annotations, which Vitest only adds by itself when a
 * configuration names no reporter.
 */
export const reporters = ['dot', ...(process.env.GITHUB_ACTIONS ? ['github-actions'] : [])];
