/** The tab *Seek check*: is the page the same after a jump as after playing? */
import type { ComponentChildren } from 'preact';
import { changedAttribute } from '../agent/change-text.js';
import type { PathKind } from '../agent/dom-state.js';
import { preview } from '../agent/preview.js';
import type { OperationPlace } from '../protocol.js';
import { formatShort } from './layout.js';
import {
  loadsOf,
  type ReportedDifference,
  type ReportedValue,
  type SeekReport,
} from './seek-check.js';
import type { Session } from './session.js';
import { EditorChoice, placeOf, SourceLink } from './source-link.js';

const PATHS: Readonly<Record<PathKind, string>> = {
  linear: 'After playing',
  fresh: 'After a jump from the start',
  'end-back': 'After a jump back from the end',
  route: 'After opening the route',
};

interface ViewProps {
  readonly session: Session;
  /** The tabs, in front of the view's own controls */
  readonly children?: ComponentChildren;
}

export function SeekCheckView({ session, children }: ViewProps) {
  const { seekCheck, engine, state, timelines, sources } = session;
  const current = timelines.value.find(({ uri }) => uri === state.value?.timelineUri);
  const id = engine.value;
  const report = seekCheck.report.value;
  return (
    <section class="events" aria-label="Seek check">
      <header class="toolbar">
        {children}
        <button
          type="button"
          disabled={!current || id === null}
          onClick={() => current && id !== null && seekCheck.run(id, current)}
        >
          Check {current?.uri}
        </button>
        {current && (
          <span class="quiet">loads the page {loadsOf(current)} times, then leaves it stopped</span>
        )}
        {report && sources.value !== null && <EditorChoice />}
      </header>
      <div class="rows">
        {seekCheck.failure.value !== null && (
          <p class="failure" role="alert">
            {seekCheck.failure.value}
          </p>
        )}
        {report ? (
          <Report session={session} report={report} />
        ) : (
          <p class="quiet">
            Goes to every start, end and route of the timeline: as playing does, with a jump from
            the start, with a jump back from the end, and by opening the route. The page must look
            the same each time.
          </p>
        )}
      </div>
    </section>
  );
}

export function CheckProgress({ session }: { session: Session }) {
  const { progress, cancel } = session.seekCheck;
  if (!progress.value) return null;
  const { timeline, path, done, total } = progress.value;
  return (
    <main class="notice">
      <h1>Checking {timeline}</h1>
      <progress max={total} value={done} aria-label="Positions" />
      <p class="quiet">
        {PATHS[path]}: {done} of {total} positions. Leave the page alone, and in front.
      </p>
      <button type="button" onClick={cancel}>
        Cancel
      </button>
    </main>
  );
}

function Report({ session, report }: { session: Session; report: SeekReport }) {
  const { timeline, positions, elements, differences, restless } = report;
  const count = differences.length;
  return (
    <>
      <p>
        <b>
          {timeline}:{' '}
          {count === 0 ? 'no differences' : count === 1 ? '1 difference' : `${count} differences`}
        </b>{' '}
        <span class="quiet">
          {positions} positions, {elements} elements with an id in the layout
        </span>
      </p>
      {restless.length > 0 && (
        <p class="quiet">
          Not compared, because they keep changing while the presentation is paused:{' '}
          {restless.map(id => `#${id}`).join(', ')}
        </p>
      )}
      <ol class="differences">
        {differences.map(difference => (
          <Row
            key={`${difference.id} ${difference.key}`}
            session={session}
            report={report}
            difference={difference}
          />
        ))}
      </ol>
    </>
  );
}

interface RowProps {
  readonly session: Session;
  readonly report: SeekReport;
  readonly difference: ReportedDifference;
}

function Row({ session, report, difference }: RowProps) {
  const { id, key, className, positions, shown, route } = difference;
  const [position, ...further] = positions;
  const seek = () => session.command({ name: 'seek', timelineUri: report.timeline, position });
  return (
    <li>
      <div>
        <b>#{id}</b> {className === undefined ? key : `class ${className}`} at{' '}
        <button type="button" class="link" title="Go there" onClick={seek}>
          {formatShort(position)}
        </button>
        {further.length > 0 && (
          <span class="quiet" title={further.map(formatShort).join(', ')}>
            {' '}
            and {further.length} earlier {further.length === 1 ? 'position' : 'positions'}
          </span>
        )}
      </div>
      {shown.map(value => (
        <p key={value.path} class="change">
          <span class="quiet">
            {PATHS[value.path]}
            {value.path === 'route' && ` "${route}"`}:
          </span>{' '}
          {textOf(difference, value)}
          <By session={session} report={report} by={value.by} />
        </p>
      ))}
    </li>
  );
}

function textOf({ key, className, values }: ReportedDifference, { path, value }: ReportedValue) {
  if (className !== undefined) return value ? 'there' : 'not there';
  if (key === 'visible') return value ? 'visible' : 'not visible';
  if (key === 'style' && path !== 'linear') {
    return changedAttribute('style', String(values.linear), String(value));
  }
  return value === '' ? 'empty' : preview(value);
}

interface ByProps {
  readonly session: Session;
  readonly report: SeekReport;
  readonly by: OperationPlace | null;
}

function By({ session, report, by }: ByProps) {
  if (!by) return null;
  // After another build the same number can be another action
  const isCurrent = report.build === session.build.value;
  const link = ({ actionId, phase, index }: Pick<OperationPlace, 'actionId' | 'phase' | 'index'>) =>
    isCurrent && (
      <SourceLink
        session={session}
        place={placeOf(session.sources.value, actionId, phase, index)}
      />
    );
  return (
    <>
      {', by '}
      {by.name} {link(by)}{' '}
      <span class="quiet">
        in {by.actionName} {by.phase}
      </span>
      {by.calledFrom && (
        <span class="quiet">
          , called from {by.calledFrom.actionName} {link(by.calledFrom)}
        </span>
      )}
    </>
  );
}
