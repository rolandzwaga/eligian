import { type createEligianServices, type Program, setHostTypesReader } from '@eligian/language';
import { createHostTypesReader, installedEligian } from '@eligian/language/host-types';
import { createRevalidation } from './revalidation.js';

const hasHostModule = (root: unknown): boolean =>
  ((root as Partial<Program> | undefined)?.statements ?? []).some(
    ({ $type }) => $type === 'ExtensionsImport'
  );

/**
 * Reads the types of host modules from now on, and validates the programs that have one again. The
 * extension asks for it in a trusted workspace only: the TypeScript is the one that the `eligian`
 * of the project brings, and that is code of the workspace.
 */
export function createHostTypesHandler(
  shared: ReturnType<typeof createEligianServices>['shared']
): () => Promise<void> {
  const reader = createHostTypesReader(installedEligian);
  const revalidate = createRevalidation(shared);
  return () => {
    setHostTypesReader(reader);
    return revalidate(
      shared.workspace.LangiumDocuments.all
        .filter(({ parseResult }) => hasHostModule(parseResult.value))
        .map(({ uri }) => uri.toString())
        .toArray()
    );
  };
}
