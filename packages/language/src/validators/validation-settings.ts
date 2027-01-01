/**
 * User-configurable validation options (audit feature idea #18, follow-up).
 *
 * `eligian.validation.selectorNotInLayout` (editor setting; `eligian check
 * --selector-not-in-layout` on the command line):
 * - `off` (default): selectors may use any class or id of the CSS or the layout
 * - `ids`: warn when a selector's id is defined in the CSS but is not in the
 *   imported layout HTML (it then only exists if an operation creates it)
 * - `all`: the same for classes (noisier: classes are often added at runtime)
 *
 * `eligian.validation.eligiusLint` (default on): the language server lints
 * every program with Eligius' lint (`packages/extension/src/language/eligius-lint.ts`).
 *
 * `eligian.validation.css` (default on): it checks the stylesheets of every program
 * (`packages/extension/src/language/css-check.ts`).
 *
 * `eligian.validation.accessibility` (default on): it checks the accessibility of every program
 * (`packages/extension/src/language/a11y-check.ts`).
 *
 * `eligian.validation.unused` (default on): it reports what nothing in the folder uses
 * (`packages/extension/src/language/unused-check.ts`).
 */
import type { EligianServices } from '../eligian-module.js';

export type SelectorNotInLayout = 'off' | 'ids' | 'all';

const MODES: readonly SelectorNotInLayout[] = ['off', 'ids', 'all'];

/** A valid mode, or undefined. */
export function parseSelectorNotInLayout(value: unknown): SelectorNotInLayout | undefined {
  return MODES.includes(value as SelectorNotInLayout) ? (value as SelectorNotInLayout) : undefined;
}

export class ValidationSettings {
  selectorNotInLayout: SelectorNotInLayout = 'off';
  /** `eligian.validation.eligiusLint`: the language server lints each program with Eligius' lint */
  eligiusLint = true;
  /** `eligian.validation.css`: the language server checks the stylesheets of each program */
  css = true;
  /** `eligian.validation.accessibility`: it checks the accessibility of each program */
  accessibility = true;
  /** `eligian.validation.unused`: it reports what nothing in the folder uses */
  unused = true;

  constructor(services?: EligianServices) {
    if (!services) return;
    // As the inlay hint provider: settings are readable once the client initialized
    const configuration = services.shared.workspace.ConfigurationProvider;
    const ready = (configuration as { ready?: Promise<void> }).ready;
    // Only a configuration a client sent: without one (the CLI, tests) a value
    // set directly (\`eligian check --selector-not-in-layout\`) must not be reset
    ready
      ?.then(() => configuration.getConfiguration('eligian', 'validation'))
      .then(settings => {
        if (settings !== undefined) this.apply(settings);
      })
      .catch(() => {});
    configuration.onConfigurationSectionUpdate(update => {
      if (update.section !== 'eligian') return;
      const values = () =>
        [
          this.selectorNotInLayout,
          this.eligiusLint,
          this.css,
          this.accessibility,
          this.unused,
        ].join();
      const before = values();
      this.apply(update.configuration?.validation);
      if (values() === before) return;
      // Re-validate the open documents with the new setting
      const uris = services.shared.workspace.LangiumDocuments.all.map(d => d.uri).toArray();
      void services.shared.workspace.DocumentBuilder.update(uris, []).catch(() => {});
    });
  }

  /** Apply the `eligian.validation` settings object (unknown values: the default). */
  apply(settings: unknown): void {
    const values = (settings ?? {}) as Record<string, unknown>;
    this.selectorNotInLayout = parseSelectorNotInLayout(values.selectorNotInLayout) ?? 'off';
    this.eligiusLint = values.eligiusLint !== false;
    this.css = values.css !== false;
    this.accessibility = values.accessibility !== false;
    this.unused = values.unused !== false;
  }
}
