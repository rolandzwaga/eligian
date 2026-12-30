import type { createEligianServices } from '@eligian/language';
import { isOperationCancelled } from 'langium';
import { URI } from 'vscode-uri';

type SharedServices = ReturnType<typeof createEligianServices>['shared'];

/**
 * Validates again the loaded documents that import a changed asset file, in one build.
 *
 * It takes its turn in the workspace lock, like a change by typing. A newer change cancels it;
 * the documents stay marked as changed, so the build of that change includes them.
 */
export const createRevalidation =
  ({ workspace }: SharedServices) =>
  async (documentUris: readonly string[]): Promise<void> => {
    const uris = [...new Set(documentUris)]
      .map(uri => URI.parse(uri))
      .filter(uri => workspace.LangiumDocuments.hasDocument(uri));
    if (uris.length === 0) return;
    try {
      await workspace.WorkspaceLock.write(token =>
        workspace.DocumentBuilder.update(uris, [], token)
      );
    } catch (error) {
      if (!isOperationCancelled(error)) console.error('[revalidation] failed:', error);
    }
  };
