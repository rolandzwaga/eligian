import { createEligianServices } from '@eligian/language';
import { EmptyFileSystem, URI } from 'langium';
import { afterEach, describe, expect, test, vi } from 'vitest';
import { createRevalidation } from '../revalidation.js';

/** Loaded documents a and b, and the updates that the builder gets. */
function setup() {
  const { shared } = createEligianServices(EmptyFileSystem);
  const { DocumentBuilder, LangiumDocuments, LangiumDocumentFactory } = shared.workspace;
  const uris = ['file:///w/a.eligian', 'file:///w/b.eligian'];
  for (const uri of uris) {
    LangiumDocuments.addDocument(LangiumDocumentFactory.fromString('', URI.parse(uri)));
  }
  const update = vi.spyOn(DocumentBuilder, 'update').mockResolvedValue();
  return { shared, uris, update, revalidate: createRevalidation(shared) };
}

describe('revalidation after a change of an asset file', () => {
  afterEach(() => vi.restoreAllMocks());

  test('one build for all loaded importers, that a newer change can cancel', async () => {
    const { uris, update, revalidate } = setup();
    await revalidate([...uris, uris[0], 'file:///w/closed.eligian']);
    expect(update).toHaveBeenCalledTimes(1);
    const [changed, deleted, token] = update.mock.calls[0];
    expect(changed.map(String)).toEqual(uris);
    expect(deleted).toEqual([]);
    expect(token?.isCancellationRequested).toBe(false);
  });

  test('nothing loaded: no build', async () => {
    const { update, revalidate } = setup();
    await revalidate(['file:///w/closed.eligian']);
    expect(update).not.toHaveBeenCalled();
  });

  test('waits for a build that is running', async () => {
    const { shared, uris, update, revalidate } = setup();
    let finish = () => {};
    const running = shared.workspace.WorkspaceLock.write(
      () => new Promise<void>(resolve => (finish = resolve))
    );
    const done = revalidate(uris);
    await new Promise(resolve => setTimeout(resolve, 5));
    expect(update).not.toHaveBeenCalled();
    finish();
    await Promise.all([running, done]);
    expect(update).toHaveBeenCalledTimes(1);
  });

  test('a failed build is logged, not thrown', async () => {
    const { uris, update, revalidate } = setup();
    update.mockRejectedValue(new Error('no'));
    const log = vi.spyOn(console, 'error').mockImplementation(() => {});
    await revalidate(uris);
    expect(log).toHaveBeenCalledTimes(1);
  });
});
