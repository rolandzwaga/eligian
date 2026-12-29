/**
 * Checks of a whole program that are too slow for every key press: they run a
 * while after its last validation (a debounce: one run when typing pauses),
 * and send what they found to the extension.
 */
import {
  type EligianServices,
  type EligiusLintParams,
  isProgram,
  tryCompileProgramWithMap,
} from '@eligian/language';
import { type Disposable, DocumentState, type LangiumDocument, URI } from 'langium';

export interface ProgramCheck {
  /** For the log, when it fails */
  readonly name: string;
  /** Milliseconds between a program's last validation and the check */
  readonly delay: number;
  check(services: EligianServices, document: LangiumDocument): EligiusLintParams;
  /** The programs whose findings depend on the text of others: they are checked again with these */
  dependent?(): Iterable<string>;
}

/**
 * A program document compiled in memory, with the parsed program (nothing is written or bundled);
 * undefined when it has errors: it does not compile, and those come first.
 */
export function compileClean(document: LangiumDocument) {
  const program = document.parseResult.value;
  const clean =
    isProgram(program) &&
    document.parseResult.lexerErrors.length === 0 &&
    document.parseResult.parserErrors.length === 0 &&
    !(document.diagnostics ?? []).some(d => d.severity === 1);
  const compiled = clean ? tryCompileProgramWithMap(program, document.uri.fsPath) : undefined;
  return clean && compiled ? { ...compiled, program } : undefined;
}

/** Run a check for every Eligian program after its validation; a deleted program sends no findings. */
export function registerProgramCheck(
  services: EligianServices,
  { name, delay, check, dependent }: ProgramCheck,
  send: (params: EligiusLintParams) => void
): Disposable {
  const builder = services.shared.workspace.DocumentBuilder;
  const documents = services.shared.workspace.LangiumDocuments;
  const timers = new Map<string, ReturnType<typeof setTimeout>>();

  const run = (key: string) => {
    timers.delete(key);
    const document = documents.getDocument(URI.parse(key));
    // Another build is under way: its validation schedules the check again
    if (!document || document.state < DocumentState.Validated) return;
    if (!isProgram(document.parseResult.value)) return;
    try {
      send(check(services, document));
    } catch (error) {
      // The check is extra information: it must never take the server down
      console.error(`[${name}] failed:`, error);
    }
  };

  const schedule = (key: string) => {
    clearTimeout(timers.get(key));
    timers.set(
      key,
      setTimeout(() => run(key), delay)
    );
  };

  const validated = builder.onDocumentPhase(DocumentState.Validated, document => {
    if (!document.uri.path.endsWith('.eligian')) return;
    for (const key of new Set([document.uri.toString(), ...(dependent?.() ?? [])])) schedule(key);
  });
  const updated = builder.onUpdate((_changed, deleted) => {
    for (const uri of deleted) {
      const key = uri.toString();
      if (!key.endsWith('.eligian')) continue;
      clearTimeout(timers.get(key));
      timers.delete(key);
      send({ programUri: key, files: [] });
    }
  });

  return {
    dispose: () => {
      validated.dispose();
      updated.dispose();
      for (const timer of timers.values()) clearTimeout(timer);
      timers.clear();
    },
  };
}
