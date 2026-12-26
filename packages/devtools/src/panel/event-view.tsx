import { useComputed, useSignal } from '@preact/signals';
import { Component } from 'preact';
import { useLayoutEffect, useRef } from 'preact/hooks';
import type { LoggedEvent } from '../protocol.js';
import { filterEvents } from './event-filter.js';
import { formatShort } from './layout.js';
import type { Session } from './session.js';

/** More rows than this make the panel slow; the filter reaches the older ones. */
const MAX_ROWS = 500;

export function EventView({ session }: { session: Session }) {
  const text = useSignal('');
  const withTime = useSignal(false);
  const matches = useComputed(() => filterEvents(session.events.value, text.value, withTime.value));
  const rows = matches.value.slice(-MAX_ROWS);
  const list = useRef<HTMLDivElement>(null);
  // Follows the newest event, unless the user scrolled up to read
  const following = useRef(true);
  const last = rows[rows.length - 1]?.seq;
  useLayoutEffect(() => {
    if (following.current && list.current) list.current.scrollTop = list.current.scrollHeight;
  }, [last]);

  return (
    <section class="events" aria-label="Events">
      <header class="toolbar">
        <h2>Events</h2>
        <input
          type="search"
          aria-label="Filter events"
          placeholder="Filter: seek -request"
          value={text.value}
          onInput={event => (text.value = event.currentTarget.value)}
        />
        <label>
          <input
            type="checkbox"
            checked={withTime.value}
            onChange={event => (withTime.value = event.currentTarget.checked)}
          />{' '}
          Time updates
        </label>
        <button type="button" onClick={session.clearEvents}>
          Clear
        </button>
        <span class="quiet">
          {matches.value.length > MAX_ROWS
            ? `last ${MAX_ROWS} of ${matches.value.length}`
            : `${matches.value.length} shown`}
          {session.missed.value && ', older events were dropped'}
        </span>
      </header>
      <div
        class="rows"
        ref={list}
        onScroll={({ currentTarget }) => {
          const { scrollTop, scrollHeight, clientHeight } = currentTarget;
          following.current = scrollHeight - scrollTop - clientHeight < 8;
        }}
      >
        {rows.length === 0 ? (
          <p class="quiet">No events yet. Play or seek to see them.</p>
        ) : (
          <table>
            <thead>
              <tr>
                <th>Time</th>
                <th>Position</th>
                <th>Event</th>
                <th>Arguments</th>
              </tr>
            </thead>
            <tbody>
              {rows.map(event => (
                <Row key={event.seq} event={event} />
              ))}
            </tbody>
          </table>
        )}
      </div>
    </section>
  );
}

/** Rendered once: an event never changes. Not `memo`: `preact/compat` turns `onChange` into `onInput`. */
class Row extends Component<{ event: LoggedEvent }> {
  override shouldComponentUpdate(next: { event: LoggedEvent }) {
    return next.event !== this.props.event;
  }

  render({ event }: { event: LoggedEvent }) {
    return (
      <tr class={event.name.endsWith('-error') ? 'error' : undefined}>
        <td>{(event.time / 1000).toFixed(3)}</td>
        <td>{formatShort(event.position)}</td>
        <td>
          {event.name}
          {event.topic !== null && <span class="quiet"> :{event.topic}</span>}
        </td>
        <td>{event.args.join(', ')}</td>
      </tr>
    );
  }
}
