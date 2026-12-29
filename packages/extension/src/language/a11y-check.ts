/**
 * The accessibility check (`checkProgramAccessibility`) in the language server: the same as in
 * `eligian check`, for every program without errors, compiled in memory. The layout, the
 * stylesheets and the host module are read from disk, so what changed in one shows when it is
 * saved. Setting `eligian.validation.accessibility`.
 */
import {
  A11Y_CHECK_SOURCE,
  checkProgramAccessibility,
  cssFindingsToParams,
  type EligianServices,
  type EligiusLintParams,
} from '@eligian/language';
import { type Disposable, type LangiumDocument, URI } from 'langium';
import { compileClean, registerProgramCheck } from './program-checks.js';

/** Milliseconds between a program's last validation and the check of its accessibility */
export const A11Y_CHECK_DELAY = 400;

/** The accessibility findings of a program document (none when it has errors or the check is off). */
export function checkDocumentAccessibility(
  services: EligianServices,
  document: LangiumDocument
): EligiusLintParams {
  const compiled = services.validation.Settings.accessibility ? compileClean(document) : undefined;
  return cssFindingsToParams(
    document.uri.toString(),
    compiled ? checkProgramAccessibility(document.uri.fsPath, compiled) : [],
    file => URI.file(file).toString(),
    A11Y_CHECK_SOURCE
  );
}

/** Check the accessibility of every program after its validation and send the findings. */
export function registerAccessibilityCheck(
  services: EligianServices,
  send: (params: EligiusLintParams) => void,
  delay = A11Y_CHECK_DELAY
): Disposable {
  return registerProgramCheck(
    services,
    { name: 'Accessibility check', delay, check: checkDocumentAccessibility },
    send
  );
}
