/** Connects the editor with the language server and the compiler in the worker (../worker.ts) */
import {
  formatKeymap,
  hoverTooltips,
  LSPClient,
  serverCompletion,
  serverDiagnostics,
  signatureHelp,
  type Transport,
} from '@codemirror/lsp-client';
import { keymap } from '@codemirror/view';
import type { Diagnostic } from 'vscode-languageserver';
import type { EligiusLintParams } from '../../../language/src/lsp/eligius-lint-notifications.js';
import type { FromWorker, ToWorker } from '../protocol.js';

export interface WorkerConnection {
  readonly client: LSPClient;
  readonly send: (message: ToWorker) => void;
  readonly compile: (path: string, media: string) => Promise<FromWorker>;
}

/** What the server asks of the editor: no settings of its own, and yes to the rest */
const answerTo = ({ method, params }: { method: string; params?: { items?: unknown[] } }) =>
  method === 'workspace/configuration' ? (params?.items ?? []).map(() => null) : null;

export function connectWorker(
  address: string,
  onDiagnostics: (uri: string, diagnostics: readonly Diagnostic[]) => void,
  /** What nothing uses, in a file and the translations that it reaches */
  onUnused: (uri: string, files: EligiusLintParams['files']) => void
): WorkerConnection {
  const worker = new Worker(address);
  const compiling = new Map<number, (answer: FromWorker) => void>();
  const handlers = new Set<(message: string) => void>();
  let ids = 0;

  worker.addEventListener('message', ({ data }) => {
    if (data.playground) {
      compiling.get(data.id)?.(data);
      compiling.delete(data.id);
    } else if (data.method && data.id !== undefined) {
      worker.postMessage({ jsonrpc: '2.0', id: data.id, result: answerTo(data) });
    } else {
      const message = JSON.stringify(data);
      for (const handler of handlers) handler(message);
    }
  });

  const transport: Transport = {
    send: message => worker.postMessage(JSON.parse(message)),
    subscribe: handler => handlers.add(handler),
    unsubscribe: handler => handlers.delete(handler),
  };
  const client = new LSPClient({
    // The first answer comes when the worker is loaded and has built its workspace
    timeout: 60_000,
    unhandledNotification: () => {},
    notificationHandlers: {
      'textDocument/publishDiagnostics': (_, { uri, diagnostics }) => {
        onDiagnostics(uri, diagnostics);
        // The editor marks them as well
        return false;
      },
      'eligian/analysis': (_, { programUri, files }: EligiusLintParams) => {
        onUnused(programUri, files);
        return true;
      },
    },
    extensions: [
      serverCompletion(),
      serverDiagnostics(),
      hoverTooltips(),
      signatureHelp(),
      keymap.of([...formatKeymap]),
    ],
  }).connect(transport);

  return {
    client,
    send: message => worker.postMessage(message),
    compile: (path, media) =>
      new Promise(done => {
        compiling.set(++ids, done);
        const message: ToWorker = { playground: 'compile', id: ids, path, media };
        worker.postMessage(message);
      }),
  };
}
