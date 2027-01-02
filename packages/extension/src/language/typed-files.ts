import { type createEligianServices, type Program, setHostTypesReader } from '@eligian/language';
import { createHostTypesReader, installedEligian } from '@eligian/language/host-types';
import type { LangiumDocument } from 'langium';
import { createRevalidation } from './revalidation.js';

const hasHostModule = ({ parseResult }: LangiumDocument): boolean =>
  ((parseResult.value as Partial<Program>).statements ?? []).some(
    ({ $type }) => $type === 'ExtensionsImport'
  );

const loadsJson = ({ textDocument }: LangiumDocument): boolean =>
  textDocument.getText().includes('loadJson');

/**
 * What the language server does when a file changed that gives types (spec 070): the programs that
 * may use it are validated again. What was read of a file is kept until the file itself changes, so
 * it is enough to know the kind.
 */
export function createTypedFilesHandlers(
  shared: ReturnType<typeof createEligianServices>['shared']
): { readonly onHostTypes: () => Promise<void>; readonly onDataFiles: () => Promise<void> } {
  const reader = createHostTypesReader(installedEligian);
  const revalidate = createRevalidation(shared);
  const validate = (uses: (document: LangiumDocument) => boolean) =>
    revalidate(
      shared.workspace.LangiumDocuments.all
        .filter(uses)
        .map(({ uri }) => uri.toString())
        .toArray()
    );
  return {
    /**
     * Reads the types of host modules from now on. The extension asks for it in a trusted workspace
     * only: the TypeScript is the one that the `eligian` of the project brings, and that is code of
     * the workspace.
     */
    onHostTypes: () => {
      setHostTypesReader(reader);
      return validate(hasHostModule);
    },
    onDataFiles: () => validate(loadsJson),
  };
}
