/**
 * User-configurable validation options.
 *
 * `types` (on by default) is about the warnings of the type check (specs 070 and 071), also those
 * about elements that are not there.
 *
 * The others turn off a check that runs after the validation, in every program of the folder
 * (`packages/extension/src/language/analysis.ts`; all on by default): `eligiusLint` (Eligius' own
 * lint), `review`, `css` (its stylesheets), `html`, `accessibility`, `unused` (what nothing uses),
 * `duplicates` (what is written twice), `structure` (actions in the wrong place), `complexity`
 * (actions that are too big) and `hints` (what is allowed and probably not meant).
 */
import {
  FINDING_KINDS,
  type FindingKind,
  PROGRAM_CHECKS,
  type ProgramCheck,
} from '../analysis/codes.js';
import type { EligianServices } from '../eligian-module.js';

export class ValidationSettings {
  /** The warnings of the type check (spec 070): what is certainly wrong stays an error */
  types = true;
  eligiusLint = true;
  review = true;
  css = true;
  html = true;
  accessibility = true;
  unused = true;
  duplicates = true;
  structure = true;
  complexity = true;
  hints = true;

  constructor(services?: EligianServices) {
    if (!services) return;
    // As the inlay hint provider: settings are readable once the client initialized
    const configuration = services.shared.workspace.ConfigurationProvider;
    const ready = (configuration as { ready?: Promise<void> }).ready;
    // Only a configuration a client sent: without one (the CLI, tests) a value
    // set directly (\`eligian check --no-types\`) must not be reset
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
          this.types,
          this.eligiusLint,
          this.review,
          this.css,
          this.html,
          this.accessibility,
          ...this.analysisKinds,
        ].join();
      const before = values();
      this.apply(update.configuration?.validation);
      if (values() === before) return;
      // Re-validate the open documents with the new setting
      const uris = services.shared.workspace.LangiumDocuments.all.map(d => d.uri).toArray();
      void services.shared.workspace.DocumentBuilder.update(uris, []).catch(() => {});
    });
  }

  /** The checks of a program that are on */
  get programChecks(): readonly ProgramCheck[] {
    const isOn: Record<ProgramCheck, boolean> = {
      lint: this.eligiusLint,
      review: this.review,
      css: this.css,
      html: this.html,
      a11y: this.accessibility,
    };
    return PROGRAM_CHECKS.filter(check => isOn[check]);
  }

  /** The kinds of findings that are on, for the analysis of the folder */
  get analysisKinds(): readonly FindingKind[] {
    return FINDING_KINDS.filter(kind => this[kind]);
  }

  /** Apply the `eligian.validation` settings object (unknown values: the default). */
  apply(settings: unknown): void {
    const values = (settings ?? {}) as Record<string, unknown>;
    this.types = values.types !== false;
    this.eligiusLint = values.eligiusLint !== false;
    this.review = values.review !== false;
    this.css = values.css !== false;
    this.html = values.html !== false;
    this.accessibility = values.accessibility !== false;
    for (const kind of FINDING_KINDS) this[kind] = values[kind] !== false;
  }
}
