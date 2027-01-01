/** The worker's side of protocol.ts */
import { compileWithMap } from '@eligian/language';
import { Cause, Effect, Exit } from 'effect';
import { forPage } from './for-page.js';
import { hostFor } from './host-module.js';
import { bytesOf, removeFile, setFile } from './node/files.js';
import type { FromWorker, ToWorker } from './protocol.js';

type Answer = Omit<FromWorker, 'playground' | 'id'>;

const messageOf = (failure: unknown): string =>
  (failure as { message?: string } | null)?.message ?? String(failure);

async function compile(path: string, media?: string): Promise<Answer> {
  const exit = await Effect.runPromiseExit(
    Effect.suspend(() => compileWithMap(bytesOf(path).toString('utf8'), { sourceUri: path }))
  );
  if (Exit.isSuccess(exit)) {
    if (media === undefined) return { compiled: exit.value };
    const { host, hostProblem } = await hostFor(path);
    return hostProblem ? { hostProblem } : { ...forPage(exit.value, path, media), host };
  }
  return { error: messageOf(Cause.squash(exit.cause)) };
}

async function receive(message: ToWorker): Promise<void> {
  if (message.playground === 'files') {
    for (const [path, content] of Object.entries(message.set ?? {})) setFile(path, content);
    for (const path of message.remove ?? []) removeFile(path);
    return;
  }
  const { id, path, media } = message;
  // The page waits for an answer, whatever goes wrong
  const answer = await compile(path, media).catch(error => ({ error: messageOf(error) }));
  self.postMessage({ playground: 'compiled', id, ...answer } satisfies FromWorker);
}

// Imported before the language server, so this listener is the first and can keep its messages to
// itself: the server's reader takes everything it gets for the protocol
self.addEventListener('message', event => {
  if (!event.data?.playground) return;
  event.stopImmediatePropagation();
  void receive(event.data);
});
