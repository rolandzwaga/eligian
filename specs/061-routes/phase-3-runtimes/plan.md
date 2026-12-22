# Implementation Plan: routes and deep links, Phase 3: runtimes

**Branch**: `chore/eligius-4.5.0` (HEAD `3d671cd`) | **Date**: 2026-12-22 | **Spec**: [spec.md](./spec.md)
**Input**: `specs/061-routes/phase-3-runtimes/spec.md` (reviewed twice, clarified 2026-12-22: Q1-Q7), roadmap §1, §3, §4 phase 3, §5, §6; the artifacts of phases 1 and 2.

Claims about existing code were checked on 2026-12-22 with typegraph or by reading, and are cited as `file:line`. Paths are relative to the repo root. "engine" is `node_modules/eligius/dist/engine-factory-53259a39.mjs` (eligius **4.5.0**). **Probed** means observed while planning by running throwaway scripts or the built CLI in jsdom, outside the repo. No repo test, build or gate was run for this plan.

## Summary

Every runtime already carries `config.routes`; this phase makes each one use them. No new package, dependency, command, Effect service or tagged error.

1. **Bundle**: `{ routeHistory: true }` as the factory's third argument, and the `LabelController` import, both only when the config needs them.
2. **`eligian dev`**: the client takes a `#/` hash away before the engine reads it, resumes, and puts the URL right; reports carry the cause and the operation; the server locates route errors.
3. **One locator**: `locateOperationPath` in the Eligian map (language), `describeRouteError` in `engine-error-format.ts` (CLI), used by `dev` and `smoke`.
4. **Smoke**: `--timeline` drops the routes of left-out timelines, the media clock reaches past the last event, `--determinism` gets a `route` path.
5. **Preview and IDE**: a lens per route, a double-click on the route marker, no duplicate missing file.
6. **MCP**: `routes` in `eligian_project` and in `eligian_compile` `explain`.
7. **Text**: the `route-home-not-at-start` message, help texts, tool descriptions, two more curriculum pages, the determinism section of the CLI's README, roadmap §6.

Six spec amendments are needed before tasks.md (A-1 to A-6).

## Technical context

**Language/version**: TypeScript 7 (`tsc` is tsgo), ES2020 lib (no `Array#at`), Effect 4, Node ≥ 20. The dev client is a plain JavaScript string.
**Dependencies**: all present (`eligius@4.5.0`, jsdom, esbuild, Langium 4.4). None added.
**Storage**: `sessionStorage['eligian-dev-playhead']` keeps its shape `{ uri, position, playing }`. `dev-errors.json` stays version 1; its optional fields exist (`packages/cli/src/dev/runtime-reports.ts:53`).
**Testing**: Vitest per package. CLI tests resolve `@eligian/language` through its package exports to `dist/`, so the language package must be built before CLI tests see a change in it. Specs that spawn the bin call `requireFreshBundle()`.
**Platform**: Windows and Linux (CI).
**Effect**: no new `Effect` code. The MCP additions are pure functions called inside the existing `handle` bodies of `project.ts` and `compile.ts`. Files that already use Effect are edited in groups 1 to 4 (`navigate-operations.ts`, `runtime-bundler.ts`, `dev-server.ts`, `mcp/tools/*.ts`), so the Effect check runs after each of them (Build integration). It stays 0/0.
**Constraints**: nothing printed on stdout by the MCP tools; `engine-error-format.ts` gains one value import, `locateOperationPath` from `@eligian/language` (as `init-failure.ts:8` and `dev-server.ts:22` already have for `locateInitFailure` and `locateEngineError`), and still imports no jsdom, eligius or `dom-environment.ts`, has no module side effects and writes nothing; `determinism.ts` keeps its own (no module side effects, no value import of jsdom, eligius or jquery); coverage thresholds not lowered (language 79.8 / 80 / 69.9 / 79, CLI 77.1 / 77.6 / 64.5 / 76.6 for lines / functions / branches / statements).

### Where each part runs

| Part | Process | Output discipline |
| --- | --- | --- |
| Entry generation, route-error locator, `describeReport` | CLI process | `dev` prints located lines as today |
| `DEV_CLIENT_SCRIPT` | the browser page | posts to `/__eligian/runtime`; one `console.info` or `console.warn` per resume, as today |
| Smoke and determinism engines | CLI process with jsdom. For `eligian_smoke` that is the spawned child `bin/cli.js smoke … --format ndjson`, never the server process (058 FR-041, `packages/cli/src/mcp/tools/smoke.ts:4-10`, `:323`) | the console capture stays installed; no direct write. The server parses the child's stdout as ndjson and sends its stderr and any other line to its own stderr |
| Code lens | language server (child process of the extension) | none |
| Timeline view, preview script | webviews | `postMessage` only |
| `MediaResolver` | extension host | none |
| `eligian_project`, `eligian_compile` | `eligian mcp` | results only |

## Constitution check

| Principle | Status |
| --- | --- |
| I Simplicity first | Edits in existing modules. No new source file; new files are tests and fixtures. |
| II / V / XX / XXV Testing, TDD | Each FR and SC has a failing-first spec (Test plan); regression-only items are marked. |
| III / XVII Effect | No throw added to the pipeline; no new Effect function or error. |
| IV Clear errors | Route errors name the route and its source position. |
| VI / VII Immutability | Pure functions; the mutable maps are local to a call. |
| IX Grammar | Unchanged; `generated/` not touched. |
| XI Biome | `pnpm check` after each group. |
| XII No premature docs | The README feature list, CHANGELOG and LANGUAGE_SPEC stay for phase 4. Only text that this phase makes false changes (FR-006, FR-038, FR-039, A-3), and that includes the determinism section of `packages/cli/README.md`. |
| XIV Windows paths | No new path logic; locations go through `inFile` and `path.relative` as today. |
| XV Eligius research | Behaviour read from `dist/` and probed; wording guarded by a contract test. |

No violations.

## Corrections and plan-level readings (found while planning)

- **C-1 An eventbus error can be located at the wrong action.** Eligius logs a failing event action as `Error in eventbus listener for "<event>":` plus the error (engine `:12784`). The message names no action, and the path `[{ navigateToRoute, 1 }]` also fits a named action with the same shape. Named actions come before event actions in the map (order: init, action, event, timeline), so FR-013 as written reports the named action. SC-005 (the second click of the end-to-end test) and SC-015 (second bullet) would then fail. **Amendment A-1.**
- **C-2 The cause text would appear twice.** The error of the `navigateToRoute` operation wraps its own cause and contains that cause's text (engine `:5101-5112`). Behind a click, the chain is therefore outer → operation error (contains X) → X. "Only when `message` does not contain it" still adds X after the operation error, against SC-015's "exactly once". **Amendment A-2.**
- **C-3 Two curriculum texts and the CLI's README become false.** `curriculum/diagnostics/position-nondeterministic.md` says that `actual` holds the other two paths, and `curriculum/verification-ladder.md` §5 says "three fresh engines" and "three ways". `packages/cli/README.md`, section "Determinism", says "Three fresh engines" (`:368`), lists three paths (`:371-373`), compares "every start and end time" only (`:369`) and says "it plays each timeline three more times" (`:395`); its tool table says "about three times slower" (`:486`). The roadmap's phase 4 lists only "README feature list", so a deferral would be lost. **Amendment A-3.**
- **C-4 A route with a syntax error has no name or time.** The outline leaves such a node out (`packages/language/src/lsp/eligian-document-symbol-provider.ts:139-147`). FR-040 requires both views to agree. **Amendment A-4.**
- **C-5 The `tools/list` snapshot contains `outputSchema`.** The new `routes` fields change it for `eligian_project` and `eligian_compile`, so "exactly the description changes" is too narrow. **Amendment A-5.**
- **C-6 `errorDetails` replaces `errorTextWithCause`.** The spec's sketch returns only text; FR-012 also needs three operation fields from the same walk. One function returns both.
- **C-7 The client cannot import `errorDetails`.** Injecting it with `.toString()` breaks in the CLI's build (`keepNames` and minify insert helper calls). The logic is written twice, and one shared case table runs against both.
- **C-8 The route path does not play.** `navigate()` followed by `pause()` lands with the clock stopped (probed: `playState` is not `playing`), which is what the other paths do after `switchTimeline`. A program that reacts to `timeline-play` can differ from a real deep link; the existing paths have the same limit.
- **C-9 SC-008, third program, needs no extra rule.** The existing map in `checkDeterminism` keeps the first difference per element and class, latest position first. The problem is recorded at 10s, where the `route` path has no state, and the difference at 3s only raises the recurrence count.
- **C-10 If `navigate()` to the removed route rejects during a resume**, the client warns and stays where it is. FR-016 does not name this case; it is the existing "could not resume" behaviour.
- **C-11 No criterion covers a gone timeline that was playing.** FR-016 says "playing or paused as saved", but every SC-004 case of a gone timeline is paused. A client that always pauses there would pass. **Amendment A-6.**

## Spec amendments required before tasks.md (gate)

These are corrections that keep the answers to Q1-Q7. None needs a new decision by the user. Each goes into the FR / SC row before tasks.md is written.

- **A-1 (FR-013, SC-005)**: add to the narrowing: "when the message is Eligius' eventbus report (`Error in eventbus listener for "…"`, engine `:12784`), only event actions are candidates; candidates that lead to the same operation count once." The contract test of SC-005 covers this wording too.
- **A-2 (FR-012, SC-005)**: "each text once and only when neither `message` nor a text already taken from the chain contains it".
- **A-3 (FR-039, SC-017)**: also correct `packages/cli/src/mcp/knowledge/curriculum/diagnostics/position-nondeterministic.md` (body at most 120 words; 103 today) and `packages/cli/src/mcp/knowledge/curriculum/verification-ladder.md` §5 (about 1,200 words today, limit 1,500), and the determinism texts of `packages/cli/README.md` (C-3). SC-017 checks that both pages and the README's "Determinism" section match `/route/i`, and that the section contains neither "Three fresh engines" nor "three more times". In "Out of scope", "README" becomes "README feature list", as the roadmap's phase 4 has it.
- **A-4 (FR-040, SC-011)**: FR-040: "a route without a name or a time (a syntax error) is left out, as in the outline". SC-011: "a program with one valid route and one incomplete `route` line returns only the valid one, as `outline` does, and the call does not fail".
- **A-5 (FR-043)**: "the snapshot changes in the three descriptions and in the `outputSchema` of `eligian_project` and `eligian_compile` (the new `routes`)".
- **A-6 (SC-004)**: add: "`dev-client.spec.ts`: a saved playhead with `playing: true` whose timeline is gone, and a hash that names a known route: the client navigates to the route with `history: 'replace'` and does not pause".

## Project structure

### Documentation (this phase)

```
specs/061-routes/
├── roadmap.md                    # §6 bullet "Deep links skip history" (FR-038)
└── phase-3-runtimes/
    ├── spec.md
    ├── plan.md                   # this file
    ├── tasks.md                  # next step of the workflow
    └── compliance.md             # build stage
```

### Source code (touched; NEW marked)

```
packages/language/src/
├── compiler/constants.ts                         # ROUTE_ACTION_PREFIX
├── compiler/eligian-map.ts                       # locateOperationPath
├── compiler/index.ts                             # export it
├── compiler/transformers/navigate-operations.ts  # routeActionName uses the prefix
├── mcp.ts                                        # programRoutes, resolveRouteTime
├── validators/route-validator.ts                 # message (FR-006)
└── lsp/eligian-code-lens-provider.ts             # route lenses
packages/cli/README.md                            # determinism texts only (A-3)
packages/cli/src/
├── bundler/runtime-bundler.ts                    # routeHistory, LabelController
├── dev/{client-runtime,runtime-reports,dev-server}.ts
├── smoke/{engine-error-format,smoke-runner,media-clock,determinism,smoke-command}.ts
├── main.ts                                       # --determinism help
├── mcp/tools/{project,compile,smoke}.ts
├── mcp/origin-rules.ts                           # ROUTE_RULE
└── mcp/knowledge/curriculum/                     # route-home-not-at-start, position-nondeterministic, verification-ladder
packages/cli/src/__tests__/
├── bundler/bundle-routes.spec.ts                 # NEW
├── route-error-contract.spec.ts                  # NEW
├── routes-cli.spec.ts                            # NEW
├── error-details-cases.ts                        # NEW, shared case table (C-7)
└── __fixtures__/{routes, dev-routes, mcp/determinism/<name>}/   # NEW
packages/extension/
├── media/{timeline-view,timeline-view-render}.ts
├── src/extension/preview/MediaResolver.ts
└── package.json                                  # setting description only
```

## Module design

### 1. Bundler: `packages/cli/src/bundler/runtime-bundler.ts` (FR-001 to FR-005)

Signatures stay: `extractUsedOperations(config: IEngineConfiguration): string[]` (`:22`), `extractUsedSystemEntries(config): UsedSystemEntries` (`:85`), `generateEntryPoint(config, allOperations, host?, templates?): string` (`:162`).

- In `generateEntryPoint`, the factory line (`:260`) becomes conditional:

```ts
const routeOptions = (config.routes?.length ?? 0) > 0 ? ', { routeHistory: true }' : '';
lines.push(`    const factory = new EngineFactory(createBundleImporter(), window${routeOptions});`);
```

  Without routes the text is the same as today, so the entry goldens do not change (FR-002).
- In `extractUsedSystemEntries`, after the walks and before the return:

```ts
// NavigationController creates a LabelController by name for a translated route (engine :11374)
if (
  controllers.has('NavigationController') &&
  config.routes?.some(route => route.translationKey !== undefined)
) {
  controllers.add('LabelController');
}
```

  `generateEntryPoint` still filters host controllers out of the result, so a host module that declares its own `LabelController` keeps it.
- FR-003 needs no code: `extractUsedOperations` walks `config.actions`, where the `__route__*` actions are.
- FR-005 is Eligius' `RouteHistoryAdapter`. No start-up code is added.

### 2. Home-route text (FR-006)

- `checkHomeRoute` (`packages/language/src/validators/route-validator.ts:321-337`), message only: ``Route '<name>' is the home route (the first route of the program): with routeHistory, an unknown #/ name in the URL, and Back to an entry without a hash, open it. Declare a route at 0s on the first timeline ("<timeline>") first, so the home route is where the presentation starts``.
- `curriculum/diagnostics/route-home-not-at-start.md` says the same, and that opening the page without a hash starts at 0s of the first timeline. At most 120 words.
- A search over `packages/` found no other text with the wrong claim.

### 3. Dev client: `packages/cli/src/dev/client-runtime.ts` (FR-010, FR-011, FR-012, FR-016)

Probed against a real bundle with `routeHistory`: every case of SC-004 gave the required result, `history.length` did not change, and `?x=1` was kept.

```js
const isRouteHash = () => location.hash.startsWith('#/');
const setHash = hash =>
  history.replaceState(history.state, '', location.pathname + location.search + hash);

const saved = sessionStorage.getItem(KEY);
if (saved) {
  sessionStorage.removeItem(KEY);
  const removed = isRouteHash() ? location.hash : '';
  if (removed) setHash('');                       // before the deferred module runs
  const resume = async () => {
    const current = await engine();
    if (!current) {                               // the engine failed to start: keep the place
      sessionStorage.setItem(KEY, saved);
      if (removed || isRouteHash()) setHash(removed);
      return;
    }
    const { uri, position, playing } = JSON.parse(saved);
    try {
      /* switchTimeline / seek / pause / console.info, as today */
    } catch (error) {
      console.warn('[eligian dev] could not resume:', error);
      const route = removed.slice(2).split('/')[0];
      if (route && (current.routes || []).some(candidate => candidate.name === route)) {
        await current.navigate(route, { history: 'replace' })
          .catch(failure => console.warn('[eligian dev] could not resume:', failure));
      }
      if (!playing) current.pause();
    }
    if (current.currentRoute === undefined && isRouteHash()) setHash('');
  };
  /* the DOMContentLoaded / setTimeout(resume, 0) scheduling, as today */
}
```

- The name is taken from the hash as Eligius' `parseRouteHash` does: after `#/`, up to the next `/`.
- `engine.routes`, `engine.currentRoute` and `engine.navigate(name, options?)` are public API (`node_modules/eligius/dist/locale-manager-c96817a0.d.mts:1969`, `:1977`, `:2147`).
- Eligius coalesces its URL writes for 250 ms and drops a pending write when no route is current, so the last `setHash('')` is not overwritten (engine, `RouteHistoryAdapter`, `:2200-2540`; probed).
- The `reload` listener (`:180-190`) does not change. After a failed start, `engine()` gives `undefined`, so the saved value stays.
- Without a saved playhead none of this runs (FR-011).

**Error details (FR-012).** Inside the string, `details(values, message)` implements the contract of `errorDetails` (module 4). It is spread into the report in three separate places, each with its own test (Test plan): `console.error`, `console.warn` when it is not a selector miss, and `unhandledrejection`:

```js
const message = args.map(describe).join(' ');
if (!args.some(isReported)) post({ kind: 'console-error', message, ...details(args, message) });
```

It returns `{}` for an error with nothing to add, so today's object is posted. `window-error` does not change.

### 4. Shared error module: `packages/cli/src/smoke/engine-error-format.ts` (FR-012, FR-013)

```ts
export interface ErrorDetails {
  readonly cause?: string;
  readonly operationSystemName?: string;
  readonly operationIndex?: number;
  readonly operationPath?: readonly { readonly systemName: string; readonly index: number }[];
}

/** What the Errors among `values` carry beyond `message` (FR-012); `{}` when nothing. */
export function errorDetails(values: readonly unknown[], message: string): ErrorDetails;

export interface RouteErrorInfo extends ErrorDetails {
  readonly message: string;
}

export interface RouteErrorLocation {
  readonly location: SourceLocation & { readonly file: string };
  readonly exact: boolean;
  readonly alternatives: readonly EngineErrorCandidate[];
}

/** The source of a route error (FR-013); undefined for any other error, or when nothing fits. */
export function routeErrorLocation(
  map: EligianMap,
  error: RouteErrorInfo
): RouteErrorLocation | undefined;

/** FR-014 / FR-036: the text and place of a route error; undefined when it is not one. */
export function describeRouteError(
  map: EligianMap,
  error: RouteErrorInfo
): { readonly message: string; readonly located?: RouteErrorLocation } | undefined;
```

- `locateOperationPath` is the file's first value import from `@eligian/language`. The header comment changes in the same task to: "Import constraint: `node:path`, `@eligian/language` and type-only imports; no jsdom, no eligius and no dom-environment.ts, no module side effects." Its purpose, that `eligian dev` loads no jsdom, still holds, and both consumers load the language package already.
- `errorDetails` walks the `cause` chain of each `Error` value with a `Set` as cycle guard. It collects a text when neither `message` nor an already collected text contains it (A-2), and joins texts with `': '`. The operation fields come from the first error in the walk with a string `operationSystemName`.
- Wording, in one place at the top of the file and covered by the contract test:

```ts
const ACTION_FAILED = /action '([^']+)' \((start|end)\) failed/;              // engine :10436
const EVENT_FAILED = /^Error in eventbus listener for "/;                     // engine :12784
const UNKNOWN_ROUTE = /\bunknown route\b/;                                    // engine :14173
const UNREACHABLE_ROUTE =
  /\[EngineServices\] navigateToRoute\('([^']+)'\): engine\.navigate\(\) failed|\[RouteHistoryAdapter\] Navigating to route '([^']+)' from the URL failed/;
```

- `routeErrorLocation`:
  1. `operationSystemName === 'navigateToRoute'` → `locateOperationPath` (module 5). `ACTION_FAILED` gives `actionName`, `phase` and `actionKind: 'action'`; otherwise `EVENT_FAILED` gives `actionKind: 'event'`; `UNKNOWN_ROUTE` in the message or the cause gives `skipRouteActions: true`.
  2. Otherwise `UNREACHABLE_ROUTE` → the entry of `map.routes` with that name, `exact: true`, no alternatives.
  3. Otherwise `undefined`. The unknown name in the URL (engine `:2464`) ends here.

  Each location goes through `inFile(location, map)` (`:58`).
- `describeRouteError` answers for cases 1 and 2, also when case 1 finds no place (R-8). The message is `message`, then `: <cause>` when there is one, then `alsoAt(alternatives, map)` (`:47`).

### 5. Map locator: `packages/language/src/compiler/eligian-map.ts` (FR-013)

```ts
export interface OperationPathQuery {
  readonly operationPath?: EngineErrorInfo['operationPath'];
  readonly operationSystemName?: string;
  readonly operationIndex?: number;
  /** Only this phase; without it, the start and then the end operations of each action */
  readonly phase?: 'start' | 'end';
  readonly actionName?: string;
  readonly actionKind?: EligianMapActionKind;
  /** Leave out the generated `__route__*` actions */
  readonly skipRouteActions?: boolean;
}

export function locateOperationPath(
  map: EligianMap,
  query: OperationPathQuery
): LocatedEngineError | undefined;
```

- The loop of `locateInitFailure(map: EligianMap, failure: InitFailureInfo): LocatedEngineError | undefined` (`:261`) moves into a private `fittingOperations(map, query)`: the one-entry path from name and index, `callableActions(map)`, and `followOperationPath(phaseOps, path, byName)` (`:311`) per action. A second private function builds the result from the fits.
- `locateInitFailure` calls both with `actionKind: 'init'` and `phase: failure.phase === 'end' ? 'end' : 'start'`, and does not deduplicate. Its behaviour and tests stay the same (spec 060 FR-019).
- `locateOperationPath` removes later fits with the same `operation` object (A-1), then `exact` is "one left".
- `export const ROUTE_ACTION_PREFIX = '__route__'` goes into `packages/language/src/compiler/constants.ts`, a leaf module without imports. `routeActionName(routeName: string): string` (`navigate-operations.ts:194`) and `eligian-map.ts` both import it from there. `eligian-map.ts` has only type imports today and must not import `navigate-operations.ts`: it is also in the separate `@eligian/language/eligius-lint` bundle (`compiler/eligius-lint.ts:19`, `packages/language/esbuild.mjs`, `ctxLint`), which would then pull in `effect`, `langium` and the generated AST for one string.
- Both the function and the query type are exported from `compiler/index.ts:27-42`, and so from the package root.

### 6. Dev server: `runtime-reports.ts`, `dev-server.ts` (FR-012, FR-014, FR-015)

- `PageErrorReport` (`runtime-reports.ts:35`) gains the four optional fields of `ErrorDetails`. The page branch of `parseRuntimeReport(body: unknown): RuntimeReport | undefined` reads them with the existing `optStr`, `optNum` and `optPath`; an `INVALID` one refuses the report. `optStr` cuts long causes at `MAX_STRING`.
- `describeReport` (`dev-server.ts:452-531`): the last branch (page kinds) first calls `describeRouteError(build.map, report)`. When it answers:

```ts
return {
  line: `${PAGE_PREFIX[report.kind]}${route.message}${at(route.located?.location)}`,
  error: {
    kind: report.kind,
    message: route.message,
    file, line, column,                        // of route.located?.location
    exact: route.located?.exact,
    alternatives: alternativesOf(route.located?.alternatives, build.map),
  },
};
```

  Otherwise the branch returns what it returns today.
- `alternativesOf(candidates, map)` is the `flatMap` of the engine branch, extracted. It returns `undefined` for an empty list, as the engine branch does.
- FR-015 is a regression test; `locateEngineError` already handles it.

### 7. Smoke runner and media clock (FR-030, FR-031, FR-032, FR-036, FR-037)

- `runnableWith` (`packages/cli/src/smoke/smoke-runner.ts:206-217`) takes `routes` out of the config and adds the kept ones only when there are any:

```ts
const { routes, ...rest } = config;
const runnableWith = (timelines: TimelineConfig[]) => {
  const kept = (routes ?? []).filter(route => timelines.some(t => t.uri === route.timelineUri));
  return { ...rest, ...(kept.length > 0 ? { routes: kept } : {}), /* as today */ } as IEngineConfiguration;
};
```

  The scenario and `domEquals` engines use `runnableWith(config.timelines)`, so they keep every route.
- `mediaDurations(config: IEngineConfiguration): ReadonlyMap<string, number>` (`packages/cli/src/smoke/media-clock.ts:45`): the loop stays (the last timeline wins). It also computes, per `mediaplayer` timeline, `extended = Math.max(...routePositions) + ROUTE_TAIL_S` (60) when a route position is at or past `timeline.duration`. A source with at least one extended timeline then gets the maximum over all timelines with that source. Other sources keep today's value.
- `captureRuntime` (`smoke-runner.ts:476-525`), `console.error` only:

```ts
const route = describeRouteError(map, { message: text, ...errorDetails(args, text) });
report({
  code: 'smoke-console-error',
  severity: 'error',
  message: route?.message ?? text,
  ...(route?.located ? { location: route.located.location } : {}),
});
```

  A problem that is not a route error keeps the same object, without a `location` key.
- `createEngine` (`:252-272`) is not touched (FR-037); a test guards it.
- FR-032 needs no code beyond FR-031.

### 8. Determinism: `packages/cli/src/smoke/determinism.ts` (FR-033 to FR-035)

```ts
export type PathKind = 'linear' | 'fresh' | 'end-back' | 'route';
type SeekPathKind = Exclude<PathKind, 'route'>;

export async function pathStates(
  env: DeterminismEnvironment,
  timeline: ITimelineConfiguration,
  kind: SeekPathKind,
  positions: readonly number[]
): Promise<ReadonlyMap<number, LayoutState>>;                       // as today

/** One fresh engine per position: init, navigate(name, { history: 'none' }), pause. */
async function routeStates(
  env: DeterminismEnvironment,
  timeline: ITimelineConfiguration,
  routes: ReadonlyMap<number, string>
): Promise<ReadonlyMap<number, LayoutState>>;
```

- The common frame of `pathStates` (reset the body, inject the styles, create, `init`, run, `stop`, `destroy`, and the cleanup when a step throws) moves to a private `onFreshEngine(env, kind, run)`. `routeStates` uses it once per position, so nothing is left from another route (R-2).
- The call of `pathStates` from `smoke-runner.ts:389` passes a `DomEqualsKind` (`fresh` or `linear`, `scenario.ts:470`), which `SeekPathKind` accepts.
- In `checkDeterminism` (`:257`), `routes` is a map from position to the first route name at that position, from `config.routes` with `timelineUri === timeline.uri`. The compared positions are the sorted union of `boundaries(timeline)` and its keys; without routes that is today's list. `boundaries()` itself does not change.
- `PathValues<T>` gains `readonly route?: T`. It is set only at route positions. `OTHER_PATHS` becomes `['fresh', 'end-back', 'route']`, and a missing `route` value never differs. `differences` includes the classes of the `route` state when present. `message()` then names the path with no other change.
- `actual` is `JSON.stringify({ fresh, 'end-back', ...(route === undefined ? {} : { route }) })`.
- Engines per timeline: 3 plus the number of distinct route positions. `env.createEngine` is also what `onReferenceEngine` counts, so SC-009 measures it directly.
- `navigate` before a `start()` works: probed on the P-6 program, it lands at 3s, stopped, without the class, and `location.hash` and `history.length` do not change.
- Comments that say "three paths" follow: the header of `determinism.ts`, `smoke-runner.ts:22-23` and `:125`, `smoke-command.ts:44`.

### 9. Preview and IDE (FR-020 to FR-023)

- `packages/language/src/lsp/eligian-code-lens-provider.ts`, `lensesFor` (`:59`), after the events:

```ts
for (const route of timeline.routes) {
  const position = resolveRouteTime(route, times);
  if (position !== undefined) lens(route, position, `▶ Preview from ${seconds(position)}`);
}
```

  `resolveRouteTime(route: RouteDeclaration, resolved?: ResolvedTimes): number | undefined` is at `packages/language/src/compiler/transformers/route-times.ts:60`. `programRoutes` (`:31`) reads the same `timeline.routes`. `enabled` already turns every lens off.
- `packages/extension/media/timeline-view.ts:88-92`: the double-click handler uses `hit.bar?.start ?? hit.route?.position` and posts the existing `{ type: 'preview', timelineUri, seconds }`. The handler in `TimelineViewProvider.ts:150` does not change.
- `media/timeline-view-render.ts:60` (`routeHtml`): the tooltip ends with `Click: go to source · Double-click: preview from <t>s`, the text bars have.
- `packages/extension/src/extension/preview/MediaResolver.ts:223-225`: push a missing file only when it is not in the list yet. No route-specific rewrite.
- `packages/extension/package.json:102-106`: the description of `eligian.codeLens.preview` names routes.
- `media/preview.ts:144-146` does not change (FR-020); the test records the constructor's arguments.

### 10. MCP: `eligian_project` (FR-040, FR-043)

`packages/language/src/mcp.ts` re-exports `programRoutes` and `resolveRouteTime`. In `packages/cli/src/mcp/tools/project.ts`:

```ts
const ProjectRoute = Schema.Struct({
  name: Schema.String,
  /** The timeline's source name */
  timeline: Schema.String,
  /** Seconds; null when the time does not resolve */
  position: Schema.NullOr(Schema.Finite),
  line: Schema.Int,
  label: Schema.optionalKey(Schema.String),
  labelKey: Schema.optionalKey(Schema.String),
  unlisted: Schema.optionalKey(Schema.Literal(true)),
});
// ProjectProgram (:151)
routes: Schema.Array(ProjectRoute),
```

`inspect(loaded, file, unreadable, detailed)` (`:380`) fills it from `programRoutes(program): readonly RouteDeclaration[]`. The line comes from the existing `startOf` helper (`:230`), whose parameter type widens from `Statement` to `Statement | Route`, with `type Route = ReturnType<typeof programRoutes>[number]`, because a route is not a top-level statement. `AstNode` is not used: `langium` is not a dependency of the CLI, and `@eligian/language` does not export the type. It runs inside `withLoadedDocuments`, on the AST only, so it works for a program that does not compile. Routes without a name or a time are left out before the entry is built (A-4), so no `undefined` reaches `Schema.String`. The outline does not change.

### 11. MCP: `eligian_compile` `explain` (FR-041 to FR-043)

```ts
const ExplainedRoute = Schema.Struct({
  /** A path into the full config: routes[0] */
  path: Schema.String,
  name: Schema.String,
  origin: Schema.Literal('route'),
  location: Schema.optionalKey(Schema.Unknown),
});
// Explain (:125): routes: Schema.optionalKey(Schema.Array(ExplainedRoute))

const explainedRoutes = (
  compiled: CompileResult,
  view: View,
  selection?: FragmentSelection
): readonly (typeof ExplainedRoute.Type)[];
```

- `summary` and `full` list every route. A fragment lists the routes whose `timelineUri` is the uri of `config.timelines[selection.timeline]`; an action or a line selection lists none. `path` always has the index in the full `config.routes`. `location` is `compiled.map.routes?.[i]?.location`.
- `explainOf` (`:460`) adds `routes` and `rules.route = ROUTE_RULE` only when the list is not empty. `counts` and `rulesOf` do not change.
- `packages/cli/src/mcp/origin-rules.ts` gets `export const ROUTE_RULE: OriginRule`, outside `ORIGIN_RULES`, which is typed by `OperationOrigin` (R-3). `docs` is `map-program-and-config`. Text (283 characters): ``A `route "<name>" at <time>` in a timeline body: one entry of `routes`, in program order (the first is the home route), with the timeline uri and the position in seconds resolved at compile time; `label`, `label key` and `unlisted` become `label`, `translationKey` and `menu: false`.``
- `fragmentOf` does not change.

### 12. Texts (FR-038, FR-039, FR-043, A-3)

| Text | Change |
| --- | --- |
| `packages/cli/src/main.ts:484-488` | the help of `--determinism` also names the jump to each route on a fresh page |
| `packages/cli/src/mcp/tools/smoke.ts` `DESCRIPTION` | the determinism sentence, the same; "about three times slower" also names the extra engine per route |
| `tools/project.ts`, `tools/compile.ts` `DESCRIPTION` | one phrase each on routes, after the first 200 characters, where the keyword test looks |
| `curriculum/diagnostics/position-nondeterministic.md`, `curriculum/verification-ladder.md` §5 | the fourth path |
| `packages/cli/README.md`, section "Determinism" (`:360-395`) | three engines plus one per distinct route position; the fourth path in the list (**route**: on a fresh page, a jump to the route); route positions are compared too; the closing cost sentence |
| `packages/cli/README.md:486` | the `eligian_smoke` row: the cost of `determinism: true` |
| `specs/061-routes/roadmap.md` §6 | the bullet "Deep links skip history" stays, on one line, and says: `--determinism` covers deep links through the `` `route` path ``; the tour must pass it once it has routes. The final gate checks these words |

## Data and generation

- **No new generated artifact.** `config.routes` and `EligianMap.routes` exist since phase 1. The registry, the HTML metadata and the grammar are not touched.
- **`packages/cli/dist/docs`** is generated from the curriculum by `scripts/generate-knowledge.ts` on every CLI build. Its inputs are the three changed pages. The drift checks are the existing ones in `mcp-knowledge.spec.ts`.
- **`__snapshots__/tools-list-phase3.json.snap`** is updated with `vitest -u` for `mcp-server.spec.ts` only, once, after every description and schema is final. The implementer reads the diff first: only three descriptions and two `outputSchema`s may differ (A-5).
- **Entry goldens** must not be re-recorded. A golden diff is a defect (FR-002).

## Fixtures

- **`__fixtures__/routes/main.eligian` (SC-013)**, with `layout.html`, `styles.css`, `locales.json` and `routes.scenario.json`. A prototype passed `check` (0 / 0), `fmt --check`, `smoke --scenario` and today's `smoke --determinism` on the built CLI. The `route` path does not exist yet, so the new path is not proven on it.
  - Timeline "Main" in `#main`: `route "intro" at 0s`, `route "chapter-2" at 3s label "Chapter 2"`; `on enter` has `on click "#to-credits" navigate to route "credits"` and `selectElement("#menu") addController("NavigationController")`; `on leave` removes both; one event `at 0s..6s` with an inverse end block.
  - Timeline "Credits" in `#credits`: `route "credits" at 1s label key "menu.credits"`, the same menu, one event `at 0s..4s`.
  - Scenario: click `#to-credits` → Credits at 1s; click `#menu a[href="#/chapter-2"]` → Main at 3s.
- **`__fixtures__/dev-routes/`** for the `dev-server.spec.ts` cases: timeline A first (routes at 0s and 3s), timeline B with route `b` and a range before it; plus an error program with two click actions, an event action and an `at` block that call `navigateToRoute(name)`. An event action needs an event name that the validator knows: use `dom-mutation` with `broadcastEvent([1], "dom-mutation")` (an invented name does not compile; probed).
- **`__fixtures__/mcp/determinism/`**: the programs of SC-008, each with the tested timeline second.

## Test plan

Spec files are under `packages/cli/src/__tests__/` unless a path is given. "Reg." marks a test that passes before the change.

| Requirement | Spec file, `describe` / `it` | Assertion |
| --- | --- | --- |
| FR-001 to FR-004, SC-003 | `bundler/runtime-bundler.spec.ts`, `routes` / `turns the URL sync on for a program with routes`, `leaves the entry alone for an empty routes array`, `keeps navigateToRoute of a __route__ action` (reg.), `imports LabelController for a translated route menu`, `… not without NavigationController`, `… not without a translationKey` | exact factory line; `{ routeHistory: true }` once; goldens unchanged. The golden input type has no `routes`, so tests spread them over the built config |
| FR-005, SC-001 | `bundler/bundle-routes.spec.ts` (NEW), `a deep link` / one `it` per hash of programs 1 and 2, `plays on from the route` | the harness of `bundle-runs.spec.ts`: `createBundle`, jsdom, wait for `readyState === 'complete'`, stub the missing browser APIs, evaluate, dispatch `DOMContentLoaded`, await `ready`; then `vi.waitFor` (50 ms) as SC-001 defines |
| FR-005, SC-002 | same, `the history` / `adds one entry per click`, `… none for playback`, `… none for a seek`, `follows Back and Forward`, `goes home on Back to an empty hash` | `history.length` deltas; hash, `currentRoute.name`, timeline and position after each step |
| FR-004, SC-003 | same, `a translated route menu` / `renders its label without a console error` | label text; 0 errors |
| FR-006, SC-016 | `packages/language/src/__tests__/route-validation.spec.ts` `home route`; `mcp-knowledge.spec.ts` | `unknown` and `Back` present; `empty or unknown` and `an empty hash and an unknown` absent |
| FR-010, FR-011, FR-016, SC-004 | `dev-client.spec.ts`, `resume with a route hash` / `takes the hash away before the engine starts`, `keeps query, state and other hashes`, `leaves the URL alone without a playhead`, `keeps the playhead and the hash when the engine fails to start` | `run()`, `fakeEngine` with `routes`, `currentRoute` and `navigate` added |
| FR-016, A-6, SC-004 | `dev-client.spec.ts`, `resume with a route hash` / `a gone timeline keeps playing when it was playing`, `a gone timeline stays paused when it was paused` | `switchTimeline` rejects and the hash names a known route: `navigate` was called with the route and `{ history: 'replace' }`; `pause` was not called, or was called once |
| FR-010, FR-016, SC-004 | `dev-server.spec.ts`, `resume on a real bundle with routes` / one `it` per case | timeline, position ±0.1s, `playState`, hash, `history.length`, 0 posted reports |
| FR-012, SC-005 | `error-details-cases.ts` (NEW) run by `engine-error-format.spec.ts` (`errorDetails`) and by `dev-client.spec.ts` (`posts what an error carries`) | one table of values, message and expected fields, with `toEqual` on the whole object. `dev-client.spec.ts` runs it once per channel: every case through `console.error` and `console.warn`, and every case with a single value through `unhandledrejection` (a rejection has one reason). It compares the whole posted object with that channel's `kind` |
| FR-012, SC-005 | `dev-client.spec.ts` / `a selector miss with an error carrying a cause posts exactly today's object` | `console.warn` of an `Error` with a selector-miss message, a cause and the operation fields: `toEqual` on `{ kind: 'selector-miss', message, selector, buildId }` |
| FR-012, SC-005 | `runtime-reports.spec.ts` / `keeps the cause and the operation of a page error`, `refuses a malformed operationPath` | object, `undefined` |
| FR-013, SC-005 | `packages/language/src/compiler/__tests__/eligian-map.spec.ts`, `locateOperationPath` / name, phase, kind, `skipRouteActions`, same operation counted once, one-entry path; the `locateInitFailure` tests unchanged (reg.) | `location`, `exact`, `alternatives` |
| FR-013, SC-005 | `engine-error-format.spec.ts`, `routeErrorLocation` / one `it` per case of FR-013 and A-1 | as SC-005 |
| FR-013, SC-005 | `route-error-contract.spec.ts` (NEW) / `the action name`, `the event listener`, `an unknown route`, `an unreachable route from the URL`, `an unreachable route from an operation` | real engine in `smokeWindow()`, `vi.spyOn(RafPositionSource.prototype, 'getDuration').mockReturnValue(2)` for the last two; captured console arguments joined as the client does |
| FR-014, SC-005 | `dev-server.spec.ts`, `route errors` / the five posts, `a cause that is not a route error`, the existing page-kinds test (reg.) | verbatim terminal line; entry in `dev-errors.json` |
| FR-014, SC-005 | same, `end to end` / `locates a click`, `locates an event action` | the line ends with ` at main.eligian:<line>:<column>` |
| FR-015 | same, `route errors` / `an engine-error stays located` (reg.) | `runtime error: …`, `exact: true` |
| FR-020, SC-010 | `packages/extension/media/__tests__/preview-messages.spec.ts` (reg.) | the options have no `routeHistory` key |
| FR-021, SC-010 | `packages/language/src/lsp/__tests__/code-lens.spec.ts`, `routes` | `lenses()` helper: titles, arguments, none when unresolved or off; description matches `/route/` |
| FR-022, SC-010 | `packages/extension/media/__tests__/timeline-view.spec.ts` | posted messages; `title` |
| FR-023, SC-010 | `packages/extension/src/extension/preview/__tests__/media-resolver.spec.ts` | equal uris (reg.); one missing entry |
| FR-030, SC-006 | `smoke.spec.ts`, `--timeline with routes`; `mcp-smoke.spec.ts` | 0 problems; the config passed to a `createEngine` spy has no `routes` key |
| FR-030, SC-006 | `smoke.spec.ts`, `--timeline with routes` / `a scenario click reaches a route of a left-out timeline` | run with `timelines: ['Main']` and the scenario: the route's timeline and position after the click, 0 problems |
| FR-031, SC-007 | `smoke-media.spec.ts`, `mediaDurations with routes` | exactly 70; compiled duration; both timeline orders |
| FR-032, SC-007 | `smoke.spec.ts` (`raf`, `scroll`; reg.), `smoke-media.spec.ts` (`video`) / click, key, direct call | scenario assertions, 0 problems |
| FR-033, FR-034, SC-008 | `smoke-determinism.spec.ts`, `the route path` / the four programs | count, time, message, line, keys of `actual` |
| FR-035, FR-037, SC-009 | same / `one engine per route position`, `leaves the URL alone`; existing tests unchanged (reg.) | 4 and 5 engines; `location.hash` empty and `history.length` unchanged after the run |
| FR-036, SC-015 | `smoke.spec.ts`, `route errors` / the four cases | one problem each; verbatim message and location |
| FR-038, SC-014 | gate step (Build integration, final gate) | the old sentence is gone, and the bullet names the `route` path and the tour's condition |
| FR-039, A-3, SC-017 | `routes-cli.spec.ts` / `names the route path in the help`; `mcp-server.spec.ts`; `mcp-knowledge.spec.ts` (the two pages, and the README, which it already reads at `:1635`) | `/route/i`; the README's "Determinism" section has neither `Three fresh engines` nor `three more times` |
| FR-040, SC-011 | `mcp-project.spec.ts`, `routes` | exact array; also with a compile error; `null`; `[]`; agreement with `outline` |
| FR-040, A-4, SC-011 | same / `leaves out a route with a syntax error` | one valid route and one incomplete `route` line: only the valid one, as in `outline`; the call succeeds |
| FR-041, FR-042, SC-012 | `mcp-compile.spec.ts`, `explain` / `lists the routes` per view, `counts operations only` | the existing `at(value, path)` helper resolves each `path` in the `full` config |
| FR-041, FR-042, SC-012 | same / `no routes and no route rule without a route` | every view of a program without routes, and an action fragment of a program with routes: `not.toHaveProperty('routes')` on `explain`, `not.toHaveProperty('route')` on `rules` |
| FR-042, SC-012 | `mcp-knowledge.spec.ts` (`:1594`) | 1 to 300 characters; the `docs` id exists |
| FR-043, SC-012 | `mcp-server.spec.ts` (`:138`, `:220-233`) | snapshot, limits, `/route/i` |
| SC-013 | `routes-cli.spec.ts` (NEW) | the four spawned commands: exit 0 and 0 problems in the JSON |
| SC-014 | gates | all exit 0 |

`eligian_project` and `eligian_compile` are tested in process, as the existing specs do. `mcp-smoke.spec.ts` is not: its handler spawns the built `bin/cli.js` (`requireFreshBundle()`, `:79`), so its FR-030 case sees the change only after `pnpm -C packages/cli build`. No inspector command is added; CI's inspector gate keeps running.

## Build integration

- **No change** to package scripts, `esbuild.mjs` (it already maps `@eligian/language/mcp`), `exports`, `files`, dependencies or `ci.yml`.
- **No CHANGELOG or version change, and in the README only the determinism texts** (A-3); the README feature list is phase 4.
- **Build order while implementing**: `pnpm -C packages/language build` after group 1 and before CLI tests; `pnpm -C packages/cli build` before `routes-cli.spec.ts`, `mcp-smoke.spec.ts`, `smoke-determinism.spec.ts`, the other specs that call `requireFreshBundle()` and the specs that read `dist/docs`. `requireFreshBundle()` fails on any source file newer than the bundle, so each group that changes source rebuilds before it runs them.
- **Gate after every group**: `pnpm typecheck`, `pnpm typecheck:tests`, `pnpm run ci`, the specs of the group. `pnpm effect:check:language` after group 1; `pnpm effect:check:cli` after groups 2, 3 and 4; both in the final gate.
- **Final gate**: the commands of SC-014, including `pnpm test:coverage:ci` and `pnpm run smoke:examples:determinism` (about 5 minutes), and the text check of FR-038, which exits 0 only when the old sentence is gone and the corrected bullet is there:

```bash
! grep -q "which is the same property" specs/061-routes/roadmap.md &&
  grep "Deep links skip history" specs/061-routes/roadmap.md | grep '`route` path' | grep -q "tour must pass"
```

## Order

Groups are sequential. Items inside a group touch different files and can run in parallel, unless stated otherwise.

1. **Language**: module 5 with the prefix constant in `constants.ts`; the `mcp.ts` exports; the FR-006 message; the route lenses. Then build the package.
2. **Leaf modules**: bundler (1); `media-clock.ts` (7); `engine-error-format.ts` with `runtime-reports.ts` (4, 6); extension (9); `project.ts` (10); `compile.ts` with `origin-rules.ts` (11).
3. **Integration, two parallel tracks**:
   - smoke, one task after the other because they share `smoke-runner.ts`: FR-030, FR-036, FR-033;
   - dev: client (3), then `dev-server.ts` (6).
4. **Texts** (12), the three curriculum pages, the README's determinism texts, then the `tools/list` snapshot. The snapshot comes last because it depends on groups 2 and 4.
5. **End to end**: the routes fixture with `routes-cli.spec.ts`; `bundle-routes.spec.ts`; `route-error-contract.spec.ts`; the end-to-end cases of `dev-server.spec.ts`.
6. **Final gate**.

## Risks and mitigations

- **Eligius' wording changes in an update.** Four regular expressions depend on it. `route-error-contract.spec.ts` takes each text from the installed package, so an update fails there and not in a user's terminal. When a text does not match, the report falls back to today's unlocated line.
- **The two implementations of the error details drift apart.** One case table runs against both (C-7).
- **jsdom globals.** The engine specs share `window`, `history` and patched prototypes. Each engine is destroyed before the next starts (only one can own the URL of a window, engine `:2331`), spies are restored in `afterEach`, and the hash is reset with `replaceState`. Bundle specs use a JSDOM instance of their own.
- **The bundle starting twice in jsdom**, which happens when it is evaluated before `readyState` is `complete` (spec, Edge cases). The shared harness waits for it.
- **Timing in history tests.** Eligius coalesces URL writes for 250 ms. Tests poll for the target state and never sleep for a fixed time, except for the 300 ms of "plays from it", which SC-001 defines.
- **Langium singleton.** `programRoutes` and `resolveRouteTime` are pure and run inside the section that already holds the compiler lock. No cache and no module-level state.
- **Stdout in `eligian mcp`.** `eligian_project` and `eligian_compile` only extend their results; nothing prints. The new engines never run in the server process: `eligian_smoke` spawns `bin/cli.js`, reads the child's stdout as ndjson, and sends every other line and the child's stderr to the server's stderr (058 FR-041, FR-044). This phase does not change that.
- **Determinism run time.** One engine per distinct route position, each visiting one position. Programs without routes pay nothing (SC-009). For `eligian_smoke` these engines count against the child's `timeoutMs` (default 45000): a program with many routes can come back with `partial: true`. The tool already answers that way today; the description and the README name the extra cost and advise `timelines` (module 12). The tour's cost is measured in phase 4, when it gets routes.
- **Start-up time.** No new import in the CLI's entry path; `main.ts` changes text only.
- **Windows paths.** Locations go through `inFile` and `path.relative`. Verbatim assertions use a file at the project root (`main.eligian`), so no separator appears in them.
- **Coverage.** `client-runtime.ts` is excluded from CLI coverage, so its new branches do not count either way. The other new branches are covered by unit specs.
- **`route` on a timeline that shares its media file with another one.** Two such timelines have the same uri, so routes and paths cannot tell them apart. This is an existing limit of media timelines and is not changed here.

## Review notes

- The spec's new-components table names `errorTextWithCause(error: Error): string`; the plan replaces it with `errorDetails` (C-6).
- The client resume code, the `route` path and the shapes of the click and event-action errors were probed with throwaway scripts. They are not repo tests; the specs above must reproduce them.
- Plan review (2026-12-22): every issue was applied; none was rejected and no threshold was relaxed. The two issues on the import constraint of `engine-error-format.ts`, and the two on `ROUTE_ACTION_PREFIX`, were each resolved together. The constant went into the existing leaf module `compiler/constants.ts`, not a new one.
- README: of the two proposed fixes, the correction in this phase was taken over a deferral, because the section is wrong as soon as FR-033 ships (A-3).
- FR-012 case table: a rejection has a single reason, so the cases with several console arguments do not run through `unhandledrejection`.
