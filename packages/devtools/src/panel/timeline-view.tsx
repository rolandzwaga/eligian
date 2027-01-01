import { type Signal, useComputed, useSignal } from '@preact/signals';
import { useLayoutEffect, useRef } from 'preact/hooks';
import type { ActionDescription, TimelineDescription } from '../protocol.js';
import { axisEnd, covers, formatShort, packLanes, percent, ticks } from './layout.js';
import type { Session } from './session.js';
import { placeOf, SourceLink } from './source-link.js';

const LANE_HEIGHT = 20;

/** By id: two engines can have the same program */
interface ChosenAction {
  readonly engine: number | null;
  readonly id: string;
}

export function TimelineView({ session }: { session: Session }) {
  const selected = useSignal<ChosenAction | null>(null);
  const chosen = useComputed(() => {
    const { engine, id } = selected.value ?? {};
    if (engine !== session.engine.value) return undefined;
    return session.timelines.value.flatMap(({ actions }) => actions).find(item => item.id === id);
  });
  const current = useComputed(() => session.state.value?.timelineUri);
  return (
    <section class="timelines" aria-label="Timelines">
      {session.timelines.value.map(timeline => (
        <TimelineRow
          key={timeline.uri}
          session={session}
          timeline={timeline}
          current={timeline.uri === current.value}
          selected={selected}
        />
      ))}
      {chosen.value && (
        <Details session={session} action={chosen.value} onClose={() => (selected.value = null)} />
      )}
    </section>
  );
}

interface RowProps {
  readonly session: Session;
  readonly timeline: TimelineDescription;
  readonly current: boolean;
  readonly selected: Signal<ChosenAction | null>;
}

/**
 * The engine's state while it is in this timeline. A computed value must read the signal every time:
 * one that looks at a prop first and stops there is never computed again.
 */
function stateOf(session: Session, uri: string) {
  const state = session.state.value;
  return state?.timelineUri === uri ? state : null;
}

function TimelineRow({ session, timeline, current, selected }: RowProps) {
  // Only the current timeline's source knows its length; a media file has none in the program
  const duration = useComputed(() => stateOf(session, timeline.uri)?.duration ?? null);
  const end = axisEnd(timeline, duration.value);
  const bars = packLanes(timeline.actions);
  const lanes = Math.max(1, ...bars.map(({ lane }) => lane + 1));
  const seek = (position: number) =>
    session.command({ name: 'seek', timelineUri: timeline.uri, position });
  const marks = (session.sources.value?.marks ?? []).filter(mark => mark.timeline === timeline.uri);
  const row = useRef<HTMLElement>(null);
  // A jump to another timeline brings its row into view
  useLayoutEffect(() => {
    if (current && row.current?.parentElement) {
      row.current.parentElement.scrollTop = row.current.offsetTop;
    }
  }, [current]);
  const facts = [
    timeline.type,
    end > 0 ? formatShort(end) : 'length unknown',
    ...(timeline.loop ? ['loops'] : []),
  ];
  return (
    <article ref={row} class={current ? 'timeline current' : 'timeline'}>
      <h2>
        {timeline.uri} <span class="quiet">{facts.join(' · ')}</span>
        {!current && (
          <button type="button" onClick={() => seek(0)}>
            Switch to it
          </button>
        )}
      </h2>
      {(end > 0 || bars.length > 0) && (
        <div class="track">
          {end > 0 && (
            <div class="axis" aria-hidden="true">
              {ticks(end).map(position => (
                <span key={position} style={{ left: `${percent(position, end)}%` }}>
                  {formatShort(position)}
                </span>
              ))}
            </div>
          )}
          {end > 0 && current && <Scrubber session={session} end={end} onSeek={seek} />}
          <div class="lanes" style={{ height: `${lanes * LANE_HEIGHT}px` }}>
            {bars.map(({ action, lane }) => (
              <Bar
                key={action.id}
                session={session}
                action={action}
                lane={lane}
                end={end}
                uri={timeline.uri}
                selected={selected}
                onSeek={seek}
              />
            ))}
            {timeline.routes.map(({ name, position }) => (
              <button
                type="button"
                key={name}
                class="route"
                style={{ left: `${percent(position, end)}%` }}
                title={`Route "${name}" at ${formatShort(position)}. Click to go there.`}
                onClick={() => session.command({ name: 'navigate', route: name })}
              >
                {name}
              </button>
            ))}
            {marks.map(({ name, position }) => (
              <button
                type="button"
                key={name}
                class="route mark"
                style={{ left: `${percent(position, end)}%` }}
                title={`Mark ${name} at ${formatShort(position)}. Click to go there.`}
                onClick={() => seek(position)}
              >
                {name}
              </button>
            ))}
            {current && <Playhead session={session} end={end} />}
          </div>
        </div>
      )}
    </article>
  );
}

interface BarProps {
  readonly session: Session;
  readonly action: ActionDescription;
  readonly lane: number;
  readonly end: number;
  readonly uri: string;
  readonly selected: Signal<ChosenAction | null>;
  readonly onSeek: (position: number) => void;
}

function Bar({ session, action, lane, end, uri, selected, onSeek }: BarProps) {
  const active = useComputed(() => {
    const state = stateOf(session, uri);
    return state !== null && covers(action, state.position);
  });
  const left = percent(action.start, end);
  // An open action runs to the edge, also in a timeline without a length
  const width = (action.end === null ? 100 : percent(action.end, end)) - left;
  const engine = session.engine.value;
  const pressed = selected.value?.engine === engine && selected.value?.id === action.id;
  const classes = ['bar'];
  if (active.value) classes.push('active');
  if (action.end === null) classes.push('open');
  return (
    <button
      type="button"
      class={classes.join(' ')}
      aria-pressed={pressed}
      style={{ left: `${left}%`, width: `${width}%`, top: `${lane * LANE_HEIGHT}px` }}
      title={`${action.name}, ${rangeOf(action)}. Click for its operations, double-click to go to its start.`}
      onClick={() => (selected.value = pressed ? null : { engine, id: action.id })}
      onDblClick={() => onSeek(action.start)}
    >
      {action.summary || action.name}
    </button>
  );
}

const rangeOf = ({ start, end }: ActionDescription) =>
  end === null
    ? `from ${formatShort(start)} until the timeline is left`
    : `${formatShort(start)} to ${formatShort(end)}`;

/** The position, dragged or moved with the arrow keys. */
function Scrubber({
  session,
  end,
  onSeek,
}: {
  session: Session;
  end: number;
  onSeek: (position: number) => void;
}) {
  // While dragging the thumb stays under the pointer, not at the position of the last poll
  const dragged = useSignal<number | null>(null);
  const position = dragged.value ?? session.state.value?.position ?? 0;
  return (
    <input
      type="range"
      class="scrubber"
      aria-label="Position"
      aria-valuetext={formatShort(position)}
      min={0}
      max={end}
      step={0.01}
      value={position}
      onInput={event => {
        dragged.value = event.currentTarget.valueAsNumber;
        onSeek(dragged.value);
      }}
      onChange={() => (dragged.value = null)}
    />
  );
}

function Playhead({ session, end }: { session: Session; end: number }) {
  const position = session.state.value?.position ?? 0;
  return <div class="playhead" style={{ left: `${percent(position, end)}%` }} />;
}

interface DetailsProps {
  readonly session: Session;
  readonly action: ActionDescription;
  readonly onClose: () => void;
}

function Details({ session, action, onClose }: DetailsProps) {
  return (
    <aside class="details" aria-label="Action">
      <h3>
        {action.name} <span class="quiet">{rangeOf(action)}</span>
        <SourceLink session={session} place={placeOf(session.sources.value, action.id)} />
        <button type="button" onClick={onClose}>
          Close
        </button>
      </h3>
      <Operations session={session} action={action} phase="start" />
      <Operations session={session} action={action} phase="end" />
    </aside>
  );
}

interface OperationsProps {
  readonly session: Session;
  readonly action: ActionDescription;
  readonly phase: 'start' | 'end';
}

function Operations({ session, action, phase }: OperationsProps) {
  const names = phase === 'start' ? action.startOperations : action.endOperations;
  if (names.length === 0) return null;
  return (
    <div>
      <h4>{phase === 'start' ? 'Start' : 'End'}</h4>
      <ol start={0}>
        {names.map((name, index) => (
          <li key={index}>
            {name}{' '}
            <SourceLink
              session={session}
              place={placeOf(session.sources.value, action.id, phase, index)}
            />
          </li>
        ))}
      </ol>
    </div>
  );
}
