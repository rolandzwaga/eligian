# Feature Specification: routes and deep links, Phase 3: runtimes

**Feature**: spec 061 (routes and deep links, Eligius 4.5.0), Phase 3 of `specs/061-routes/roadmap.md` §4
**Branch**: `chore/eligius-4.5.0` (phase 1 is `f31148e`, phase 2 is `3d671cd` = HEAD, checked 2026-12-22)
**Created**: 2026-12-22
**Status**: Draft (specify stage; clarifications Q1 to Q7 answered by the user 2026-12-22, see Clarifications)
**Input**: roadmap §4 "Phase 3: runtimes" (items 1-5 and its exit), the goal and success criterion in §1, the decisions D1-D4 in §3, the tests in §5, the risks in §6; the Eligius hand-off `../eligius/specs/009-routing/eligian-handoff.md` (H4 "Engine, factory and operation API", H5 step 4). Claims about existing code were checked at HEAD with typegraph (`ts_module_exports`, `ts_references`, `ts_navigate_to`) or by reading, and are cited as `file:line`. Eligius behaviour is cited from the installed package, `node_modules/eligius/dist/engine-factory-53259a39.mjs` ("engine" below). Statements marked **probed** were observed by running the built CLI, or a bundle it built, in jsdom.

## Overview

Phases 1 and 2 let a program declare routes (`config.routes`) and navigate to them (`navigate to route "<name>"`). No runtime uses the URL yet, and some tools ignore routes or fail on them. This phase makes the five runtimes and tools route-aware:

1. **Bundle**: a program with routes owns the URL hash. `#/<route>` opens there, Back and Forward work, playback adds no history entries.
2. **`eligian dev`**: after a rebuild the saved playhead wins over the URL hash and the URL follows it, and route errors are located in the source.
3. **Preview**: starts at a route, without `routeHistory`.
4. **Smoke**: clicks to routes work in scenarios on `raf`, media and `scroll` timelines, `--timeline` works with routes, `--determinism` compares a jump to each route, and route errors are located in the source.
5. **MCP**: `eligian_project` gets a structured route list beside the route nodes its outline already has, and `eligian_compile` `explain` gives the origin of each route.

It also corrects the text of the `route-home-not-at-start` warning, which says more than a bundle does with an empty hash (FR-006).

### What probing found

| # | Observation (probed) | Requirement |
| --- | --- | --- |
| P-1 | The bundle ignores the hash: the factory has no `routeHistory`. With the option patched in, `#/b`, Back, Forward and the unknown name behave. An empty hash at `init()` does not navigate: the presentation starts at 0s of the first timeline, and the URL gets the current route's hash when there is one (engine `:2401-2403`; Eligius README, `init()` with no hash). Only Back to an entry with an empty hash goes to the home route (`_followUrl`, engine `:2434`) | FR-001, FR-005 |
| P-2 | `navigateToRoute` already reaches the bundle's importer from the synthetic `__route__*` actions | FR-003 (regression test only) |
| P-3 | A bundle with `NavigationController` and a `label key` route fails with `createImporter: unknown system name 'LabelController'` | FR-004 |
| P-4 | `eligian smoke --timeline Main` fails when a route is on a left-out timeline: `Invalid configuration at routes[2].timelineUri: no timeline has uri 'Other'` | FR-030 |
| P-5 | On a media timeline, a click to a route past the last event fails in smoke only: the fake clock's duration is the compiled duration (`beyond the timeline duration of 2s`). A fake duration equal to the route position is not enough: `play()` puts an element that is at its end back to 0 (`media-clock.ts`, `value('play', …)`) | FR-031 |
| P-6 | A route jump is **not** the same as today's determinism paths, which all start with `switchTimeline(uri, 0)`. On a timeline that is not the program's first, a range `at 0s..2s [ addClass("o") ] [ ]` passes `--determinism`, but a click to a route at 3s of that timeline shows the element without the class. (On the first timeline the `end-back` path already reports it.) What an earlier jump left behind can hide this: with a second range `at 5s..8s` that adds the same class, visiting a route at 7s first and then the route at 3s shows the class | FR-033 |
| P-7 | A rebuild under `eligian dev` that removed the URL's route posts a false "unknown route" warning and shows the wrong place before the resume jumps | FR-010 |
| P-8 | A route error raised by a click or an event action is reported without a location, and for a click also without the route name (only the `cause` has it). Smoke has the same gap: `smoke-console-error` says `… action 'go' (start) failed for DOM event 'click'`. For an event action the message has the route name, but there is no location in either tool | FR-012 to FR-015, FR-036 |
| P-9 | `eligian_project` already shows each route as an outline node under its timeline (`route "<name>"`, its line, the position as text): `EligianDocumentSymbolProvider.route` feeds `outline` | FR-040 |

P-6 contradicts roadmap §6, which says that passing `--determinism` is "the same property" as a correct deep link. This phase adds the `route` path (FR-033) so that `--determinism` covers it, and FR-038 corrects the sentence.

## Scope and non-goals

In scope: roadmap §4 phase 3 items 1-5, and the text of `route-home-not-at-start` (FR-006, SC-016).

Out of scope:

- **Phase 4** ("documentation and reach"): `LANGUAGE_SPEC.md`, the `eligian_docs` chunk on routes and deep links, the description of `config.routes` in `generate-knowledge.ts`, the brief tree and `TREE_VERSION`, the `chapters` starter, the tour's routes, README feature list, CHANGELOG, snippets and the MCP eval. The exit criterion of this phase is "the success criterion of section 1, except the tour (phase 4)".
- **`routeHistory` in the preview or the smoke runner** (roadmap §1 and §6: "the preview and smoke never enable `routeHistory`").
- **Branching presentations, action routes, a rewrite of `navigate "<timeline>"`** (roadmap §1).
- A CLI flag or DSL setting for the hash prefix or for turning the URL sync off. The roadmap names only `routeHistory: true`; the prefix is Eligius' default `#/`.
- New scenario step kinds or assertions for routes. A click plus the existing `timeline` and `position` assertions cover it.
- New stops in the plain smoke walk: `boundaries()` and the printed position counts stay as they are.

## User scenarios and testing

### User story 1: a shared link opens the right chapter (P1)

A reader opens `presentation/index.html#/chapter-2`. The presentation lands on chapter 2 and plays from there. After clicking `navigate to route` buttons, Back and Forward move between the visited chapters.

**Independent test**: build a bundle, open it in jsdom with a hash (SC-001, SC-002).

### User story 2: edit without losing your place (P1)

An author has `eligian dev` paused at 12s of a timeline, with `#/chapter-2` in the URL, and saves the file. The page reloads at 12s of that timeline, still paused, without a false warning, and the URL agrees with the page. A save that breaks the start of the engine, or removes that timeline, does not lose the chapter.

**Independent test**: the dev client in jsdom with a saved playhead and a hash (SC-004).

### User story 3: smoke catches a chapter that only works when played from the start (P1)

A timeline shows its title in an early range with an empty end block. Playing from 0s looks right; opening the chapter's route does not show the title. `eligian smoke --determinism` reports the element at the range that caused it.

**Independent test**: the P-6 program (SC-008).

### User story 4: a route error points at the source (P2)

A host passes a wrong name through an action parameter to `navigateToRoute`. The `eligian dev` terminal and `.eligian/dev-errors.json` name the route and the source position of the call.

**Independent test**: SC-005.

### User story 5: preview a chapter (P2)

The author starts the preview at a route from the editor or from the timeline view.

**Independent test**: SC-010.

### User story 6: an agent sees the routes (P2)

A coding agent calls `eligian_project` and gets every route with its timeline and position, also when the program does not compile. `eligian_compile` with `explain: true` says which declaration produced each `routes[i]`.

**Independent test**: SC-011, SC-012.

## Requirements

### Functional requirements

#### Bundler (roadmap §4 phase 3 item 1)

- **FR-001**: When `config.routes` is non-empty, `generateEntryPoint` (`packages/cli/src/bundler/runtime-bundler.ts:162`) MUST create the factory with `{ routeHistory: true }` as its third argument (today `:260`, `new EngineFactory(createBundleImporter(), window)`).
- **FR-002**: Without routes, or with an empty `routes` array, the generated entry MUST be byte-identical to today's (the rule that spec 060 set for renderers and templates, `:233-239`).
- **FR-003**: `navigateToRoute` MUST be among the bundle's `createImporter` operations when a synthetic `__route__*` action or a direct call uses it. `extractUsedOperations` (`:22`) already does this (P-2); this FR adds the regression test.
- **FR-004**: `extractUsedSystemEntries` (`:85`) MUST add `LabelController` to `controllers` when the config uses `NavigationController` and at least one route has a `translationKey`. `NavigationController` creates it by name (engine `:11374`). No other config may gain the import; `PinnedLabelController` keeps not needing it (`runtime-bundler.spec.ts:440`).
- **FR-005**: A bundle with routes MUST, through Eligius' adapter:
  - start at the route the hash names and play from it;
  - with an empty hash, start at 0s of the first timeline as today, with the URL replaced by the current route's hash when there is one (P-1);
  - warn once and start at the home route when the name is unknown;
  - go to the home route on Back to an entry with an empty hash;
  - push one history entry per `navigate to route` click to another route, and none for playback or seeks.
- **FR-006**: The bundle follows Eligius: with an empty hash it starts at 0s of the first timeline, and no start-up code goes to the home route. The message of the `route-home-not-at-start` warning (`packages/language/src/validators/route-validator.ts:333`) and its diagnostics page (`packages/cli/src/mcp/knowledge/curriculum/diagnostics/route-home-not-at-start.md`) MUST say that with `routeHistory` only an unknown route name, or Back to an entry without a hash, opens the home route, and MUST NOT say that opening the page with an empty hash does. The code, the severity, the condition and the advice (a route at 0s on the first timeline, before every other route) stay. Tests and any doc comment with the wrong claim MUST follow. This replaces the wording clause of FR-037 of the phase 1 spec.

#### `eligian dev` (item 2)

- **FR-010**: When a saved playhead exists after a rebuild, it MUST win over the URL hash: the page lands at its timeline and position, playing or paused as saved, and the URL MUST follow it. The dev client (`packages/cli/src/dev/client-runtime.ts:155-177`) removes a hash that starts with `#/` with `history.replaceState` before the bundle's engine reads it. The client is a classic script that runs before the deferred module, so the order is given. The client remembers the removed hash (FR-016). Query string, `history.state` and any other hash are kept, and `history.length` does not change. When the resume ends at a position without a current route (`engine.currentRoute` is `undefined`), the client removes the `#/` hash once more: Eligius wrote the 0s route of the first timeline there during `init()`, and it does not write the URL for "no route". So after a resume the URL names the current route or no route, never another one.
- **FR-011**: Without a saved playhead (first open, a manual refresh) the client MUST leave the URL alone, so the hash decides, as in a bundle.
- **FR-016**: When the saved playhead cannot be restored, the client MUST keep the place:
  - the saved timeline is not in the rebuilt configuration: the page goes to the route that the removed hash named, if the rebuilt configuration still has it, with the URL naming that route; otherwise it stays at the start (0s of the first timeline), and the URL names the current route or no route. In both cases the page is playing or paused as saved, `history.length` does not change, and the client still logs `could not resume` as today;
  - the engine failed to start (`window.EligiusBundled.ready` rejects, or there is no engine): the client keeps the saved playhead unchanged in `sessionStorage` and puts the removed hash back with `history.replaceState`, so that the reload after the fix resumes there (FR-010). Without a removed hash, the URL gets none.
- **FR-012**: The dev client MUST forward what a route error carries, as separate optional fields; `message` stays as it is today. When a console argument or a rejection reason is an `Error`, the report also has: `cause`, the text of its `cause` chain, each text once and only when neither `message` nor a text already taken from the chain contains it; and `operationSystemName`, `operationIndex` and `operationPath` from the first error in the chain (the error itself included) that has them. An error with neither posts exactly today's object. `parseRuntimeReport` (`packages/cli/src/dev/runtime-reports.ts`) accepts these four as optional fields on the page kinds, and refuses a malformed one as it does for `engine-error`.
- **FR-013**: One shared function in `packages/cli/src/smoke/engine-error-format.ts` MUST locate a route error for `eligian dev` and for `eligian smoke`:
  - innermost operation is `navigateToRoute`: the operation found by following `operationPath` through the map. A page error has no action id, so several actions can fit, and the candidates are narrowed first:
    - when Eligius' message names the action (`action '<name>' (start|end) failed …`, engine `:10436`), only the actions of that name are candidates, and the phase in the message picks their start or end operations; when none of them fits, there is no location;
    - when the message is Eligius' eventbus report (`Error in eventbus listener for "…"`, engine `:12784`), only event actions are candidates;
    - when the route name is unknown (Eligius' `unknown route` text in the message or the cause), the generated `__route__*` actions are left out, because the compiler checked the names they use;
    - of what is left, the first (config order) is the location and the others are its alternatives;
    - candidates that lead to the same operation count once;
  - the message is Eligius' report that a known route could not be reached (`[EngineServices] navigateToRoute('<name>'): engine.navigate() failed …`, engine `:17380`, or `[RouteHistoryAdapter] Navigating to route '<name>' from the URL failed …`, engine `:2479`): the route's declaration, from `EligianMap.routes` (`packages/language/src/compiler/eligian-map.ts:68`);
  - anything else, including an unknown name in the URL (engine `:2464`), which has no source: no location.

  The narrowing and the unreachable-route case depend on Eligius' wording, so a contract test against the installed `eligius` MUST cover each wording used (SC-005).
- **FR-014**: `describeReport` (`packages/cli/src/dev/dev-server.ts:452-531`) MUST use FR-013 for the page kinds. For a route error, the message has the `cause` text of FR-012 appended and then, when there are alternatives, `[or at …]` as engine errors do (`alsoAt`); the terminal line ends with ` at <file>:<line>:<column>`; and the `dev-errors.json` entry has `file`, `line`, `column` and, as for engine errors, `exact` and `alternatives` (existing optional fields of `DevError`). `kind` and the prefix do not change. Page reports that are not route errors keep their exact output, also when they carry a `cause` or operation fields.
- **FR-015**: Route errors that arrive as `engine-error` (a `navigateToRoute` in a timeline event) are located today; a regression test MUST keep it so.

#### Preview (item 3)

- **FR-020**: The preview MUST NOT enable `routeHistory`. `packages/extension/media/preview.ts:144-146` keeps its options (`{ eventbus }`); a test asserts it on the arguments of the `EngineFactory` constructor.
- **FR-021**: `EligianCodeLensProvider` MUST show `▶ Preview from <t>s` above each `route` declaration, with the existing command `eligian.previewAt` and the arguments `(documentUri, timelineUri, position)`. The position is `resolveRouteTime`; a route whose time does not resolve gets no lens. `eligian.codeLens.preview` turns these lenses off with the others, and its description names routes (`packages/extension/package.json:102-106`). No new command and no palette entry is added.
- **FR-022**: A double-click on a route marker in the timeline view MUST start the preview at the route's position, through the existing `eligian.previewAt`, with the message that bars use (`packages/extension/media/timeline-view.ts:88-92`, today bars only). The marker's tooltip says so. A single click still goes to the source.
- **FR-023**: A preview of a program with a route on a media timeline MUST work:
  - `routes[].timelineUri` gets the same value as that timeline's `uri`. `MediaResolver` already does this: its generic walk rewrites every media property, and `isMediaProperty` (`packages/extension/src/extension/preview/MediaResolver.ts:172`) accepts `timelineUri` through its `Uri` suffix. This part needs a regression test only, no route-specific rewrite;
  - a missing media file is listed once in the missing-files message, however many routes name it. This is the only code change (`MediaResolver.ts:223-225` pushes without a check for duplicates).

#### Smoke (item 4)

- **FR-030**: With `--timeline`, the config smoke runs (`runnableWith`, `packages/cli/src/smoke/smoke-runner.ts:206-217`) MUST contain only the routes of the timelines it contains, and no `routes` key when none remain. This covers the walk, `--determinism` and the `timelines` argument of `eligian_smoke`. The scenario keeps every timeline and every route.
- **FR-031**: On a media timeline with a route at or past its compiled duration, the fake media duration (`mediaDurations`, `packages/cli/src/smoke/media-clock.ts:45-54`) MUST be the largest route position on that timeline plus 60s, so that playback goes on from the route (P-5). When several timelines use the same source and one of them is extended this way, the source gets the largest value, whatever the declaration order; today the last timeline overwrites the earlier ones (`:50`). All other sources keep the value they have today.
- **FR-032**: Scenario steps that click or press a key on a `navigate to route` interaction, or that reach a direct `navigateToRoute`, MUST land on the route's timeline and position, checked with the existing assertions. This works today for `raf` timelines and for `scroll` timelines with a duration (both probed) and must stay so; FR-031 completes media timelines. No new step kind.
- **FR-033**: `--determinism` MUST cover route jumps. For each played timeline with routes:
  - the route positions join the positions that the `linear`, `fresh` and `end-back` paths compare;
  - a fourth path, `route`, visits each distinct route position on a fresh engine of its own: `init`, then `engine.navigate(<name>, { history: 'none' })` and `pause()`. It visits neither 0s nor another route first (P-6). Its states are compared with `linear` at the route positions.
- **FR-034**: A difference of the `route` path MUST be a `position-nondeterministic` error in the existing format: the message names the path (`after the route path`), the location follows the existing range rule (`rangeLocation`), the `actual` JSON has a `route` key only at route positions, and one difference seen on several paths stays one problem.
- **FR-035**: A timeline without routes MUST still build exactly three engines and give the same output as today.
- **FR-036**: Smoke MUST report route errors through FR-013: for a route error, such as a failing `navigateToRoute` in a scenario, `captureRuntime` (`smoke-runner.ts:476-525`) gives the `smoke-console-error` problem the route location and appends the `cause` text, which names the route, to its message, with `[or at …]` for alternatives, as FR-014 does. All other console problems keep their exact message and get no location. Codes and severities do not change. `smoke-console-warn` is not touched: the only route error that Eligius warns about comes from the `RouteHistoryAdapter`, which smoke never has (FR-037).
- **FR-037**: The smoke engines MUST NOT get `routeHistory` (`createEngine`, `:252-272`).
- **FR-038**: The bullet "Deep links skip history" in roadmap §6 MUST be corrected, because phase 4 works from it: it says that `--determinism` covers deep links through the `route` path of this phase, and that the tour must pass it once it has routes.
- **FR-039**: The help text of `eligian smoke --determinism` (`packages/cli/src/main.ts:485-488`) and the description of the `eligian_smoke` tool (`packages/cli/src/mcp/tools/smoke.ts`), which name three paths today, MUST also name the jump to each route on a fresh page. The description stays within the limits that `mcp-server.spec.ts:220-233` checks, and the `tools/list` snapshot is updated with it. The curriculum pages `diagnostics/position-nondeterministic.md` (body at most 120 words) and `verification-ladder.md` §5 (page at most 1,500 words) and the determinism texts of `packages/cli/README.md` (the section "Determinism" and the `eligian_smoke` row of the tool table) MUST also describe the `route` path.

#### MCP (item 5)

- **FR-040**: Each program section of `eligian_project` MUST have `routes`: one entry per route in program order (the first is the home route), with `name`, `timeline` (source name), `position` in seconds or `null` when the time does not resolve, `line`, and `label`, `labelKey` or `unlisted: true` when declared. It is read from the AST (`programRoutes`, `resolveRouteTime`), so it works for a program that does not compile. A program without routes has `[]`. A route without a name or a time (a syntax error) is left out, as in the outline.
  - This is deliberately a second view (P-9, R-6). The route nodes in `outline` stay unchanged; the names, lines and positions of both views MUST agree.
- **FR-041**: `eligian_compile` with `explain: true` MUST add `routes` to `explain`: one entry per emitted route with `path` (`routes[<i>]`), `name`, `origin: "route"` and `location`. `path` is a path into the full compiled config (what `view: "full"` returns), also in `summary`, which returns no config, and in a fragment, whose `fragmentOf` result has no `routes` and does not gain them. `full` and `summary` list every route, a timeline fragment only its own, and an action fragment none. The key is absent when there is no entry to list.
- **FR-042**: `explain.rules` MUST contain `route` exactly when `explain.routes` is present, with at most 300 characters and a `docs` id that `eligian_docs` resolves today (`map-program-and-config`, which already lists the generated `__route__<name>` action; phase 4 may point it at its new chunk). `counts` still counts operations only.
- **FR-043**: The `DESCRIPTION`s of both tools MUST mention the routes, within the limits that `mcp-server.spec.ts:220-233` checks. The `tools/list` snapshot (`mcp-server.spec.ts:138`) changes in the three descriptions (FR-039, this FR) and in the `outputSchema` of `eligian_project` and `eligian_compile` (the new `routes`), and nowhere else.

### Key entities

- **Saved playhead**: `sessionStorage['eligian-dev-playhead']` = `{ uri, position, playing }`, written by the dev client just before a reload (`client-runtime.ts:180-190`).
- **Route path**: the fourth determinism path (FR-033), one engine per distinct route position.
- **Route entry (MCP)**: FR-040 and FR-041 describe the two shapes. They differ because one is about the source and the other about the compiled config.

## Readings (decided here where the roadmap leaves a detail open)

- **R-1**: "`--determinism` treats a route jump like a seek" means: a route jump is one more way to reach a position and must give the same DOM. Adding route positions to the existing paths alone misses P-6, because those paths visit 0s first. This goes further than the roadmap's literal text (decided by the user, Q3).
- **R-2**: The other jump paths visit all positions on one engine, latest first (ruling of 2026-11-05, header of `determinism.ts`). The `route` path does not: a range around a later route can leave a class behind that hides the missing one at an earlier route (P-6, observed). A shared link always opens on a fresh page, so each route gets a fresh engine. The cost is one engine per distinct route position. When two routes share a position, the first is used.
- **R-3**: "Carries their origin" (item 5) is an entry of its own, not a new `OperationOrigin`: a route is not an operation, and `ORIGIN_RULES` is typed by `OperationOrigin` (`packages/cli/src/mcp/origin-rules.ts:14`).
- **R-4**: "Locate route errors" covers errors that have a source. A wrong name in the URL keeps Eligius' message, which lists the known routes.
- **R-5**: The roadmap asks for located route errors in `eligian dev` only (item 2). FR-036 adds smoke because item 4 makes `navigateToRoute` part of its scenarios, where a failing one is as hard to find (P-8), and because the locator is the same function (FR-013) in the module both already share. This goes further than the roadmap (decided by the user, Q4). It is limited to route errors, so no other report changes.
- **R-6**: "`eligian_project` lists the routes" is not met by the outline alone. Its route nodes have no numeric position, no `label`, `labelKey` or `unlisted`, and are nested per timeline, so the program order and the home route are not visible.
- **R-7**: "Keep the place" (FR-016) keeps the saved play state too, as FR-010 does for a restored playhead.
- **R-8**: An action name in Eligius' message that fits no action in the map gives no location rather than a guess from the other actions.

## Success criteria

Spec files are under `packages/cli/src/__tests__/` unless a path is given.

- **SC-001** (exit; FR-001, FR-005): `bundler/bundle-routes.spec.ts` (new) builds bundles with `createBundle` and runs them in jsdom. **Measurement** (also for SC-002): after `await EligiusBundled.ready`, poll with `vi.waitFor` (interval at most 50 ms) until `engine.currentRoute?.name` and `engine.currentTimelineUri` are the expected ones; for a start without a route, `ready` is enough. Then read the position, `playState` and `location.hash` in the same tick. The position is within 0.25s and `playState` is `playing`. For "plays from it" (FR-005), a second reading 300 ms later is on the same timeline and has a greater position.
  - Program 1 has routes `a` (0s) and `b` (3s) on its first timeline and `c` (2s) on its second. Hash `''` gives the first timeline at 0s with `location.hash` `#/a`; `#/b` and `#/c` give their timeline and position.
  - Program 2 has its first route at 3s of the first timeline. Hash `''` gives the first timeline at 0s, with `location.hash` still empty; `#/zz` gives the home route at 3s and exactly 1 warning containing `unknown route 'zz'`.
- **SC-002** (exit; FR-005): the same spec, on program 1, measures `history.length`: +1 per click to another route, +0 while playing across a route boundary, +0 for a seek. After the clicks `a` → `b` (same timeline) and `b` → `c` (other timeline), two `history.back()` and two `history.forward()` calls go to `b`, `a`, `b` and `c`. After each one settles (the measurement of SC-001), `location.hash` is the target route's, `engine.currentRoute.name` is that route, and the timeline and the position (within 0.25s) are the route's. On program 2, a click to another route and `history.back()` to the empty entry give the home route at 3s.
- **SC-003** (FR-002, FR-003, FR-004): `bundler/runtime-bundler.spec.ts`: the existing entry goldens pass unchanged; `generateEntryPoint({ ...config, routes: [] }, operations)` does not contain `routeHistory` and its factory line equals `new EngineFactory(createBundleImporter(), window)`; the entry of a config with routes contains `{ routeHistory: true }` once; `extractUsedOperations` returns `navigateToRoute` for a config with a `__route__*` action; `LabelController` is imported for `NavigationController` plus a `translationKey` route, and not when either is missing. In `bundle-routes.spec.ts`, a bundle with a translated route menu renders its label with 0 console errors.
- **SC-004** (FR-010, FR-011, FR-016):
  - `dev-client.spec.ts`: with a saved playhead and `#/b`, the hash is gone before the hooks run, and `history.length` and a `history.state` set before `run()` are unchanged; `?x=1` and `#section` are kept; without a saved playhead `location.href` is unchanged.
  - `dev-server.spec.ts`, the real bundle with timeline A (routes at 0s and 3s) first and a saved paused playhead at 3.2s on A, once with `#/gone` and once with `#/b`, where `b` is on timeline B: both give timeline A, a position within 0.1s of 3.2s, a `playState` other than `playing`, 0 posted reports, `location.hash` of A's 3s route, and an unchanged `history.length`.
  - The same bundle with a saved paused playhead on B before B's first route: B at that position, and `location.hash` is empty.
  - The same bundle with a saved paused playhead whose timeline it does not have: with `#/b`, B at `b`'s position (within 0.1s) and `location.hash` `#/b`; with `#/gone`, A at 0s and `location.hash` of A's 0s route. In both, `playState` is not `playing` and `history.length` is unchanged.
  - `dev-client.spec.ts`: with a saved playhead, `#/b` and an `EligiusBundled.ready` that rejects, after it settles `sessionStorage` holds the saved value unchanged and `location.hash` is `#/b`, with `history.length` unchanged; a `reload` event then leaves the saved value as it is. With no hash before, there is none after.
  - `dev-client.spec.ts`: a saved playhead with `playing: true` whose timeline is gone, and a hash that names a known route: the client navigates to the route with `history: 'replace'` and does not pause.
- **SC-005** (FR-012 to FR-015):
  - `engine-error-format.spec.ts` covers each case of FR-013, on a map with two actions that call `navigateToRoute` and generated `__route__*` actions: a message naming the second action gives its call and no alternatives; a message naming an action that fits none gives `undefined`; an unknown name without an action name gives the first of the two calls, the other as the only alternative, and no `__route__*` action.
  - `dev-client.spec.ts`: `console.error(new Error('outer', { cause }))`, where the cause has a text and the three operation fields, and the same error as an `unhandledrejection`, each post one report with `message` `outer`, the `cause` text once and the three fields. A cause text that the message, or a text already taken from the chain, contains is not repeated. An error with neither a cause nor operation fields posts exactly today's object. Further cases:
    - `console.error('Error in eventbus listener for "x":', err)`, where `err` itself has the three fields and no cause (how Eligius logs a failing event action, engine `:12784-12786`), posts those fields and no `cause` key;
    - an error with the chain outer → middle → inner, where middle and inner have the same text and only inner has the operation fields: the text is in `cause` once, and the fields are inner's;
    - `console.warn('…', new Error('outer', { cause }))` posts one `console-warn` with the same `cause` and fields, and a selector-miss warning still posts exactly today's object.
  - `runtime-reports.spec.ts`: `parseRuntimeReport` keeps the four fields on a page kind, and returns `undefined` for a malformed `operationPath` there.
  - `dev-server.spec.ts` posts five reports and checks the terminal line and `dev-errors.json`: a failing `navigateToRoute` behind a click (located at the operation, message contains the route name); the same in an event action; an unreachable route (located at its declaration); an unknown URL name (no location); and an unknown name in an `at 0s..1s [ … ]` block (passed through an action parameter, because a literal one is the compile error `route-unknown`), posted as `engine-error` (the line starts with `runtime error: ` and contains `main.eligian:<line>:<column>` of the call; the entry has the same `file`, `line` and `column`, and `exact: true`).
  - `dev-server.spec.ts`: a posted `console-error` with a `cause` that is not a route error prints exactly its prefix and `message`. The existing test `page kinds print their prefix and are stored without a location` (`:872`) passes unchanged.
  - `dev-server.spec.ts`, end to end with the served client and bundle in jsdom (as the existing test at `:1069`): a real click on an element whose action runs `navigateToRoute` with an unknown name prints a line that contains the name and ends with ` at main.eligian:<line>:<column>`. A second click, whose action uses `broadcastEvent` to start an event action with the same mistake, prints a line that ends with the position of the call in the event action.
  - `route-error-contract.spec.ts` (new) also takes the action-name wording, the eventbus wording (`Error in eventbus listener for "…"`) and the `unknown route` text from the installed `eligius`: a click on an element whose action calls `navigateToRoute` with an unknown name, in a program that also has a `navigate to route` button and a second action with the call, is located at the clicked action's call with no alternatives. It takes both unreachable-route messages of FR-013 from the installed `eligius`, not from literals, so a new wording fails the test. It compiles a program with a route at 5s and runs it on a real engine with `routeHistory: true` while `RafPositionSource.prototype.getDuration` returns 2 (the configuration itself must stay valid: Eligius refuses a `raf` route past the configured duration). Opening `#/<route>` gives the `console.warn` of the `RouteHistoryAdapter`, and an event action that calls `navigateToRoute` gives the `console.error` of `EngineServices` (both probed). For the captured arguments of each, joined to a message as the dev client does, `routeErrorLocation` returns the line and column of the route's declaration.
- **SC-006** (FR-030): `smoke.spec.ts`: `--timeline` naming one of two timelines with routes gives 0 problems, with and without `--determinism`. With `--timeline Main`, a scenario click on a `navigate to route` to a route of the left-out timeline lands there with 0 problems. When the selected timeline has no routes but the other one has, there are 0 problems, and the config that the walk passes to `EngineFactory.prototype.createEngine` (a spy) has no `routes` key. `mcp-smoke.spec.ts` checks the first case through `timelines`.
- **SC-007** (FR-031, FR-032): `smoke.spec.ts` and `smoke-media.spec.ts`, with the existing scenario assertions, so within their 0.1s (`POSITION_TOLERANCE_S`, `packages/cli/src/smoke/scenario.ts:100`):
  - a click on a `navigate to route`, a key press on one, and a click whose action calls `navigateToRoute("<name>")` directly each land on the route's timeline and position, on a `raf`, on a `video` and on a `scroll` timeline (with a duration); 0 problems;
  - on the `video` timeline (a `raf` route past the duration is the compile error `route-time-out-of-range`), a click to a route 8s past the last event lands there, and after a further `{ "wait": 400 }` step the timeline is the same and the position is `greaterThan` that of the click step;
  - `mediaDurations(config)` gives exactly 70 for a timeline with its last event at 2s and a route at 10s, and the compiled duration for a timeline whose routes lie before it. For two `mediaplayer` timelines with the same `src`, one with its last event at 2s and a route at 10s, the other with a duration of 5s and no route, it gives exactly 70 for that `src` in both timeline orders.
- **SC-008** (FR-033, FR-034): `smoke-determinism.spec.ts`, each program with the tested timeline as its second one (P-6):
  - the P-6 program gives exactly 1 `position-nondeterministic` problem, at 3s, whose message contains `after the route path`, at the line of the `0s..2s` range; the sorted keys of its `actual` JSON are `end-back`, `fresh`, `route`. With an inverse end block it gives 0;
  - the P-6 program with the second range `at 5s..8s` that adds the same class and a route at 7s gives the same problem at 3s, so no jump hides another;
  - a class added in `1s..2s` and never removed, with the timeline's end at 10s and a route at 3s, gives exactly 1 problem, at 10s, and its `actual` JSON has only `fresh` and `end-back`.
- **SC-009** (FR-035, FR-037): the existing `smoke-determinism.spec.ts` passes unchanged, including `three engines per non-first timeline`; a timeline with one route position builds exactly 4 engines and one with two builds exactly 5; after a smoke run of a program with routes, `location.hash` is empty and `history.length` unchanged.
- **SC-010** (FR-020 to FR-023):
  - `packages/language/src/lsp/__tests__/code-lens.spec.ts`: one lens per route with a resolved time, none for an unresolved one, none with the setting off. The description of `eligian.codeLens.preview` in `packages/extension/package.json` contains `route`.
  - `packages/extension/media/__tests__/timeline-view.spec.ts`: a double-click on a marker posts `{ type: 'preview', timelineUri, seconds }`, a single click still posts `{ type: 'reveal', range }`, and the marker's `title` names the double-click.
  - `packages/extension/src/extension/preview/__tests__/media-resolver.spec.ts`: `routes[0].timelineUri === timelines[0].uri` after the rewrite (passes today, regression), and one missing file with two routes is listed once.
  - `packages/extension/media/__tests__/preview-messages.spec.ts`, which runs the real `preview.ts` against a mocked `eligius`: its `EngineFactory` mock records the constructor arguments, and for a config with routes the options have no `routeHistory` key.
- **SC-011** (FR-040): `mcp-project.spec.ts`: a two-timeline program returns its routes in program order with exact positions, labels and lines; a program with an unrelated compile error returns the same list; an unresolvable time gives `position: null`; a program without routes gives `[]`. For each entry, the `outline` has a node `route "<name>"` under that timeline with the same line, whose `detail` is the same position (or, for `null`, the time as written). A program with one valid route and one incomplete `route` line returns only the valid one, as `outline` does, and the call does not fail.
- **SC-012** (FR-041 to FR-043): `mcp-compile.spec.ts`: `full`, `summary`, a timeline fragment and an action fragment return the entries FR-041 defines; each `path` resolves in the config that `view: "full"` returns for the same program, to a route with the entry's `name`; `rules.route.docs` resolves through `eligian_docs`; a program without routes has neither key. In `summary`, `counts` has no `route` key and is deep-equal to the counts of the same program without its `route` declarations (a program that does not navigate to them, so that it still compiles). `mcp-knowledge.spec.ts` (`:1594`, which today checks only `ORIGIN_RULES`): `ROUTE_RULE.rule` has 1 to 300 characters and its `docs` id exists. `mcp-server.spec.ts` passes with the updated snapshot, and in `tools/list` the descriptions of `eligian_project` and `eligian_compile` each match `/route/i` (neither does today).
- **SC-013** (exit): the four gates of the success criterion in roadmap §1, on a program with routes, because no example has routes before phase 4. The new fixture `packages/cli/src/__tests__/__fixtures__/routes/main.eligian` has a layout, styles, locales, routes on two timelines, `navigate to route` buttons and a `NavigationController` menu with a literal and a translated label. Its `routes.scenario.json` clicks one route button and one menu entry and asserts the timeline and the position after each. `routes-cli.spec.ts` (new) spawns the built CLI (`requireFreshBundle()` first) with:
  - `node packages/cli/bin/cli.js check <fixture> --format json`: exit code 0, 0 errors, 0 warnings, so no `eligius-E001`;
  - `node packages/cli/bin/cli.js fmt --check <fixture>`: exit code 0;
  - `node packages/cli/bin/cli.js smoke <fixture> --scenario <scenario> --format json`: exit code 0, 0 problems;
  - `node packages/cli/bin/cli.js smoke <fixture> --determinism --format json`: exit code 0, 0 problems.
- **SC-014** (gate; FR-038): `pnpm build`, `pnpm typecheck`, `pnpm typecheck:tests`, `pnpm run ci`, `pnpm test`, `pnpm effect:check` (0 errors, 0 warnings), `pnpm run check:examples`, `pnpm run fmt:examples`, `pnpm run smoke:examples` and `pnpm run smoke:examples:determinism` exit 0. `pnpm test:coverage:ci` passes with the thresholds in the `vitest.config.ts` files not lowered (CLI: lines 77.1, functions 77.6, branches 64.5, statements 76.6). In `specs/061-routes/roadmap.md` §6, the text "which is the same property" is gone, and the bullet "Deep links skip history" says what FR-038 asks.
- **SC-015** (FR-036): `smoke.spec.ts`, on the real engine with a scenario. "The call" is the `navigateToRoute(name)` operation, which gets an unknown name through an action parameter.
  - A click whose action reaches the call gives exactly 1 `smoke-console-error` with severity `error`. Its message contains the cause text exactly once, and with it the unknown route name; its `location` has the file, line and column of the call.
  - The same call in an event action started by `broadcastEvent` gives exactly 1 `smoke-console-error`, located at its call, with today's message unchanged (that message already has the text).
  - With two click actions that reach such a call, clicking the second gives the location of the second's call.
  - A click whose action `bad` fails in a host operation gives exactly 1 `smoke-console-error` with today's message, `Error reported by DOMEventListenerController: DOMEventListenerController: action 'bad' (start) failed for DOM event 'click'`, and no `location`.
- **SC-016** (FR-006): `route-validation.spec.ts`: the `route-home-not-at-start` message contains `unknown` and `Back`, and does not contain `empty or unknown`. `mcp-knowledge.spec.ts`: the diagnostics page of that code contains `unknown` and `Back`, and does not contain `an empty hash and an unknown`. The existing tests of the code (`route-validation.spec.ts`, `check-routes.spec.ts`) keep their counts and severities.
- **SC-017** (FR-039): the output of `node packages/cli/bin/cli.js smoke --help`, in the text of `--determinism`, and the description of `eligian_smoke` in `tools/list` each match `/route/i`; `mcp-server.spec.ts` passes with the updated snapshot. `mcp-knowledge.spec.ts`: both pages and the README's "Determinism" section match `/route/i`, and that section contains neither `Three fresh engines` nor `three more times`.

## Edge cases

- **Hash that is not a route** (`#section`): Eligius leaves a foreign hash alone, and FR-010 removes only `#/…`.
- **History refused by the browser** (some `file://` and sandboxed iframe contexts): Eligius logs it once (engine `:2526`) and the presentation keeps playing. No handling in the bundle.
- **Home route that is not at 0s of the first timeline**: an empty hash starts at 0s of the first timeline without a current route, and an unknown name goes to the home route (FR-005). `eligian check` already warns with `route-home-not-at-start`, whose text FR-006 corrects.
- **Two engines in one page** (`EligiusBundled.init()` called again): the second logs `another engine already owns the URL of this window` (engine `:2331`) and does not sync. The bundle specs must wait for `document.readyState === 'complete'` before evaluating the bundle, otherwise it starts twice in jsdom (probed).
- **Position before the first route of a timeline**: no route is current, so in a bundle the URL keeps the last one. After a dev resume to such a position the client removes the hash (FR-010), so the URL has no route until playback reaches one, and a manual refresh starts at the beginning.
- **Deep link to a media timeline**: browsers may block autoplay without a user gesture. The timeline is then at the position but not playing, as for any media bundle.
- **Real media shorter than a route**: smoke cannot see it (no file is decoded, FR-031 uses compiled positions). In `eligian dev` it is an unreachable route, located by FR-013.
- **Rebuild that removes or renames the timeline of the saved playhead**: `switchTimeline` fails, the client logs `could not resume` as today, and the page goes to the route the URL named if it still exists, otherwise to the start (FR-016).
- **Rebuild whose engine fails to start**: the saved playhead and the hash are kept for the reload after the fix (FR-016). A failed build does not reload, so nothing is lost there.
- **CSS-only rebuild**: swapped in place without a reload, so the URL and the playhead stay.
- **Stale pages**: a report with an old `buildId` is dropped as today, so a route error is never located with another build's map.
- **`--timeline` and automatic navigation**: a `navigateToRoute` that runs by itself during the walk and names a route on a left-out timeline is reported as an engine error at its source. Navigation in automatic lists already has the warning `route-navigation-reruns`.
- **Windows and Linux paths**: route names are not paths. Locations carry the `file` of the map (`inFile`), relative to the project root in the terminal and absolute in `dev-errors.json`. Media sources are matched by the string as compiled.
- **Concurrency on the shared Langium services**: `programRoutes` and `resolveRouteTime` are pure functions of one AST. `eligian_project` reads them inside the existing `withLoadedDocuments` section. No new cache or module-level state.
- **Stdout purity**: the MCP changes only extend result objects; nothing is printed. `eligian_smoke` uses the changed runner, and its console capture stays in place.
- **Missing files**: a missing media file does not affect the `eligian_project` route list; in the preview it is listed once (FR-023).
- **Cold start**: no new dependency and no new top-level import. Programs without routes do no extra work in bundle, dev or smoke.
- **Determinism run time** (Q3): one more engine per distinct route position, each for one position only. No example has routes before phase 4.

## Existing components (verified)

| Component | File | What is reused |
| --- | --- | --- |
| Bundle entry | `packages/cli/src/bundler/runtime-bundler.ts:22`, `:85`, `:162` | `extractUsedOperations(config): string[]`; `extractUsedSystemEntries(config): UsedSystemEntries`; `generateEntryPoint(config, allOperations, host?, templates?): string` |
| Entry goldens | `packages/cli/src/__tests__/bundler/entry-point-golden-inputs.ts` | `ENTRY_POINT_GOLDEN_CONFIG` (uses `NavigationController`, no routes) |
| Dev client | `packages/cli/src/dev/client-runtime.ts:30` | `DEV_CLIENT_SCRIPT`: `describe` `:42`, `post` `:47`, resume `:155-177`, reload `:180-190` |
| Dev server | `packages/cli/src/dev/dev-server.ts:452` | `describeReport(report, build, root)` (module-private) |
| Runtime reports | `packages/cli/src/dev/runtime-reports.ts:35`, `:53` | `PageErrorReport`, `DevError`, `parseRuntimeReport` |
| Error wording and location | `packages/cli/src/smoke/engine-error-format.ts:47`, `:58`, `:68` | `alsoAt`, `inFile`, `selectorLocation(config, map, selector)` |
| Eligian map | `packages/language/src/compiler/eligian-map.ts:51`, `:59`, `:261`, `:311`, `:343` | `EligianMapRoute`, `EligianMap.routes?`, `locateInitFailure(map, failure)`, `followOperationPath` (module-private), `locateConfigPath(map, config, jsonPath)` |
| Smoke runner | `packages/cli/src/smoke/smoke-runner.ts:160`, `:460` | `smokeConfig(config, map, options)`; `boundaries(timeline): number[]` |
| Determinism | `packages/cli/src/smoke/determinism.ts:29`, `:86`, `:257` | `PathKind`; `pathStates(env, timeline, kind, positions)` (also used by `domEquals`, `smoke-runner.ts:389`); `checkDeterminism(env, config, map, options)` |
| Media clock | `packages/cli/src/smoke/media-clock.ts:45` | `mediaDurations(config): ReadonlyMap<string, number>` |
| Routes of a program | `packages/language/src/compiler/transformers/route-times.ts:31`, `:60` | `programRoutes(program)`; `resolveRouteTime(route, resolved?): number \| undefined`; neither is exported from `src/mcp.ts` yet |
| Route AST | `packages/language/src/generated/ast.ts:1459` | `RouteDeclaration { name, time, label?, translationKey?, unlisted }` |
| Code lens | `packages/language/src/lsp/eligian-code-lens-provider.ts:22`, `:26`, `:59` | `PREVIEW_AT_COMMAND`; `EligianCodeLensProvider`; `lensesFor` (private) |
| Media URI rewrite | `packages/extension/src/extension/preview/MediaResolver.ts:34`, `:172`, `:223` | `MEDIA_PROPERTY_NAMES` (has `uri`); `isMediaProperty(propertyName)` (private) also accepts camelCase suffixes, so `timelineUri` is rewritten today; `resolveMediaPath` records missing files |
| Timeline view | `packages/extension/media/timeline-view.ts:68`, `:88`; `media/timeline-view-render.ts:60`; `src/extension/timeline-view/TimelineViewProvider.ts:150` | `target(event)` already returns the route; `routeHtml`; the `preview` message handler |
| Preview command | `packages/extension/src/extension/commands/preview.ts:53`; `preview/PreviewPanel.ts:309` | `eligian.previewAt(documentUri, timelineUri, seconds)`; `previewAt(timelineUri, seconds)`, which maps rewritten media URIs |
| Project tool | `packages/cli/src/mcp/tools/project.ts:151`, `:380` | `ProjectProgram` schema; `inspect(loaded, file, unreadable, detailed)` |
| Compile tool | `packages/cli/src/mcp/tools/compile.ts:125`, `:460` | `Explain` schema; `explainOf(compiled, view, selection?)` |
| Outline route nodes | `packages/language/src/lsp/eligian-document-symbol-provider.ts:139-147`; `packages/cli/src/mcp/tools/project.ts:299`, `:495` | `route(route, times)` (private): name `route "<name>"`, `detail` the position as text; `outlineNode` keeps it with its line. Unchanged |
| Config fragment | `packages/cli/src/mcp/config-fragment.ts:80`, `:113` | `configFragment(config)` (probes) has `routes`; `fragmentOf(config, selection, map?)` (the tool) has not |
| Preview script test | `packages/extension/media/__tests__/preview-messages.spec.ts:49` | runs `preview.ts` with a mocked `EngineFactory` |
| Origin rules | `packages/cli/src/mcp/origin-rules.ts:9` | `OriginRule { rule, docs }` |
| Engine | `node_modules/eligius/dist/engine-factory-53259a39.mjs:14109`, `:18111` | `navigate(name, { history? })`; the factory option `routeHistory` |

## New components

| Module | Package | File | Public API sketch |
| --- | --- | --- | --- |
| Operation-path locator | language | `packages/language/src/compiler/eligian-map.ts` | `locateOperationPath(map, { operationPath, operationSystemName?, operationIndex?, phase?, actionName?, skipRouteActions? }): LocatedEngineError \| undefined`, over all actions, narrowed as FR-013 says; `locateInitFailure` covers init actions only |
| Route-error locator | cli | `packages/cli/src/smoke/engine-error-format.ts` | `routeErrorLocation(map, { message, operationSystemName?, operationIndex?, operationPath? })` returning the location and alternatives, or `undefined` |
| Error text with causes | cli | `packages/cli/src/smoke/engine-error-format.ts`, and the same logic inside `DEV_CLIENT_SCRIPT` | `errorDetails(values: readonly unknown[], message: string): ErrorDetails` |
| Route path (Q3) | cli | `packages/cli/src/smoke/determinism.ts` | `PathKind` gains `'route'` |
| Project route entry | cli | `packages/cli/src/mcp/tools/project.ts` | `ProjectRoute { name, timeline, position: number \| null, line, label?, labelKey?, unlisted? }` |
| Explained route | cli | `packages/cli/src/mcp/tools/compile.ts`, `origin-rules.ts` | `ExplainedRoute { path, name, origin: 'route', location? }`; `ROUTE_RULE: OriginRule` |
| MCP entry exports | language | `packages/language/src/mcp.ts` | re-export `programRoutes`, `resolveRouteTime` |
| Bundle route spec | cli | `packages/cli/src/__tests__/bundler/bundle-routes.spec.ts` | tests only |
| Route error contract spec | cli | `packages/cli/src/__tests__/route-error-contract.spec.ts` | tests only (SC-005) |
| Routes fixture and CLI spec | cli | `packages/cli/src/__tests__/__fixtures__/routes/`, `packages/cli/src/__tests__/routes-cli.spec.ts` | tests only (SC-013) |

## Differences between the hand-off or roadmap and the code

- `runtime-bundler.ts` creates the factory at `:260` (hand-off: `:251`).
- Roadmap item 1 asks to check the collector: it already works (P-2). The missing part is `LabelController` (P-3), which neither document names.
- Roadmap §6 equates `--determinism` with the deep-link property; P-6 shows a program that passes the first and fails the second. Phase 4 reads that sentence, so FR-038 corrects it.
- The message of `route-home-not-at-start` (`packages/language/src/validators/route-validator.ts:333`) says that an empty hash opens the home route. When the page opens, that is true only for an unknown name (P-1). The warning itself is right; this phase corrects its text and its diagnostics page (FR-006).
- The scenario part of roadmap item 4 already works for `raf` and `scroll` timelines.

## Review notes

- Review round 1 (2026-12-22): every issue was applied; none was rejected and no threshold was relaxed. Issues about the same defect from different reviewers were resolved together.
- Two reviewers proposed different fixtures for the empty hash (home route at 0s, and not at 0s). SC-001 has both.
- Fourth determinism path: of the two proposed fixes (state the limit of a shared engine, or use a fresh engine per route), the second was taken, because probing showed that the leftover does hide P-6. Probing also showed that P-6 passes today only on a timeline that is not the first, so SC-008 fixes that.
- FR-020: instead of a new exported options builder, the check records the constructor arguments in the `EngineFactory` mock that `preview-messages.spec.ts` already has. The earlier remark that no spec builds that factory was wrong.
- FR-012 and FR-036 are limited to route errors; the general rewording of other errors with a cause is gone.
- Review round 2 (2026-12-22): every issue was applied; none was rejected and no threshold was relaxed. The two issues on the missing success criterion for FR-036 are both resolved by SC-015, and the scope issue by Q4.
- FR-036 no longer names `smoke-console-warn`. No route error can reach it, because Eligius warns only from the `RouteHistoryAdapter`, so the clause could not be tested.
- SC-005, contract test: the reviewer's stub position source is done by replacing `getDuration` of `RafPositionSource`, because probing showed that Eligius refuses a configuration whose route is past the configured `raf` duration.
- Plan amendment A-1 (C-1), 2026-12-22: FR-013 takes only event actions as candidates for Eligius' eventbus report and counts candidates with the same operation once; the contract test of SC-005 covers that wording.
- Plan amendment A-2 (C-2), 2026-12-22: FR-012 and SC-005 also leave out a cause text that a text already taken from the chain contains.
- Plan amendment A-3 (C-3), 2026-12-22: FR-039 and SC-017 also cover two curriculum pages and the determinism texts of the CLI's README; only the README feature list stays out of scope.
- Plan amendment A-4 (C-4), 2026-12-22: FR-040 and SC-011 leave out a route without a name or a time, as the outline does.
- Plan amendment A-5 (C-5), 2026-12-22: FR-043 allows the `tools/list` snapshot to change in the `outputSchema` of `eligian_project` and `eligian_compile` too.
- Plan amendment A-6 (C-11), 2026-12-22: SC-004 has a case for a gone timeline that was playing.

## Clarifications

### Session 2026-12-22

- Q1 (where `eligian dev` lands after a rebuild when the URL names a route): at the saved playhead (timeline, position, playing or paused), and the URL follows it. [FR-010, FR-011, SC-004]
- Q2 (how the author starts the preview at a route): a `▶ Preview from <t>s` lens above each route plus a double-click on the route marker in the timeline view, both through the existing `eligian.previewAt`; no new command. [FR-021, FR-022, SC-010]
- Q3 (how far `eligian smoke --determinism` goes for routes): a fourth path jumps to each route on a fresh engine, as a shared link does, and compares the DOM; the `--determinism` help text and the `eligian_smoke` description change with it. [FR-033, FR-034, FR-035, FR-038, FR-039, SC-008, SC-009, SC-014, SC-017]
- Q4 (whether `eligian smoke` locates route errors): yes, a failing `navigateToRoute` in a scenario gets its source position and route name, through the locator that `eligian dev` needs, called by `captureRuntime`. [FR-013, FR-036, SC-015]
- Q5 (which location when several operations fit): narrow by the action name in Eligius' message, leave out `__route__*` actions for an unknown name, report the first of the rest and list the others as `[or at …]`; a contract test covers the dependency on Eligius' wording. [FR-013, FR-014, FR-036, SC-005, SC-015]
- Q6 (the saved playhead cannot be restored): keep the place; a gone timeline leads to the route the URL named if it still exists, otherwise to the start; a failed engine start keeps the saved playhead and the hash. [FR-016, SC-004]
- Q7 (`route-home-not-at-start` or the bundle): the text changes and the bundle follows Eligius; only an unknown route name, or Back to an entry without a hash, opens the home route; tests and doc comments follow. [FR-006, SC-016]
