/**
 * Everything beyond the validation, in the language server (spec 069): the program checks
 * (`checkProgram`) of each program and the analysis of the folder (`analyze`), the same as in
 * `eligian check`. It runs a while after the last validation, on the documents as they are in the
 * editor; other files are read from disk, so what changed in one shows when it is saved.
 *
 * Settings `eligian.validation.*`. A program with errors is not compiled, so only its stylesheets
 * are checked.
 */
import * as fs from 'node:fs';
import {
  type AnalysisParams,
  analyze,
  type CheckDiagnostic,
  codeAndLine,
  type EligianServices,
  findingsToParams,
  getCssImportPaths,
  ignoreFindings,
  ignoresIn,
  isProgram,
  isSilenced,
  type Program,
  rulesRun,
  stripImportQuotes,
  tryCompileProgramWithMap,
} from '@eligian/language';
import { checkProgram } from '@eligian/language/program-checks';
import { type Disposable, DocumentState, type LangiumDocument, URI } from 'langium';

/** Milliseconds between the last validation and the analysis */
export const ANALYSIS_DELAY = 300;

/** The left side of a diff (`git:`) is the same file once more, not another program. */
const isEligian = ({ uri }: LangiumDocument) =>
  uri.scheme === 'file' && uri.path.endsWith('.eligian');
const fileUri = (file: string) => URI.file(file).toString();
const hasErrors = ({ diagnostics, parseResult }: LangiumDocument) =>
  parseResult.lexerErrors.length > 0 ||
  parseResult.parserErrors.length > 0 ||
  (diagnostics ?? []).some(({ severity }) => severity === 1);

/** What the program checks find in a program document. */
function checkDocument(
  services: EligianServices,
  document: LangiumDocument,
  program: Program
): readonly CheckDiagnostic[] {
  const file = document.uri.fsPath;
  const documents = services.shared.workspace.LangiumDocuments;
  const read = (path: string): string | undefined => {
    // A program or a library as it is in the editor, saved or not
    const open = path.endsWith('.eligian') ? documents.getDocument(URI.file(path)) : undefined;
    if (open) return open.textDocument.getText();
    try {
      return fs.readFileSync(path, 'utf-8');
    } catch {
      return undefined;
    }
  };
  const checks = services.validation.Settings.programChecks;
  const needsConfig = checks.some(check => check !== 'css') && !hasErrors(document);
  const compiled = needsConfig ? tryCompileProgramWithMap(program, file) : undefined;
  return checkProgram(
    {
      file,
      compiled: compiled && { ...compiled, program },
      cssFiles: getCssImportPaths(program).map(stripImportQuotes),
      read,
      programs: documents.all
        .filter(isEligian)
        .map(({ uri }) => uri.fsPath)
        .toArray(),
    },
    checks
  );
}

/** Run the analysis after every validation, and send what changed. */
export function registerAnalysis(
  services: EligianServices,
  send: (params: AnalysisParams) => void,
  delay = ANALYSIS_DELAY
): Disposable {
  const { DocumentBuilder, LangiumDocuments, WorkspaceManager } = services.shared.workspace;
  const { DocumentValidator, Settings } = services.validation;
  /** By program: kept until it is validated again */
  const checked = new Map<string, readonly CheckDiagnostic[]>();
  const sent = new Map<string, string>();
  let timer: ReturnType<typeof setTimeout> | undefined;

  const programFindings = (document: LangiumDocument): readonly CheckDiagnostic[] => {
    const root = document.parseResult.value;
    if (!isProgram(root)) return [];
    const uri = document.uri.toString();
    const known = checked.get(uri);
    if (known) return known;
    try {
      const findings = checkDocument(services, document, root);
      checked.set(uri, findings);
      return findings;
    } catch (error) {
      // Extra information: it must never take the server down
      console.error(`[Analysis] the checks of ${uri} failed:`, error);
      return [];
    }
  };

  const findAll = (documents: readonly LangiumDocument[]): readonly AnalysisParams[] => {
    const folders = (WorkspaceManager.workspaceFolders ?? [])
      .map(({ uri }) => URI.parse(uri))
      .filter(({ scheme }) => scheme === 'file')
      .map(({ fsPath }) => fsPath);
    const analyzed = {
      documents,
      // Without a folder there may be other programs that use a library
      wholeProject: folders.length > 0,
      folders,
      kinds: Settings.analysisKinds,
    };
    const together = analyze({ ...analyzed, hasErrors });
    const rules = rulesRun(analyzed);
    const ignores = new Map(
      documents.map(({ uri, textDocument }) => [uri.toString(), ignoresIn(textDocument.getText())])
    );
    const isKept = (finding: CheckDiagnostic) =>
      !isSilenced(ignores.get(fileUri(finding.file)) ?? [], finding);
    const byUri = new Map(
      documents.map(document => [document.uri.toString(), [...programFindings(document)]])
    );
    // A finding in a file of translations or a picture goes with that file
    for (const finding of together) {
      const uri = fileUri(finding.file);
      byUri.set(uri, [...(byUri.get(uri) ?? []), finding]);
    }
    for (const document of documents.filter(document => !hasErrors(document))) {
      const findings = byUri.get(document.uri.toString())!;
      const own = findings.filter(({ file }) => fileUri(file) === document.uri.toString());
      const silenced = DocumentValidator.silencedIn(document).map(codeAndLine);
      findings.push(
        ...ignoreFindings(
          document.uri.fsPath,
          document.textDocument.getText(),
          [...own, ...silenced],
          {
            isProgram: isProgram(document.parseResult.value),
            checks: Settings.programChecks,
            rules,
            selectorNotInLayout: Settings.selectorNotInLayout,
            types: Settings.types,
          }
        )
      );
    }
    return [...byUri].map(([uri, findings]) =>
      findingsToParams(uri, findings.filter(isKept), fileUri)
    );
  };

  const run = () => {
    const documents = LangiumDocuments.all.filter(isEligian).toArray();
    // Another build is under way: its validation schedules the analysis again
    if (documents.some(({ state }) => state < DocumentState.Linked)) return;
    try {
      const results = findAll(documents);
      const gone = [...sent.keys()].filter(uri => results.every(r => r.programUri !== uri));
      for (const params of [...results, ...gone.map(programUri => ({ programUri, files: [] }))]) {
        const text = JSON.stringify(params.files);
        if (text === (sent.get(params.programUri) ?? '[]')) continue;
        if (params.files.length > 0) sent.set(params.programUri, text);
        else sent.delete(params.programUri);
        send(params);
      }
    } catch (error) {
      console.error('[Analysis] failed:', error);
    }
  };
  const schedule = () => {
    clearTimeout(timer);
    timer = setTimeout(run, delay);
  };

  const validated = DocumentBuilder.onDocumentPhase(DocumentState.Validated, document => {
    if (!isEligian(document)) return;
    checked.delete(document.uri.toString());
    // A class that nothing used may be used by what changed in another program or a library
    for (const [uri, findings] of checked) {
      if (findings.some(({ code }) => code === 'css-unused-class')) checked.delete(uri);
    }
    schedule();
  });
  const updated = DocumentBuilder.onUpdate((_changed, deleted) => {
    for (const uri of deleted) checked.delete(uri.toString());
    schedule();
  });
  return {
    dispose: () => {
      validated.dispose();
      updated.dispose();
      clearTimeout(timer);
    },
  };
}
