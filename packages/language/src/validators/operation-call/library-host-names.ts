import type { ValidationAcceptor } from 'langium';
import type { LibraryImport } from '../../generated/ast.js';
import type { LibraryHostNameUse } from '../../utils/library-host-names.js';
import { diagnosticCode } from '../codes.js';
import { type NamedHostKind, unknownHostNameMessage } from './host-name-message.js';

/** The diagnostic code of an undeclared name, by kind. */
const UNKNOWN_CODES = {
  renderer: 'unknown-renderer',
  choreography: 'unknown-choreography',
  controller: 'unknown_controller',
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
  const reported = new Set<string>();
  for (const use of uses) {
    if (use.libraryImport !== node) continue;
    if (use.name !== '' && (declared.includes(use.name) || builtIn.includes(use.name))) continue;
    const key = `${node.actions.indexOf(use.entry)}:${use.name}`;
    if (reported.has(key)) continue;
    reported.add(key);
    accept(
      'error',
      unknownHostNameMessage(
        kind,
        use.name,
        declared,
        modulePath,
        ` in action '${use.action.name}' (${use.libraryPath})`,
        builtIn
      ),
      { node: use.entry, data: { code: diagnosticCode(UNKNOWN_CODES[kind]) } }
    );
  }
}
