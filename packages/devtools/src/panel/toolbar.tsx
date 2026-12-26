import { formatPosition } from './layout.js';
import type { Session } from './session.js';

export function Toolbar({ session }: { session: Session }) {
  const { command, engines, engine, state, timelines } = session;
  const playing = state.value?.playState === 'playing';
  const ready = state.value !== null;
  const routes = timelines.value.flatMap(timeline => timeline.routes);
  return (
    <header class="toolbar">
      <button
        type="button"
        disabled={!ready}
        onClick={() => command({ name: playing ? 'pause' : 'play' })}
      >
        {playing ? 'Pause' : 'Play'}
      </button>
      <button type="button" disabled={!ready} onClick={() => command({ name: 'stop' })}>
        Stop
      </button>
      <button
        type="button"
        disabled={!ready}
        title="Pause at the previous start, end or route"
        onClick={() => command({ name: 'step', direction: -1 })}
      >
        ‹ Step
      </button>
      <button
        type="button"
        disabled={!ready}
        title="Pause at the next start, end or route"
        onClick={() => command({ name: 'step', direction: 1 })}
      >
        Step ›
      </button>
      <Clock session={session} />
      {routes.length > 0 && (
        <label>
          Route{' '}
          <select
            value={state.value?.route ?? ''}
            onChange={event => {
              const route = event.currentTarget.value;
              if (route) void command({ name: 'navigate', route });
            }}
          >
            <option value="">(none)</option>
            {routes.map(({ name }) => (
              <option key={name} value={name}>
                {name}
              </option>
            ))}
          </select>
        </label>
      )}
      {engines.value.length > 1 && (
        <label>
          Engine{' '}
          <select
            value={String(engine.value)}
            onChange={event => session.chooseEngine(Number(event.currentTarget.value))}
          >
            {engines.value.map(({ id, label }) => (
              <option key={id} value={String(id)}>
                {id}: {label}
              </option>
            ))}
          </select>
        </label>
      )}
    </header>
  );
}

/** A component of its own: the position changes ten times a second, the buttons do not. */
function Clock({ session }: { session: Session }) {
  const state = session.state.value;
  if (!state) return <output class="clock">–</output>;
  return (
    <output class="clock">
      {formatPosition(state.position)}
      {state.duration !== null && <span class="quiet"> / {formatPosition(state.duration)}</span>}{' '}
      <span class="quiet">{state.playState}</span>
    </output>
  );
}
