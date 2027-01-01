/**
 * The `vscode` of every spec (see vitest.config.ts): the values of the API as VS Code has them,
 * with its own `Uri`. A spec adds only what it observes, over a copy of this module:
 *
 *   vi.mock('vscode', async importOriginal => ({
 *     ...(await importOriginal<typeof import('vscode')>()),
 *     window: { showErrorMessage },
 *   }));
 */
import { URI, Utils } from 'vscode-uri';

export const Uri = {
  file: URI.file,
  parse: URI.parse,
  from: URI.from,
  joinPath: Utils.joinPath,
};

const disposable = () => ({ dispose: () => {} });

export const Disposable = {
  from: (...items: readonly { dispose(): unknown }[]) => ({
    dispose: () => {
      for (const item of items) item.dispose();
    },
  }),
};

export class Position {
  constructor(
    readonly line: number,
    readonly character: number
  ) {}

  translate(lines = 0, characters = 0): Position {
    return new Position(this.line + lines, this.character + characters);
  }
}

export class Range {
  readonly start: Position;
  readonly end: Position;

  constructor(start: Position, end: Position);
  constructor(startLine: number, startCharacter: number, endLine: number, endCharacter: number);
  constructor(a: Position | number, b: Position | number, endLine = 0, endCharacter = 0) {
    this.start = typeof a === 'number' ? new Position(a, b as number) : a;
    this.end = typeof b === 'number' ? new Position(endLine, endCharacter) : b;
  }
}

export class Selection extends Range {
  constructor(
    readonly anchor: Position,
    readonly active: Position
  ) {
    super(anchor, active);
  }
}

export class WorkspaceEdit {
  readonly replaced: { readonly uri: URI; readonly range: Range; readonly text: string }[] = [];

  replace(uri: URI, range: Range, text: string): void {
    this.replaced.push({ uri, range, text });
  }
}

export class EventEmitter<T> {
  private readonly listeners = new Set<(event: T) => unknown>();

  readonly event = (listener: (event: T) => unknown) => {
    this.listeners.add(listener);
    return { dispose: () => void this.listeners.delete(listener) };
  };

  fire(event: T): void {
    for (const listener of this.listeners) listener(event);
  }

  dispose(): void {
    this.listeners.clear();
  }
}

export class RelativePattern {
  constructor(
    readonly base: unknown,
    readonly pattern: string
  ) {}
}

export class Location {
  constructor(
    readonly uri: URI,
    readonly range: Range
  ) {}
}

export const DiagnosticSeverity = { Error: 0, Warning: 1, Information: 2, Hint: 3 };

export class Diagnostic {
  code?: string | number;
  source?: string;

  constructor(
    readonly range: Range,
    readonly message: string,
    readonly severity = DiagnosticSeverity.Error
  ) {}
}

export class DiagnosticRelatedInformation {
  constructor(
    readonly location: Location,
    readonly message: string
  ) {}
}

export class DocumentLink {
  tooltip?: string;

  constructor(
    readonly range: Range,
    readonly target?: URI
  ) {}
}

export class CodeLens {
  constructor(
    readonly range: Range,
    readonly command?: unknown
  ) {}
}

export class ProcessExecution {
  constructor(
    readonly process: string,
    readonly args: readonly string[],
    readonly options?: unknown
  ) {}
}

export class Task {
  constructor(
    readonly definition: unknown,
    readonly scope: unknown,
    readonly name: string,
    readonly source: string,
    readonly execution?: unknown
  ) {}
}

export const ViewColumn = { Active: -1, Beside: -2 };
export const ProgressLocation = { SourceControl: 1, Window: 10, Notification: 15 };
export const TextEditorRevealType = { Default: 0, InCenter: 1, InCenterIfOutsideViewport: 2 };
export const TaskRevealKind = { Always: 1, Silent: 2, Never: 3 };
export const TaskPanelKind = { Shared: 1, Dedicated: 2, New: 3 };

/** A watcher that never fires, for the `workspace` of a spec too */
export const createFileSystemWatcher = () => ({
  onDidCreate: disposable,
  onDidChange: disposable,
  onDidDelete: disposable,
  dispose: () => {},
});

export const workspace = {
  getWorkspaceFolder: () => undefined,
  createFileSystemWatcher,
};
