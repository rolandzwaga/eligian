import type { ValidationAcceptor } from 'langium';
import type { ActionImport, LibraryImport } from '../../generated/ast.js';
import type { LibraryHostNameUse } from '../../utils/library-host-names.js';
import { diagnosticCode } from '../codes.js';
import { type NamedHostKind, unknownHostNameMessage } from './host-name-message.js';

/**
 * Reports on the entries of `node`, each `key` once per entry: a library action can be reached, and
 * have the same mistake, in more than one way.
 */
export const reportOnEntries = (node: LibraryImport, accept: ValidationAcceptor) => {
  const reported = new Set<string>();
  return (
    entry: ActionImport,
    key: string,
    severity: 'error' | 'warning',
    message: string,
    code: string
  ): void => {
    const once = `${node.actions.indexOf(entry)}:${key}`;
    if (reported.has(once)) return;
    reported.add(once);
    accept(severity, message, { node: entry, data: { code } });
  };
};

/** The diagnostic code of an undeclared name, by kind. */
const UNKNOWN_CODES = {
  renderer: 'unknown-renderer',
  choreography: 'unknown-choreography',
  controller: 'unknown_controller',
  function: 'unknown_host_function',
} as const;

/**
 * Reports the host names the library actions behind `node` use and the
 * program's extensions import does not declare, on the import entry, one per
 * entry and name. `builtIn` names need no declaration.
 */
export function reportLibraryHostNames(
  node: LibraryImport,
  kind: Exclude<NamedHostKind, 'operation'>,
  uses: readonly LibraryHostNameUse[],
  declared: readonly string[],
  modulePath: string | undefined,
  accept: ValidationAcceptor,
  builtIn: readonly string[] = []
): void {
  const report = reportOnEntries(node, accept);
  for (const use of uses) {
    if (use.libraryImport !== node) continue;
    if (use.name !== '' && (declared.includes(use.name) || builtIn.includes(use.name))) continue;
    report(
      use.entry,
      use.name,
      // As for a call in the program itself
      kind === 'function' ? 'warning' : 'error',
      unknownHostNameMessage(
        kind,
        use.name,
        declared,
        modulePath,
        ` in action '${use.action.name}' (${use.libraryPath})`,
        builtIn
      ),
      diagnosticCode(UNKNOWN_CODES[kind])
    );
  }
}
