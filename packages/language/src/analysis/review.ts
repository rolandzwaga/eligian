/**
 * The review pass of `eligian check`, `eligian_check` and the editor (spec 058, FR-030):
 * warnings over one compiled program that the language validation cannot
 * see, located at source through the Eligian map.
 *
 * - `controller-imbalance`: a timeline's `on enter` adds controllers that its
 *   `on leave` does not remove (or the other way round). The engine never
 *   detaches controllers on a timeline switch, so they pile up. A quick fix
 *   inserts the missing removals.
 * - `class-never-removed`: an `addClass` that nothing removes afterwards in
 *   the same timeline: not the same action's end block, a later range or
 *   `on leave`.
 * - `state-not-restored`: state (a class, text, style or attribute) that a
 *   range sets and its own end block does not undo, so a jump over the range
 *   or back to before it shows something else than playing does. It is what
 *   `smoke --determinism` finds by playing, for what can be read in the config.
 *
 * All follow `requestAction` / `startAction` (and `endAction`, into the
 * action's end block) with the call's arguments substituted (`walkOperations`, shared with `controllerBalance`).
 *
 * Phase 2 (FR-050, FR-056):
 * - the five timeline checks (`timelineFindings`, shared with the MCP
 *   server's `assets.problems`), at the reported property;
 * - `host-operation-in-block-without-select`: a host operation with no
 *   `selectElement` before it in a list whose operation data starts fresh
 *   (timeline, init and event actions; named-action bodies inherit their
 *   caller's selection and are exempt). `target` and `with` compile to a
 *   leading `selectElement`; a declared `selector` parameter exempts it;
 * - `lottie-web-not-installed`: a `LottieController` where no
 *   `node_modules/lottie-web` is found from the program's directory upward;
 * - `gsap-not-installed` (Eligius 4.7): the same for `gsap` and every operation
 *   that loads it (`tween`, `runChoreography`, a `loadGsap` in the source).
 *
 * The files that the layout, `loadJson` and the operations refer to (`configFiles`, which the
 * bundler uses too):
 * - `asset-file-missing`: the file does not exist, so the presentation misses it (a bundle of a
 *   program whose layout or `loadJson` names it fails);
 * - `asset-address-computed`: the address is put together while playing (`"./img/" + name + ".png"`),
 *   so the bundler and the preview cannot know which file it is.
 */

import * as fs from 'node:fs';
import * as path from 'node:path';
import { splitAddress } from '@eligian/shared-utils';
import { GSAP_OPERATIONS } from '@eligian/shared-utils/gsap';
import { isPropertyChain } from 'eligius/metadata';
import type { CompiledProgram } from '../a11y/a11y-check.js';
import { configFiles } from '../compiler/config-files.js';
import { type WalkEvent, walkOperations } from '../compiler/config-walk.js';
import { LIFECYCLE_ACTION_NAME } from '../compiler/constants.js';
import { type ControllerBalance, controllerBalance } from '../compiler/controller-balance.js';
import { type EligianMapAction, locateConfigPath } from '../compiler/eligian-map.js';
import { type OperationList, operationLists } from '../compiler/operation-lists.js';
import { hostOperations } from '../compiler/operations/host-operations.js';
import type { CheckDiagnostic, QuickFix } from '../compiler/pipeline/check.js';
import { type TimelineFinding, timelineFindings } from '../compiler/timeline-review.js';
import { isDefaultImport } from '../utils/ast-helpers.js';
import {
  type LifecycleInsertionPoint,
  lifecycleInsertionPoints,
} from '../utils/timeline-lifecycle.js';
import type { ReviewCode } from './codes.js';

type Compiled = Pick<CompiledProgram, 'config' | 'map' | 'program'>;
type Timeline = Compiled['config']['timelines'][number];
type MapLocation = NonNullable<EligianMapAction['location']>;

/** Review warnings over one compiled program, located at source. */
export function reviewConfig(compiled: Compiled, file: string): CheckDiagnostic[] {
  // The config's timelines, the balances and the insertion points are all in
  // document order. They are matched by index, not by uri: a video timeline's
  // uri is its source path, not its name.
  const points = lifecycleInsertionPoints(compiled.program);
  const text = compiled.program.$cstNode?.root.fullText ?? '';
  const balances = controllerBalance(compiled.config);
  const perTimeline = compiled.config.timelines.flatMap((timeline, index) => {
    const balance = balances[index];
    const point = points[index];
    const name = point?.timeline ?? timeline.uri;
    return [
      ...(balance ? controllerImbalance(compiled, file, timeline, name, balance, point, text) : []),
      ...stateFindings(compiled, file, timeline, name),
    ];
  });
  return [
    ...perTimeline,
    ...timelineFindings(compiled.program, file).map(finding => timelineWarning(file, finding)),
    ...assetFindings(compiled, file),
    ...hostOperationsWithoutSelect(compiled, file),
    ...lottieNotInstalled(compiled, file),
    ...gsapNotInstalled(compiled, file),
  ];
}

function diagnostic(
  file: string,
  code: ReviewCode,
  message: string,
  location: MapLocation | undefined,
  quickFix?: QuickFix,
  severity: CheckDiagnostic['severity'] = 'warning'
): CheckDiagnostic {
  const line = location?.line ?? 1;
  const column = location?.column ?? 1;
  return {
    file: location?.file ?? file,
    severity,
    message,
    line,
    column,
    endLine: line,
    endColumn: column + (location?.length ?? 1),
    code,
    ...(quickFix ? { data: { quickFix } } : {}),
  };
}

// --- asset-file-missing, asset-address-computed -------------------------------

function assetFindings({ config, map, program }: Compiled, file: string): CheckDiagnostic[] {
  const directory = path.dirname(file);
  const { files, computed } = configFiles(config);
  const layout = program.statements.find(
    statement => isDefaultImport(statement) && statement.type === 'layout'
  );
  const layoutFile =
    layout && isDefaultImport(layout) ? path.resolve(directory, layout.path) : undefined;

  // The configuration has the addresses of the layout relative to the program; the file has them,
  // in the same order, as they are written there
  const layoutText =
    layoutFile && fs.existsSync(layoutFile) ? fs.readFileSync(layoutFile, 'utf-8') : undefined;
  const inLayout =
    layoutText === undefined
      ? []
      : configFiles({ layoutTemplate: layoutText } as typeof config).files;
  const written = new Map(
    files.filter(({ origin }) => origin === 'layout').map((file, index) => [file, inLayout[index]])
  );

  const locationOf = ({ path: at, at: offset }: { path: string; at?: number }) => {
    if (offset === undefined) return locateConfigPath(map, config, at);
    const lines = (layoutText ?? '').slice(0, offset).split('\n');
    return {
      ...(layoutFile ? { file: layoutFile } : {}),
      line: lines.length,
      column: lines[lines.length - 1].length + 1,
      length: 1,
    };
  };

  const missing = files
    // The timeline checks report the media files and captions; `/…` is for the server of the page
    .filter(({ address, origin }) => origin !== 'settings' && !address.startsWith('/'))
    .flatMap(reference => {
      const target = path.resolve(directory, splitAddress(reference.address).file);
      if (fs.existsSync(target)) return [];
      return diagnostic(
        file,
        'asset-file-missing',
        `The file "${written.get(reference)?.address ?? reference.address}" does not exist: ${target}. ${reference.origin === 'content' ? 'The presentation misses it' : 'A bundle cannot be made without it'}`,
        locationOf(written.get(reference) ?? reference)
      );
    });
  const unknown = computed.map(reference =>
    diagnostic(
      file,
      'asset-address-computed',
      `The address "${reference.address}" is put together while the presentation plays, so a bundle and the preview do not have the file: write the whole address, for example as an argument or in the list of a loop`,
      locationOf(reference)
    )
  );
  const seen = new Set<string>();
  return [...missing, ...unknown].filter(({ message, line, column, file: at }) => {
    const key = JSON.stringify([at, line, column, message]);
    return !seen.has(key) && seen.add(key) !== undefined;
  });
}

// --- controller-imbalance ---------------------------------------------------

/** The items of `a` not matched one for one by an item of `b`. */
function multisetMinus(a: readonly string[], b: readonly string[]): string[] {
  const rest = [...b];
  return a.filter(item => {
    const index = rest.indexOf(item);
    if (index === -1) return true;
    rest.splice(index, 1);
    return false;
  });
}

/** A `controllerBalance` entry (`${selector} ${controller}`) split in two. */
function splitControllerKey(key: string): { readonly selector: string; readonly name: string } {
  const space = key.lastIndexOf(' ');
  return { selector: key.slice(0, space), name: key.slice(space + 1) };
}

const describeControllers = (keys: readonly string[]): string =>
  keys
    .map(splitControllerKey)
    .map(({ selector, name }) => `${name} on "${selector}"`)
    .join(', ');

function controllerImbalance(
  compiled: Compiled,
  file: string,
  timeline: Timeline,
  name: string,
  balance: ControllerBalance,
  point: LifecycleInsertionPoint | undefined,
  text: string
): CheckDiagnostic[] {
  const missing = multisetMinus(balance.added, balance.removed);
  const extra = multisetMinus(balance.removed, balance.added);
  if (missing.length === 0 && extra.length === 0) return [];
  const parts = [
    ...(missing.length > 0
      ? [`on leave does not remove controllers that on enter adds: ${describeControllers(missing)}`]
      : []),
    ...(extra.length > 0
      ? [`on leave removes controllers that on enter does not add: ${describeControllers(extra)}`]
      : []),
  ];
  const lifecycle = timeline.timelineActions.find(action => action.name === LIFECYCLE_ACTION_NAME);
  const location =
    (lifecycle && compiled.map.actions[lifecycle.id]?.location) ??
    timeline.timelineActions
      .map(action => compiled.map.actions[action.id]?.location)
      .find(found => found !== undefined);
  return [
    diagnostic(
      file,
      'controller-imbalance',
      `Timeline "${name}": ${parts.join('; ')}`,
      location,
      missing.length > 0 && point ? removalFix(missing, point, text) : undefined
    ),
  ];
}

/**
 * The quick fix for controllers added and never removed: the removal lines
 * before the `on leave` block's `]`, or a whole `on leave` block before the
 * timeline's `}`. Undefined when a selector is not a literal.
 */
function removalFix(
  missing: readonly string[],
  point: LifecycleInsertionPoint,
  text: string
): QuickFix | undefined {
  const controllers = missing.map(splitControllerKey);
  if (controllers.some(({ selector }) => selector === 'undefined' || isPropertyChain(selector)))
    return undefined;
  const { indent } = point;
  const removals = controllers.flatMap(({ selector, name }) => [
    `${indent}    selectElement(${JSON.stringify(selector)})`,
    `${indent}    removeControllerFromElement(${JSON.stringify(name)})`,
  ]);
  const position = point.leaveClose ?? point.bodyClose;
  const [lines, closeIndent] = point.leaveClose
    ? [removals, `${indent}  `]
    : [[`${indent}  on leave [`, ...removals, `${indent}  ]`], indent];
  const block = [...lines, closeIndent].join('\n');
  // What precedes the `]` / `}` on its line: usually just its indentation
  const before = (text.split('\n')[position.line] ?? '').slice(0, position.character);
  const newText =
    /^[ \t]*$/.test(before) && block.startsWith(before) ? block.slice(before.length) : `\n${block}`;
  const line = position.line + 1;
  const column = position.character + 1;
  return { line, column, endLine: line, endColumn: column, newText };
}

// --- class-never-removed, state-not-restored ----------------------------------

type ClassEvent = Extract<WalkEvent, { readonly className: unknown }>;
type StateEvent = Extract<WalkEvent, { readonly values: unknown }>;

const isClassEvent = (event: WalkEvent): event is ClassEvent => 'className' in event;
const isStateEvent = (event: WalkEvent): event is StateEvent => 'values' in event;
const isLiteral = (value: unknown): value is string =>
  typeof value === 'string' && !isPropertyChain(value);
/** The selector + class of a class event, when both are literals. */
const classKey = (event: ClassEvent): string | undefined =>
  isLiteral(event.selector) && isLiteral(event.className)
    ? `${event.selector}\u0000${event.className}`
    : undefined;

interface WalkedAction {
  readonly id: string;
  readonly index: number;
  readonly startTime: number;
  /** Infinity for an open range */
  readonly endTime: number;
  readonly lifecycle: boolean;
  readonly start: readonly ClassEvent[];
  readonly end: readonly ClassEvent[];
  readonly startState: readonly StateEvent[];
  readonly endState: readonly StateEvent[];
}

/** The keys that `events` add (`adds`) or remove, or toggle, from position `from` on. */
const changedKeys = (
  events: readonly ClassEvent[],
  change: 'class-added' | 'class-removed',
  from = 0
): Set<string> =>
  new Set(
    events
      .slice(from)
      .filter(event => event.kind === change || event.kind === 'class-toggled')
      .map(classKey)
      .filter((key): key is string => key !== undefined)
  );
const removedKeys = (events: readonly ClassEvent[], from = 0): Set<string> =>
  changedKeys(events, 'class-removed', from);
const addedKeys = (events: readonly ClassEvent[], from = 0): Set<string> =>
  changedKeys(events, 'class-added', from);

function stateFindings(
  compiled: Compiled,
  file: string,
  timeline: Timeline,
  name: string
): CheckDiagnostic[] {
  // Both lists: a ranged call of an endable action ends it (`endAction`) in the event's end ops
  const actions = new Map((compiled.config.actions ?? []).map(action => [action.name, action]));
  const eventsOf = (operations: Parameters<typeof walkOperations>[0]) =>
    walkOperations(operations, actions).events;
  const walked: WalkedAction[] = timeline.timelineActions.map((action, index) => {
    const start = eventsOf(action.startOperations);
    const end = eventsOf(action.endOperations);
    return {
      id: action.id,
      index,
      startTime: action.duration.start,
      endTime: action.duration.end ?? Number.POSITIVE_INFINITY,
      lifecycle: action.name === LIFECYCLE_ACTION_NAME,
      start: start.filter(isClassEvent),
      end: end.filter(isClassEvent),
      startState: start.filter(isStateEvent),
      endState: end.filter(isStateEvent),
    };
  });
  const findings: CheckDiagnostic[] = [];
  const reported = new Set<string>();
  const report = (
    action: WalkedAction,
    phase: 'start' | 'end',
    at: number,
    code: ReviewCode,
    message: string
  ) => {
    const id = [action.id, phase, at, message].join('\u0000');
    if (reported.has(id)) return;
    reported.add(id);
    const mapped = compiled.map.actions[action.id];
    findings.push(
      diagnostic(
        file,
        code,
        message,
        mapped?.[phase][at]?.location ?? mapped?.location,
        undefined,
        code === 'class-removed-early' ? 'info' : 'warning'
      )
    );
  };
  classFindings(walked, name, report);
  overlapFindings(walked, report);
  otherStateFindings(walked, report);
  return findings;
}

type Report = (
  action: WalkedAction,
  phase: 'start' | 'end',
  at: number,
  code: ReviewCode,
  message: string
) => void;

function classFindings(walked: readonly WalkedAction[], name: string, report: Report): void {
  // A non-literal selector (or class) on an add or a removal suppresses that class
  const suppressed = new Set(
    walked
      .flatMap(action => [...action.start, ...action.end])
      .filter(event => typeof event.className === 'string' && classKey(event) === undefined)
      .map(event => event.className as string)
  );
  const lifecycle = walked.find(action => action.lifecycle);
  const leaveRemovals = removedKeys(lifecycle?.end ?? []);
  const enterAdditions = addedKeys(lifecycle?.start ?? []);
  const isLater = (other: WalkedAction, action: WalkedAction) =>
    other.startTime > action.startTime ||
    (other.startTime === action.startTime && other.index > action.index);
  const laterRemovals = (action: WalkedAction): Set<string> =>
    action.lifecycle
      ? leaveRemovals
      : new Set([
          ...walked
            .filter(other => !other.lifecycle && isLater(other, action))
            .flatMap(other => [...removedKeys(other.start), ...removedKeys(other.end)]),
          ...leaveRemovals,
        ]);
  /** The class is added again by another range, so what holds after this one is not known here */
  const addedElsewhere = (action: WalkedAction, key: string): boolean =>
    walked.some(
      other =>
        other !== action &&
        !other.lifecycle &&
        (addedKeys(other.start).has(key) || addedKeys(other.end).has(key))
    );

  for (const action of walked) {
    const later = laterRemovals(action);
    const ownRemovals = removedKeys(action.end);
    action.start.forEach((event, position) => {
      const key = classKey(event);
      if (key === undefined || suppressed.has(event.className as string)) return;
      if (event.kind === 'class-added') {
        // Removed further down the same list (add, wait, remove), or by the end block
        if (removedKeys(action.start, position + 1).has(key) || ownRemovals.has(key)) return;
        if (!later.has(key)) {
          report(
            action,
            'start',
            event.at,
            'class-never-removed',
            `addClass("${event.className}") on "${event.selector}" is never removed in timeline "${name}": remove it in the ${action.lifecycle ? 'on leave block' : 'end block of its range'}`
          );
        } else if (!action.lifecycle && action.startTime > 0) {
          report(
            action,
            'start',
            event.at,
            'state-not-restored',
            `addClass("${event.className}") on "${event.selector}" is not undone by the end block of its own range, only elsewhere, so a seek shows something else than playing does: remove it in the end block, and let the range last as long as the class must stay ("at 5s.." stays until the timeline is left)`
          );
        }
        return;
      }
      if (
        event.kind === 'class-removed' &&
        !action.lifecycle &&
        action.startTime > 0 &&
        enterAdditions.has(key) &&
        !addedKeys(action.start, position + 1).has(key) &&
        !addedKeys(action.end).has(key) &&
        !addedElsewhere(action, key)
      ) {
        report(
          action,
          'start',
          event.at,
          'state-not-restored',
          `removeClass("${event.className}") on "${event.selector}" removes what on enter adds, and the end block does not add it again, so a seek back to before this range shows something else than playing does: add it in the end block`
        );
      }
    });
    if (action.lifecycle) continue;
    const ownStart = removedKeys(action.start);
    action.end.forEach((event, position) => {
      const key = classKey(event);
      if (event.kind !== 'class-added' || key === undefined) return;
      if (suppressed.has(event.className as string)) return;
      if (ownStart.has(key) || removedKeys(action.end, position + 1).has(key)) return;
      report(
        action,
        'end',
        event.at,
        'state-not-restored',
        `addClass("${event.className}") on "${event.selector}" is in an end block, which a seek over the range never runs: add it in the start block of a range that begins here ("at 5s.." stays until the timeline is left), and remove it in that range's end block`
      );
    });
  }
}

/** The classes that `events` leave on, or off, whatever was there before. */
const leftBy = (events: readonly ClassEvent[], kind: ClassEvent['kind']): ReadonlySet<string> =>
  new Set(
    [...new Map(events.map(event => [classKey(event), event.kind] as const))].flatMap(
      ([key, last]) => (key !== undefined && last === kind ? [key] : [])
    )
  );

/** Two ranges that overlap and have the same class: the end of the first takes it from the other. */
function overlapFindings(walked: readonly WalkedAction[], report: Report): void {
  const ranges = walked
    .filter(({ lifecycle }) => !lifecycle)
    .map(action => ({ action, adds: leftBy(action.start, 'class-added') }));
  for (const { action, adds } of ranges) {
    const removes = leftBy(action.end, 'class-removed');
    action.end.forEach(event => {
      const key = classKey(event);
      if (key === undefined || !adds.has(key) || !removes.has(key)) return;
      const others = ranges.filter(other => other.action !== action && other.adds.has(key));
      const needs = others.find(
        ({ action: { startTime, endTime } }) =>
          startTime < action.endTime && action.endTime < endTime
      );
      // Another one that starts then puts it back
      if (!needs || others.some(other => other.action.startTime === action.endTime)) return;
      report(
        action,
        'end',
        event.at,
        'class-removed-early',
        `removeClass("${event.className}") on "${event.selector}" runs at ${action.endTime}s, and the event from ${needs.action.startTime}s${needs.action.endTime === Number.POSITIVE_INFINITY ? '' : ` to ${needs.action.endTime}s`} also adds this class and loses it then: let one event have the class for the whole time`
      );
    });
  }
}

/** One key per text, style property or attribute that the event sets on a literal selector. */
const stateKeys = (event: StateEvent): string[] =>
  !isLiteral(event.selector) || event.kind === 'content-removed'
    ? []
    : Object.keys(event.values).map(name => `${event.kind}\u0000${event.selector}\u0000${name}`);

/** What a list leaves in each key: the last value it sets. */
const lastValues = (events: readonly StateEvent[]): Map<string, unknown> =>
  new Map(
    events.flatMap(event =>
      stateKeys(event).map((key): [string, unknown] => [
        key,
        event.values[key.split('\u0000')[2] as string],
      ])
    )
  );

/**
 * Text, styles and attributes: only what one range alone sets, from after the start of the
 * timeline. With two ranges that set the same thing, the last one decides, which is not judged here.
 */
function otherStateFindings(walked: readonly WalkedAction[], report: Report): void {
  // A selector that is only known at runtime may restore anything
  const all = walked.flatMap(action => [...action.startState, ...action.endState]);
  if (all.some(event => !isLiteral(event.selector))) return;
  for (const action of walked) {
    if (action.lifecycle || action.startTime === 0) continue;
    // The end block empties or removes something: the element itself, or what holds it
    if (action.endState.some(event => event.kind === 'content-removed')) continue;
    const restored = lastValues(action.endState);
    const set = lastValues(action.startState);
    const elsewhere = new Set(
      walked
        .filter(other => other !== action && !other.lifecycle)
        .flatMap(other => [...other.startState, ...other.endState].flatMap(stateKeys))
    );
    for (const event of action.startState) {
      if (event.kind === 'content-removed') continue;
      const keys = stateKeys(event);
      const describe = (of: readonly string[]) =>
        `${event.operation}(${
          event.kind === 'text-set' ? '' : of.map(key => key.split('\u0000')[2]).join(', ')
        }) on "${event.selector}"`;
      const same = keys.filter(
        key => isLiteral(set.get(key)) && restored.has(key) && restored.get(key) === set.get(key)
      );
      if (same.length > 0) {
        report(
          action,
          'start',
          event.at,
          'state-not-restored',
          `${describe(same)} sets the same in the start block and in the end block, so the end block undoes nothing and a seek over or back before the range shows something else than playing does: let the end block set what was there before the range; to keep the new state until the timeline is left, give the range no end ("at 5s..")`
        );
      }
      const left = keys.filter(key => !restored.has(key) && !elsewhere.has(key));
      if (left.length === 0) continue;
      report(
        action,
        'start',
        event.at,
        'state-not-restored',
        `${describe(left)} is not undone by the end block of its range, so a seek back to before the range shows something else than playing does: set what was there before in the end block`
      );
    }
  }
}

// --- timeline checks (FR-050) -------------------------------------------------

/** A `timelineFindings` entry as a warning at the reported property. */
const timelineWarning = (file: string, finding: TimelineFinding): CheckDiagnostic => ({
  file,
  severity: 'warning',
  message: finding.message,
  line: finding.line,
  column: finding.column,
  endLine: finding.endLine,
  endColumn: finding.endColumn,
  code: finding.code,
});

// --- operation lists ----------------------------------------------------------

type Operations = Timeline['timelineActions'][number]['startOperations'];
type Operation = Operations[number];

/** The source location of operation `index` of `list`, or of its action. */
function locationOf(compiled: Compiled, list: OperationList, index: number) {
  const mapped = compiled.map.actions[list.id];
  return mapped?.[list.phase][index]?.location ?? mapped?.location;
}

/** The construct that generated operation `index` of `list`. */
function originOf(compiled: Compiled, list: OperationList, index: number) {
  return compiled.map.actions[list.id]?.[list.phase][index]?.origin;
}

// --- host-operation-in-block-without-select ---------------------------------

function hostOperationsWithoutSelect(compiled: Compiled, file: string): CheckDiagnostic[] {
  // A declared `selector` parameter: the operation selects for itself (I-3)
  const unselected = new Set(
    hostOperations(compiled.program)
      .filter(operation => !operation.parameters.some(parameter => parameter.name === 'selector'))
      .map(operation => operation.name)
  );
  if (unselected.size === 0) return [];
  return (
    operationLists(compiled.config)
      // A named action runs on a copy of its caller's operation data
      .filter(list => list.kind !== 'action')
      .flatMap(list => {
        const firstSelect = list.operations.findIndex(op => op.systemName === 'selectElement');
        return list.operations.flatMap((op, index) =>
          unselected.has(op.systemName) && (firstSelect === -1 || firstSelect > index)
            ? [
                diagnostic(
                  file,
                  'host-operation-in-block-without-select',
                  `Host operation "${op.systemName}" runs with no selectElement before it in this block: select an element first (selectElement, target or with), or declare a "selector" parameter`,
                  locationOf(compiled, list, index)
                ),
              ]
            : []
        );
      })
  );
}

// --- lottie-web-not-installed -------------------------------------------------

const LOTTIE_CONTROLLER = 'LottieController';

const isLottieInstance = (op: Operation): boolean =>
  op.systemName === 'getControllerInstance' &&
  (op.operationData as { systemName?: unknown } | undefined)?.systemName === LOTTIE_CONTROLLER;

/** Whether `packageName` is installed in a node_modules at or above `fromDir` (P9). */
export function packageInstalled(
  packageName: string,
  fromDir: string,
  exists: (p: string) => boolean = fs.existsSync
): boolean {
  let dir = path.resolve(fromDir);
  for (;;) {
    if (exists(path.join(dir, 'node_modules', packageName, 'package.json'))) return true;
    const parent = path.dirname(dir);
    if (parent === dir) return false;
    dir = parent;
  }
}

function lottieNotInstalled(compiled: Compiled, file: string): CheckDiagnostic[] {
  // `addController("LottieController", …)` compiles to getControllerInstance + addControllerToElement
  const calls = operationLists(compiled.config).flatMap(list =>
    list.operations.flatMap((op, index) => (isLottieInstance(op) ? [{ list, index }] : []))
  );
  if (calls.length === 0 || packageInstalled('lottie-web', path.dirname(file))) return [];
  return calls.map(({ list, index }) =>
    diagnostic(
      file,
      'lottie-web-not-installed',
      `${LOTTIE_CONTROLLER} needs lottie-web, which is not installed in this project: run "npm install lottie-web" next to the presentation`,
      locationOf(compiled, list, index)
    )
  );
}

// --- gsap-not-installed -------------------------------------------------------

function gsapNotInstalled(compiled: Compiled, file: string): CheckDiagnostic[] {
  const calls = operationLists(compiled.config).flatMap(list =>
    list.operations.flatMap((op, index) =>
      // The loadGsap the compiler adds has no call of its own to report
      GSAP_OPERATIONS.some(name => name === op.systemName) &&
      originOf(compiled, list, index) !== 'init-gsap'
        ? [{ list, index, name: op.systemName }]
        : []
    )
  );
  if (calls.length === 0 || packageInstalled('gsap', path.dirname(file))) return [];
  return calls.map(({ list, index, name }) =>
    diagnostic(
      file,
      'gsap-not-installed',
      `${name} needs gsap, which is not installed in this project: run "npm install gsap" next to the presentation`,
      locationOf(compiled, list, index)
    )
  );
}
