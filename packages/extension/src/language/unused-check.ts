/**
 * What nothing uses (`analyze`, spec 069) in the language server: the same as in `eligian check`,
 * for every Eligian file of the folder that is open, a while after the last validation. An edit of
 * one file can change what is unused in another, so all of them are looked at together. Setting
 * `eligian.validation.unused`.
 */
import {
  ANALYSIS_SOURCE,
  analyze,
  cssFindingsToParams,
  type EligianServices,
  type EligiusLintParams,
} from '@eligian/language';
import { type Disposable, DocumentState, type LangiumDocument, URI } from 'langium';

/** Milliseconds between the last validation and the analysis */
export const UNUSED_CHECK_DELAY = 400;

const isEligian = ({ uri }: LangiumDocument) => uri.path.endsWith('.eligian');

/** The findings of every document that is ready, each with the translations it reaches. */
export function findUnused(services: EligianServices): EligiusLintParams[] {
  const { LangiumDocuments, WorkspaceManager } = services.shared.workspace;
  const documents = LangiumDocuments.all.filter(isEligian).toArray();
  // Another build is under way: its validation schedules the analysis again
  if (documents.some(({ state }) => state < DocumentState.Linked)) return [];
  const findings = services.validation.Settings.unused
    ? analyze({
        documents,
        // Without a folder there may be other programs that use a library
        wholeProject: (WorkspaceManager.workspaceFolders?.length ?? 0) > 0,
        hasErrors: ({ diagnostics }) => (diagnostics ?? []).some(({ severity }) => severity === 1),
      })
    : [];
  const fileUri = (file: string) => URI.file(file).toString();
  const byFile = new Map(documents.map(({ uri }) => [uri.toString(), [] as typeof findings]));
  // A finding in a file of translations goes with that file
  for (const finding of findings) {
    const uri = fileUri(finding.file);
    byFile.set(uri, [...(byFile.get(uri) ?? []), finding]);
  }
  return [...byFile].map(([uri, found]) =>
    cssFindingsToParams(uri, found, fileUri, ANALYSIS_SOURCE)
  );
}

/** Look for what is unused after every validation, and send what changed. */
export function registerUnusedCheck(
  services: EligianServices,
  send: (params: EligiusLintParams) => void,
  delay = UNUSED_CHECK_DELAY
): Disposable {
  const builder = services.shared.workspace.DocumentBuilder;
  const sent = new Map<string, string>();
  let timer: ReturnType<typeof setTimeout> | undefined;

  const run = () => {
    try {
      const results = findUnused(services);
      if (results.length === 0) return;
      const gone = [...sent.keys()].filter(uri => results.every(r => r.programUri !== uri));
      for (const params of [...results, ...gone.map(programUri => ({ programUri, files: [] }))]) {
        const text = JSON.stringify(params.files);
        if (text === (sent.get(params.programUri) ?? '[]')) continue;
        if (params.files.length > 0) sent.set(params.programUri, text);
        else sent.delete(params.programUri);
        send(params);
      }
    } catch (error) {
      // Extra information: it must never take the server down
      console.error('[Unused check] failed:', error);
    }
  };
  const schedule = () => {
    clearTimeout(timer);
    timer = setTimeout(run, delay);
  };

  const validated = builder.onDocumentPhase(DocumentState.Validated, document => {
    if (isEligian(document)) schedule();
  });
  const updated = builder.onUpdate(schedule);
  return {
    dispose: () => {
      validated.dispose();
      updated.dispose();
      clearTimeout(timer);
    },
  };
}
