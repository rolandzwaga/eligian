import { useComputed, useSignal } from '@preact/signals';
import type { ComponentChildren } from 'preact';
import type { TracedOperation, TracedValue } from '../protocol.js';
import { filterOperations } from './filters.js';
import { useFollow } from './follow.js';
import { formatShort } from './layout.js';
import { dropsSelection, whatDroppedSelection } from './selection.js';
import type { Session } from './session.js';
import { chooseEditor, EDITORS, editor, placeOf, SourceLink } from './source-link.js';

/** More rows than this make the panel slow; the filter reaches the older ones. */
const MAX_ROWS = 500;

interface ViewProps {
  readonly session: Session;
  /** The tabs, in front of the view's own controls */
  readonly children?: ComponentChildren;
}

export function OperationView({ session, children }: ViewProps) {
  const text = session.view.operationFilter;
  const selected = useSignal<number | null>(null);
  const matches = useComputed(() => filterOperations(session.operations.value, text.value));
  const rows = matches.value.slice(-MAX_ROWS);
  const { list, onScroll } = useFollow(rows[rows.length - 1]?.seq);
  const recording = session.recording.value;
  const chosen = session.operations.value.find(({ seq }) => seq === selected.value);
  const select = (seq: number | null) => (selected.value = seq);

  return (
    <section class="events" aria-label="Operations">
      <header class="toolbar">
        {children}
        <button
          type="button"
          class={recording ? 'recording' : undefined}
          onClick={() => session.record(!recording)}
        >
          {recording ? 'Stop recording' : 'Record'}
        </button>
        <button
          type="button"
          title="Record from the first operation of the presentation"
          onClick={session.reloadAndRecord}
        >
          Reload and record
        </button>
        <input
          type="search"
          aria-label="Filter operations"
          placeholder="Filter: addClass -select failed"
          value={text.value}
          onInput={event => (text.value = event.currentTarget.value)}
        />
        <button type="button" onClick={session.clearOperations}>
          Clear
        </button>
        <span class="quiet">
          {matches.value.length > MAX_ROWS
            ? `last ${MAX_ROWS} of ${matches.value.length}`
            : `${matches.value.length} shown`}
          {session.operationsMissed.value && ', older operations were dropped'}
        </span>
        {session.sources.value !== null && <EditorChoice />}
      </header>
      <div class="split">
        <div class="rows" ref={list} onScroll={onScroll}>
          {rows.length === 0 ? (
            <Empty session={session} filtered={text.value.trim() !== ''} />
          ) : (
            <Rows rows={rows} selected={selected.value} onSelect={select} />
          )}
        </div>
        {chosen && (
          <OperationDetails
            session={session}
            operation={chosen}
            onSelect={select}
            onClose={() => select(null)}
          />
        )}
      </div>
    </section>
  );
}

function EditorChoice() {
  return (
    <label>
      Links open{' '}
      <select value={editor.value} onChange={event => chooseEditor(event.currentTarget.value)}>
        {Object.entries(EDITORS).map(([scheme, name]) => (
          <option key={scheme} value={scheme}>
            {name}
          </option>
        ))}
      </select>
    </label>
  );
}

function Empty({ session, filtered }: { session: Session; filtered: boolean }) {
  if (filtered && session.operations.value.length > 0) {
    return <p class="quiet">No operation matches the filter.</p>;
  }
  return session.recording.value ? (
    <p class="quiet">
      Recording. Play or seek to see the operations. Those that ran before are not in the list:
      “Reload and record” starts with the first one.
    </p>
  ) : (
    <p class="quiet">
      Record to see every operation with its data before and after. It slows the presentation down.
    </p>
  );
}

interface RowsProps {
  readonly rows: readonly TracedOperation[];
  readonly selected: number | null;
  readonly onSelect: (seq: number) => void;
}

/** The first row of every run is under the name of its action. */
function Rows({ rows, selected, onSelect }: RowsProps) {
  const named = new Set<number>();
  return (
    <ol class="operations">
      {rows.map(operation => {
        const first = !named.has(operation.run);
        named.add(operation.run);
        return (
          <li key={operation.seq} style={{ paddingLeft: `${operation.depth * 16}px` }}>
            {first && (
              <div class="run">
                {operation.actionName} <span class="quiet">{operation.phase}</span>{' '}
                <span class="quiet">{formatShort(operation.position)}</span>
              </div>
            )}
            <button
              type="button"
              class={operation.status === 'failed' ? 'operation error' : 'operation'}
              aria-pressed={operation.seq === selected}
              onClick={() => onSelect(operation.seq)}
            >
              <span class="quiet">{operation.index}</span> <b>{operation.name}</b>{' '}
              {operation.status !== 'done' && <em>{operation.status} </em>}
              {dropsSelection(operation) && <em>drops selectedElement </em>}
              <span class="quiet">{given(operation)}</span>
            </button>
          </li>
        );
      })}
    </ol>
  );
}

/** What the program gives the operation, as in `selector: ".title"`. */
const given = ({ values }: TracedOperation) =>
  values
    .filter(({ own }) => own)
    .map(({ key, before }) => `${key}: ${before}`)
    .join(', ');

interface DetailsProps {
  readonly session: Session;
  readonly operation: TracedOperation;
  readonly onSelect: (seq: number) => void;
  readonly onClose: () => void;
}

function OperationDetails({ session, operation, onSelect, onClose }: DetailsProps) {
  const { operations, sources } = session;
  const { actionId, actionName, phase, index, name, status, error, values, caller } = operation;
  const place = placeOf(sources.value, actionId, phase, index);
  const calledBy = operations.value.find(({ seq }) => seq === caller);
  const dropped = whatDroppedSelection(operations.value, operation);
  return (
    <aside class="operation-details" aria-label="Operation">
      <h3>
        {name} <SourceLink session={session} place={place} />
        <button type="button" onClick={onClose}>
          Close
        </button>
      </h3>
      <p class="quiet">
        Operation {index} of the {phase} operations of {actionName}
        {calledBy && (
          <>
            , called by{' '}
            <button type="button" class="link" onClick={() => onSelect(calledBy.seq)}>
              {calledBy.actionName}
            </button>
          </>
        )}
      </p>
      {error !== null && <p class="failure">{error}</p>}
      {dropped && (
        <p>
          There is no selectedElement:{' '}
          <button type="button" class="link" onClick={() => onSelect(dropped.seq)}>
            {dropped.name}
          </button>{' '}
          in {dropped.actionName} removed it.{' '}
          <SourceLink
            session={session}
            place={placeOf(sources.value, dropped.actionId, dropped.phase, dropped.index)}
          />
        </p>
      )}
      {values.length > 0 && (
        <table>
          <thead>
            <tr>
              <th>Data</th>
              <th>Before</th>
              <th>After</th>
            </tr>
          </thead>
          <tbody>
            {values.map(value => (
              <ValueRow key={value.key} value={value} ended={status === 'done'} />
            ))}
          </tbody>
        </table>
      )}
    </aside>
  );
}

function ValueRow({ value, ended }: { value: TracedValue; ended: boolean }) {
  const { key, before, after } = value;
  const changed = ended && before !== after;
  return (
    <tr class={changed ? 'changed' : undefined}>
      <td>{key}</td>
      <td>{before ?? '–'}</td>
      <td>{ended ? (after ?? 'removed') : '–'}</td>
    </tr>
  );
}
