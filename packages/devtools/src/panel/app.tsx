import type { ComponentChildren } from 'preact';
import { EventView } from './event-view.js';
import { OperationView } from './operation-view.js';
import { CheckProgress, SeekCheckView } from './seek-check-view.js';
import type { Session } from './session.js';
import { TimelineView } from './timeline-view.js';
import { Toolbar } from './toolbar.js';

const VIEWS = {
  Events: EventView,
  Operations: OperationView,
  'Seek check': SeekCheckView,
} as const;

export function App({ session }: { session: Session }) {
  if (session.seekCheck.progress.value) return <CheckProgress session={session} />;
  if (session.status.value !== 'connected') return <Disconnected session={session} />;
  return (
    <main>
      <Toolbar session={session} />
      {session.failure.value !== null && (
        <p class="failure" role="alert">
          {session.failure.value}{' '}
          <button type="button" onClick={session.dismissFailure}>
            Dismiss
          </button>
        </p>
      )}
      <TimelineView session={session} />
      <Lists session={session} />
    </main>
  );
}

function Lists({ session }: { session: Session }) {
  const { tab } = session.view;
  const View = VIEWS[tab.value];
  return (
    <View session={session}>
      {(Object.keys(VIEWS) as (keyof typeof VIEWS)[]).map(name => (
        <button
          type="button"
          key={name}
          class="tab"
          aria-pressed={tab.value === name}
          onClick={() => (tab.value = name)}
        >
          {name}
        </button>
      ))}
    </View>
  );
}

function Disconnected({ session }: { session: Session }) {
  switch (session.status.value) {
    case 'no-agent':
      return (
        <Notice title="Reload the page to inspect it">
          <p>Eligius DevTools must be in the page before the presentation starts.</p>
          <button type="button" onClick={() => session.reload()}>
            Reload with DevTools
          </button>
        </Notice>
      );
    case 'no-engine':
      if (session.hint.value === 'unregistered') {
        return (
          <Notice title="The presentation did not register">
            <p>
              It runs an Eligius older than 4.8, or its engine failed to start. In the second case
              the console has the error.
            </p>
          </Notice>
        );
      }
      if (session.hint.value === 'unsupported') {
        return (
          <Notice title="This Eligius is too new for the extension">
            <p>Update Eligius DevTools to inspect this page.</p>
          </Notice>
        );
      }
      return (
        <Notice title="No presentation on this page">
          <p>The panel fills as soon as the page creates an Eligius engine (4.8 or later).</p>
        </Notice>
      );
    default:
      return <Notice title="Connecting to the page…" />;
  }
}

function Notice({ title, children }: { title: string; children?: ComponentChildren }) {
  return (
    <main class="notice">
      <h1>{title}</h1>
      {children}
    </main>
  );
}
