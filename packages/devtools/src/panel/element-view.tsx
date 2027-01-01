/** The *Eligius* sidebar of the Elements panel: which operations worked on the chosen element. */
import type { ElementEntry, ElementResponse } from '../protocol.js';
import type { ElementSession } from './element-session.js';
import { formatShort, statusText } from './layout.js';
import { EditorChoice, placeOf, SourceLink } from './source-link.js';

export function ElementView({ session }: { session: ElementSession }) {
  const status = session.status.value;
  const response = session.response.value;
  if (status === 'no-agent') {
    return (
      <Notice session={session}>Reload the page to see which operations work on an element.</Notice>
    );
  }
  if (!response) return <p class="notice quiet">Connecting to the page…</p>;
  const { element, recording, engines } = response;
  if (!recording && (element?.entries.length ?? 0) === 0) {
    return (
      <Notice session={session}>
        {engines === 0
          ? 'No presentation on this page has reported to this tool.'
          : 'Record to see which operations work on an element. It slows the presentation down.'}
      </Notice>
    );
  }
  return (
    <main class="element">
      <header class="toolbar">
        <button
          type="button"
          class={recording ? 'recording' : undefined}
          onClick={() => session.record(!recording)}
        >
          {recording ? 'Stop recording' : 'Record'}
        </button>
        <ReloadButton session={session} />
        {session.sources.value !== null && <EditorChoice />}
      </header>
      {element ? (
        <History session={session} element={element} />
      ) : (
        <p class="notice quiet">Choose an element of the page.</p>
      )}
    </main>
  );
}

const ReloadButton = ({ session }: { session: ElementSession }) => (
  <button
    type="button"
    title="Record from the first operation of the presentation"
    onClick={session.reloadAndRecord}
  >
    Reload and record
  </button>
);

function Notice({ session, children }: { session: ElementSession; children: string }) {
  return (
    <main class="notice">
      <p>{children}</p>
      <ReloadButton session={session} />
    </main>
  );
}

interface HistoryProps {
  readonly session: ElementSession;
  readonly element: NonNullable<ElementResponse['element']>;
}

function History({ session, element: { label, entries, missed } }: HistoryProps) {
  return (
    <section class="history" aria-label="Element history">
      <h1>{label}</h1>
      {entries.length === 0 ? (
        <p class="quiet">
          Nothing has worked on this element since the recording started. “Reload and record” starts
          with the first operation. An element around this one can have a history of its own.
        </p>
      ) : (
        <p class="quiet">Newest first{missed && ', older entries were dropped'}</p>
      )}
      <ol>
        {[...entries].reverse().map(entry => (
          <Entry key={entry.order} session={session} entry={entry} />
        ))}
      </ol>
    </section>
  );
}

type Place = NonNullable<ElementEntry['calledFrom']>;

function Entry({ session, entry }: { session: ElementSession; entry: ElementEntry }) {
  const { operation, calledFrom, position, changes } = entry;
  const link = ({ actionId, phase, index }: Place) => (
    <SourceLink session={session} place={placeOf(session.sources.value, actionId, phase, index)} />
  );
  return (
    <li>
      <div>
        {operation ? (
          <>
            <b>{operation.name}</b> {link(operation)}{' '}
            <span class="quiet">
              {operation.actionName} {operation.phase}
            </span>
            {operation.status !== 'done' && <em> {statusText(operation)}</em>}
          </>
        ) : (
          <b
            class="quiet"
            title="A controller, a renderer, or a script of the page. No operation was at work."
          >
            Outside an operation
          </b>
        )}
        {position !== null && <span class="quiet"> at {formatShort(position)}</span>}
      </div>
      {calledFrom && (
        <p class="quiet">
          called from {calledFrom.actionName} {calledFrom.phase} {link(calledFrom)}
        </p>
      )}
      {operation?.error && <p class="failure">{operation.error}</p>}
      {changes.length === 0 && operation?.status === 'done' && <p class="quiet">No change seen</p>}
      {changes.map(({ what, text, times }, index) => (
        <p key={index} class="change">
          <span class="quiet">{what}</span> {text}
          {times > 1 && <span class="quiet"> ({times} times)</span>}
        </p>
      ))}
    </li>
  );
}
