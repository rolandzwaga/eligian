/**
 * The CSS check (`@eligian/language/css-check`) in the language server: the same as in
 * `eligian check`, but for programs with errors too, so the warnings stay while you type. The
 * stylesheets are read from disk, so what changed in one shows when it is saved: that validates
 * its programs again. Setting `eligian.validation.css`.
 */

import * as fs from 'node:fs';
import {
  type CssCheckParams,
  cssFindingsToParams,
  type EligianServices,
  getCssImportPaths,
  type Program,
  stripImportQuotes,
} from '@eligian/language';
import { checkProgramCss } from '@eligian/language/css-check';
import { type Disposable, type LangiumDocument, URI } from 'langium';
import { registerProgramCheck } from './program-checks.js';

/** Milliseconds between a program's last validation and the check of its CSS */
export const CSS_CHECK_DELAY = 400;

/** The CSS findings of a program document (none when the check is off). */
export function checkDocumentCss(
  services: EligianServices,
  document: LangiumDocument
): CssCheckParams {
  const programUri = document.uri.toString();
  if (!services.validation.Settings.css) return { programUri, files: [] };
  const documents = services.shared.workspace.LangiumDocuments;
  const read = (file: string): string | undefined => {
    // A program or a library as it is in the editor, saved or not
    const open = file.endsWith('.eligian') ? documents.getDocument(URI.file(file)) : undefined;
    if (open) return open.textDocument.getText();
    try {
      return fs.readFileSync(file, 'utf-8');
    } catch {
      return undefined;
    }
  };
  const cssFiles = getCssImportPaths(document.parseResult.value as Program).map(stripImportQuotes);
  return cssFindingsToParams(
    programUri,
    checkProgramCss(document.uri.fsPath, cssFiles, { read }),
    file => URI.file(file).toString()
  );
}

/** Check the CSS of every program after its validation and send the findings. */
export function registerCssCheck(
  services: EligianServices,
  send: (params: CssCheckParams) => void,
  delay = CSS_CHECK_DELAY
): Disposable {
  // A class that nothing uses may be used by the next edit of another program or a library
  const withUnused = new Set<string>();
  return registerProgramCheck(
    services,
    { name: 'CSS check', delay, check: checkDocumentCss, dependent: () => withUnused },
    params => {
      const unused = params.files.some(({ diagnostics }) =>
        diagnostics.some(({ code }) => code === 'css-unused-class')
      );
      if (unused) withUnused.add(params.programUri);
      else withUnused.delete(params.programUri);
      send(params);
    }
  );
}
