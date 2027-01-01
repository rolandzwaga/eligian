import type { IOperationExecution, IOperationObserver, IOperationRun } from 'eligius';
import type { TracedOperation, TracedValue } from '../protocol.js';
import type { ElementHistory, Moment } from './element-history.js';
import { preview } from './preview.js';

const MAX_OPERATIONS = 5000;
/** The most operations of one answer; the next poll gets the rest */
const MAX_BATCH = 400;
/** The most properties shown of the operation data */
const MAX_VALUES = 40;

type Mutable<T> = { -readonly [K in keyof T]: T[K] };
type Snapshot = ReadonlyMap<string, unknown>;

interface RunState {
  readonly id: number;
  readonly caller: number | null;
  readonly depth: number;
  /** The call that is in no called action itself */
  readonly outermost: TracedOperation | null;
  /** The operation that runs now: those of one run never overlap */
  current?: { readonly operation: Mutable<TracedOperation>; readonly before: Snapshot };
}

export interface RecordedEngine {
  readonly id: number;
  readonly at: () => Moment;
}

/** The own properties, without running a getter. */
function snapshot(data: object | undefined): Snapshot {
  const values = new Map<string, unknown>();
  for (const [key, property] of Object.entries(Object.getOwnPropertyDescriptors(data ?? {}))) {
    if (property.enumerable) values.set(key, property.value);
    if (values.size === MAX_VALUES) break;
  }
  return values;
}

const textIn = (values: Snapshot, key: string) =>
  values.has(key) ? preview(values.get(key)) : null;

/**
 * Keeps the last operations the engines ran, as text. The live operation data is held only while
 * its operation runs, to see what it changed.
 */
export class Recorder {
  private readonly runs = new WeakMap<IOperationRun, RunState>();
  private operations: Mutable<TracedOperation>[] = [];
  private seq = 0;
  private revision = 0;
  private lastRun = 0;
  private lastDropped = 0;

  constructor(
    private readonly elements: ElementHistory,
    /** Between this many operations and twice as many are kept */
    private readonly limit = MAX_OPERATIONS
  ) {}

  observerOf(engine: RecordedEngine): IOperationObserver {
    return {
      beforeOperation: (execution, data) => {
        const operation = this.begin(engine, execution, snapshot(data));
        this.elements.begin(operation, data, this.stateOf(execution.run).outermost);
      },
      afterOperation: (execution, data) => {
        this.elements.end();
        const state = this.runs.get(execution.run);
        if (!state?.current) return;
        const { operation, before } = state.current;
        state.current = undefined;
        operation.status = 'done';
        operation.values = compare(operation.values, before, snapshot(data));
        operation.revision = ++this.revision;
      },
      operationFailed: (execution, error) => {
        this.elements.end();
        // Without a `beforeOperation` when its configured data was refused
        const operation =
          this.runs.get(execution.run)?.current?.operation ??
          this.begin(engine, execution, new Map());
        const state = this.runs.get(execution.run);
        if (state) state.current = undefined;
        operation.status = 'failed';
        operation.error = preview(error);
        operation.revision = ++this.revision;
      },
    };
  }

  /** What changed after `revision`, by revision. */
  after(revision: number): { operations: TracedOperation[]; operationsMissed: boolean } {
    if (revision >= this.revision) return { operations: [], operationsMissed: false };
    const operations = this.operations
      .filter(operation => operation.revision > revision)
      .sort((a, b) => a.revision - b.revision)
      .slice(0, MAX_BATCH);
    return { operations, operationsMissed: this.lastDropped > revision };
  }

  /** Everything that is kept, in the order it started. */
  all(): { operations: readonly TracedOperation[]; missed: boolean } {
    return { operations: [...this.operations], missed: this.lastDropped > 0 };
  }

  /** The operations that have not ended, by their place in the program. */
  running(): string[] {
    return this.operations
      .filter(({ status }) => status === 'running')
      .map(({ actionId, phase, index }) => `${actionId} ${phase} ${index}`);
  }

  /** The recording stops: the engines report nothing more about what still runs. */
  stop(): void {
    for (const operation of this.operations) {
      if (operation.status !== 'running') continue;
      operation.status = 'unfollowed';
      operation.revision = ++this.revision;
    }
  }

  private begin(
    engine: RecordedEngine,
    { run, operation, index }: IOperationExecution,
    before: Snapshot
  ): Mutable<TracedOperation> {
    const state = this.stateOf(run);
    const own = new Set(Object.keys(operation.operationData ?? {}));
    const traced: Mutable<TracedOperation> = {
      seq: ++this.seq,
      revision: ++this.revision,
      engine: engine.id,
      time: performance.now(),
      ...engine.at(),
      run: state.id,
      caller: state.caller,
      depth: state.depth,
      actionId: String(run.action.id),
      actionName: String(run.action.name),
      phase: run.phase,
      index,
      name: operation.systemName,
      status: 'running',
      error: null,
      values: [...before.keys()].map(key => ({
        key,
        before: textIn(before, key),
        after: null,
        own: own.has(key),
      })),
    };
    state.current = { operation: traced, before };
    this.operations.push(traced);
    // Dropped in halves: `shift` for every operation of a long loop would be slow
    if (this.operations.length > this.limit * 2) {
      const dropped = this.operations.splice(0, this.limit);
      this.lastDropped = Math.max(...dropped.map(({ revision }) => revision));
    }
    return traced;
  }

  private stateOf(run: IOperationRun): RunState {
    let state = this.runs.get(run);
    if (!state) {
      const caller = run.caller && this.runs.get(run.caller.run);
      state = {
        id: ++this.lastRun,
        caller: caller?.current?.operation.seq ?? null,
        depth: caller ? caller.depth + 1 : 0,
        outermost: caller?.outermost ?? caller?.current?.operation ?? null,
      };
      this.runs.set(run, state);
    }
    return state;
  }
}

function compare(
  values: readonly TracedValue[],
  before: Snapshot,
  after: Snapshot
): readonly TracedValue[] {
  const kept = values.map(value => {
    const current = after.get(value.key);
    // The same number or text needs no second look; the same object can have changed
    const same = after.has(value.key) && current === before.get(value.key);
    const unchanged = same && (typeof current !== 'object' || current === null);
    return { ...value, after: unchanged ? value.before : textIn(after, value.key) };
  });
  const added = [...after.keys()]
    .filter(key => !before.has(key))
    .map(key => ({ key, before: null, after: textIn(after, key), own: false }));
  return [...kept, ...added];
}
