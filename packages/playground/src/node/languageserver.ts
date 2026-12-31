/**
 * `vscode-languageserver/node` in a worker: the same connection, over the messages of the worker in
 * place of a pipe.
 */
import {
  BrowserMessageReader,
  BrowserMessageWriter,
  createConnection as connect,
  type ProposedFeatures,
} from 'vscode-languageserver/browser';

export * from 'vscode-languageserver/browser';

const worker = self as unknown as ConstructorParameters<typeof BrowserMessageReader>[0];

export const createConnection = (features: typeof ProposedFeatures.all) =>
  connect(features, new BrowserMessageReader(worker), new BrowserMessageWriter(worker));
