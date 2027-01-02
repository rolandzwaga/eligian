/**
 * Eligius' configuration lint (`eligius/lint`) over a compiled program, with
 * each finding located at its .eligian source through the Eligian map. One of
 * the program checks (../analysis/program-checks.ts, a bundle of its own): not
 * in the package root, where the extension host would carry the resolver.
 *
 * Eligian checks the program, Eligius the JSON, so a finding is either
 * something Eligian does not see (the text of a raw `when`, a name that is put
 * together) or a compiler bug. W111
 * ("a required property that nothing provides", for lists that start with
 * caller-owned data) is left out: in a named action that data is the action's
 * parameters, and Eligian checks every call for them (the
 * missing-action-dependency dataflow). E320, E330 (`route-unknown`) and W331
 * (`route-navigation-reruns`) are left out too: the validator reports them.
 */
import type { IEngineConfiguration } from 'eligius';
import { lintConfiguration } from 'eligius/lint';
import { type EligianMap, locateConfigPath } from './eligian-map.js';
import type { HostModule } from './operations/host-operations.js';
import type { SourceLocation } from './types/common.js';

/**
 * Lint rules Eligian checks completely on the source, so that they can find nothing more. The others
 * stay, also those that Eligian checks where it can: a program with errors is not linted, so nothing
 * is reported twice, and the lint catches what only the compiled config shows (a name in a library, a
 * text that is put together). W352 (an `on event "message"` without the name of a message)
 * is `unknown-message`.
 * E320 (a CanvasController
 * renderer outside `customRenderers`) is reported by the validator at its
 * source, an undeclared renderer argument (spec 060 D5, FR-005 / FR-027);
 * `customRenderers` is still passed so a renderer used as an operation is E001.
 * E330 (a `navigateToRoute` name no route has) is the validator's
 * `route-unknown`, W331 (a `navigateToRoute` the engine runs on its own, again
 * on every seek) its `route-navigation-reruns` (spec 061 FR-015, FR-016).
 *
 * Spec 070: what a step needs of the steps before it (E111, W110, W151), and
 * where a `tween` works and what it needs (E340, E342), are the dataflow's;
 * a key of `setData` (E160, E161, W160) is the validator's. E341 is the type
 * check's (`typing/tween-vars.ts`) for what is written in the program.
 */
export const LINT_RULES_CHECKED_BY_ELIGIAN: readonly string[] = [
  'E111',
  'E160',
  'E161',
  'E320',
  'E330',
  'E340',
  'E342',
  'W110',
  'W111',
  'W151',
  'W160',
  'W331',
  'W352',
];

export interface EligiusLintFinding {
  readonly severity: 'error' | 'warning';
  /** The Eligius rule, e.g. `E120` */
  readonly rule: string;
  readonly message: string;
  /** The JSON path in the compiled configuration (empty for the whole configuration) */
  readonly path: string;
  /** Where in the source; without `file` it is in the compiled program */
  readonly location?: SourceLocation;
}

/**
 * The Eligius lint findings of a compiled configuration, at their source.
 *
 * `templates` are the names `template:` placeholders may name (spec 060
 * FR-017: the compile result's `templates` keys, `shader/<path>`). An empty
 * or missing list makes every `template:` literal an `E001`, as the compiled
 * program has no other templates.
 */
export function lintCompiledConfig(
  config: IEngineConfiguration,
  map: EligianMap,
  host?: HostModule,
  templates?: readonly string[]
): EligiusLintFinding[] {
  return lintConfiguration(config, {
    customOperations: host?.operations ?? [],
    customControllers: host?.controllers ?? [],
    customFunctions: host?.functions ?? [],
    customRenderers: host?.renderers ?? [],
    customChoreographies: host?.choreographies ?? [],
    templates: templates ?? [],
  })
    .filter(finding => !LINT_RULES_CHECKED_BY_ELIGIAN.includes(finding.code))
    .map(finding => ({
      severity: finding.severity,
      rule: finding.code,
      message: finding.message,
      path: finding.path,
      location: locateConfigPath(map, config, finding.path),
    }));
}
