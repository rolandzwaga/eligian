# Tasks: routes and deep links, Phase 3: runtimes

**Input**: [spec.md](./spec.md) (clarified 2026-12-22, Q1-Q7), [plan.md](./plan.md) (modules 1-12, corrections C-1 to C-11, amendments A-1 to A-6), roadmap `specs/061-routes/roadmap.md` §3 (D1-D4), §4 phase 3, §5, §6.
**Branch**: `chore/eligius-4.5.0`. The workflow never commits.

## How to read and run these tasks

- Each task is self-contained: **Files**, **Test first** (write it, run it, see it fail for the right reason; "(reg.)" marks a case that passes before the change), **Implement**, **Verify** (the exact command). After the implementation `pnpm check` (Biome autofix) must leave 0 errors / 0 warnings. Where a task says "module N", plan.md "Module design" §N has the code to follow.
- Paths: Windows paths (`F:\projects\eligius\eligian\...`) for the file tools, `/f/projects/eligius/eligian/...` in Bash. Below, paths are repo-relative; `language/` means `packages/language/src/`, `cli/` means `packages/cli/src/`, `extension/` means `packages/extension/`, `curriculum/` means `packages/cli/src/mcp/knowledge/curriculum/`. "engine" is `node_modules/eligius/dist/engine-factory-53259a39.mjs` (eligius 4.5.0).
- Run every command from the repo root, in the foreground, with a timeout of 600000 ms, output to a log file, and read its tail. Read the exit code of the command itself, never after a pipe.
- **Builds.** CLI and extension tests resolve `@eligian/language` to `packages/language/dist`: after a change in `language/`, run `pnpm -C packages/language build` before a CLI or extension test. Specs that call `requireFreshBundle()` (`cli/__tests__/fresh-bundle.ts`: `smoke-determinism`, `mcp-smoke`, `routes-cli`) fail when any file of `cli/` or `language/` outside `__tests__` / `__fixtures__` is newer than `packages/cli/dist/cli.mjs`, curriculum pages included: run `pnpm -C packages/cli build` first.
- **Effect.** No task adds Effect code, but files that use Effect are edited, so `pnpm effect:check:language` / `pnpm effect:check:cli` must stay 0 errors / 0 warnings; each task names the one to run.
- Never import from `../eligius/src`; Eligius comes from `'eligius'`. Never edit generated files. Never re-record the entry goldens (`cli/__tests__/bundler/__fixtures__/entry-point/`): a golden diff is a defect (FR-002).
- Read `specs/TESTING_GUIDE.md` before the first test. Vitest commands run from the package directory (`pnpm -C packages/<pkg> exec vitest run …`).
- If a task cannot be done as written (a contradiction with the spec, a decision only the user can take), STOP with status `blocked` and the exact question.

**Order rationale.** The language package first (the CLI's locator needs `locateOperationPath`, the MCP tools need the two exports). Then the CLI's leaf modules, then `dev` and smoke, which both use the shared locator. The extension and the MCP tools are independent of those. The texts come after the behaviour they describe, and the `tools/list` snapshot last of all, because Group 6 changes two schemas and Group 7 one description. The end-to-end specs only add new files, so they are the one parallel group.

**Red until T026**: `cli/__tests__/mcp-server.spec.ts` "tools/list matches the Phase 3 snapshot" is red from T021 until T026 updates the snapshot. No earlier group lists that spec.

**Corrections to the plan, found while writing the tasks (checked 2026-12-22)**

- `language/__tests__/mcp-entry.spec.ts:22` "exports exactly the list" pins the exports of `@eligian/language/mcp`; the two re-exports of module 10 must be added there (T003). The plan does not name it.
- The event-action case needs the unknown name to come through the event: `broadcastEvent(["gone"], "dom-mutation")` with `on event "dom-mutation" action jump(name) [ navigateToRoute(name) ]` (the plan's `broadcastEvent([1], …)` passes the number 1 as the name). Probed on the built CLI: it compiles, and the message names the route `gone`.
- `eligian dev` prints a line once per merge key (`dev-server.ts:210-215`), so the end-to-end cases (T014) need a server of their own: on the server of T012 the same line would already be printed.
- `IEngineConfiguration['routes'][number].position` is optional in the type (an action route has none, `configuration-api.d.mts:6153-6174`); `timelineUri` is on every route. Skip a route without a `position`; do not cast.

The fixture programs given in full below were compiled with the built CLI while writing this file: 0 errors each.

---

## Group 1 — Spec amendments and the language package

Sequential: every task edits an existing shared file.

### T001 Apply plan amendments A-1 to A-6 to spec.md

**Files**: `specs/061-routes/phase-3-runtimes/spec.md` (only).

The plan's gate ("Spec amendments required before tasks.md (gate)") is still open: the texts are not in the spec, and the compliance stage reads the FR / SC rows verbatim. Apply:

1. **A-1** (FR-013, SC-005; C-1). FR-013, a new bullet in the list of narrowings, after the one on the action name: "when the message is Eligius' eventbus report (`Error in eventbus listener for "…"`, engine `:12784`), only event actions are candidates;", and at the end of the list: "candidates that lead to the same operation count once." SC-005, the `route-error-contract.spec.ts` bullet: it also takes the eventbus wording from the installed `eligius`.
2. **A-2** (FR-012, SC-005; C-2). In FR-012, "each text once and only when `message` does not contain it" becomes "each text once and only when neither `message` nor a text already taken from the chain contains it". SC-005's `dev-client.spec.ts` bullet: "A cause text that the message, or a text already taken from the chain, contains is not repeated."
3. **A-3** (FR-039, SC-017, "Out of scope"; C-3). FR-039 gains: "The curriculum pages `diagnostics/position-nondeterministic.md` (body at most 120 words) and `verification-ladder.md` §5 (page at most 1,500 words) and the determinism texts of `packages/cli/README.md` (the section "Determinism" and the `eligian_smoke` row of the tool table) MUST also describe the `route` path." SC-017 gains: "`mcp-knowledge.spec.ts`: both pages and the README's "Determinism" section match `/route/i`, and that section contains neither `Three fresh engines` nor `three more times`." In "Out of scope", the item `README` becomes `README feature list`.
4. **A-4** (FR-040, SC-011; C-4). FR-040: "A route without a name or a time (a syntax error) is left out, as in the outline." SC-011: "A program with one valid route and one incomplete `route` line returns only the valid one, as `outline` does, and the call does not fail."
5. **A-5** (FR-043; C-5). The last sentence becomes: "The `tools/list` snapshot (`mcp-server.spec.ts:138`) changes in the three descriptions (FR-039, this FR) and in the `outputSchema` of `eligian_project` and `eligian_compile` (the new `routes`), and nowhere else."
6. **A-6** (SC-004; C-11). New bullet: "`dev-client.spec.ts`: a saved playhead with `playing: true` whose timeline is gone, and a hash that names a known route: the client navigates to the route with `history: 'replace'` and does not pause."
7. "New components" table: the row "Error text with causes" becomes `errorDetails(values: readonly unknown[], message: string): ErrorDetails` (C-6).
8. Under "## Review notes", one bullet per amendment: "Plan amendment A-<n> (C-<n>), 2026-12-22: <one line of what changed>".

Change no other FR / SC, and no threshold.

**Verify**: `grep -c "Plan amendment A-[1-6]" specs/061-routes/phase-3-runtimes/spec.md` prints 6; `grep -nE "eventbus report|already taken from the chain|README feature list|incomplete .route. line|outputSchema|does not pause|errorDetails" specs/061-routes/phase-3-runtimes/spec.md` shows each of the seven changes.

### T002 `locateOperationPath` in the Eligian map (FR-013; SC-005 map half)

**Files**: `language/compiler/constants.ts`; `language/compiler/eligian-map.ts`; `language/compiler/index.ts`; `language/compiler/transformers/navigate-operations.ts`; `language/compiler/__tests__/eligian-map.spec.ts`.

**Test first**: in `eligian-map.spec.ts`, after `describe('locateInitFailure')` (`:370`), `describe('locateOperationPath (spec 061 phase 3)')`, using the file's `compiled(source)` (`:53`) and `columnOf` (`:334`). The source has, each on its own line: `action go(name) [ navigateToRoute(name) ]`, `action other(name) [ navigateToRoute(name) ]`, `endable action both(name) [ navigateToRoute(name) ] [ navigateToRoute(name) ]`, `action direct() [ navigateToRoute("b") ]`, `action viaA() [ go("x") ]`, `action viaB() [ go("x") ]`, `on event "dom-mutation" action jump(name) [ navigateToRoute(name) ]`, and a timeline with `route "b" at 0s` whose `on enter` has `on click "#to-b" navigate to route "b"`. A call that reads a parameter compiles to `setOperationData` (0) + `navigateToRoute` (1); one with a literal is operation 0, as in the generated `__route__b`. Cases:
- `'by action name'`: path `[{ systemName: 'navigateToRoute', index: 1 }]`, `actionName: 'other'`, `actionKind: 'action'`, `phase: 'start'` → the location of `other`'s call, `exact: true`, `alternatives: []`; `actionName: 'nope'` → `undefined`.
- `'by phase'`: `actionName: 'both'` with `phase: 'end'` → the call in the end block, exact; without `phase` → the start call, `exact: false`, one alternative (the end call).
- `'by kind'`: the same path with `actionKind: 'event'` → `jump`'s call, `exact: true`.
- `'without __route__ actions'`: path `[{ navigateToRoute, 0 }]`: with `skipRouteActions: true` → `direct`'s call, exact; without it → an alternative at the line of the `navigate to route` statement.
- `'the same operation counts once'`: path `[{ startAction, 1 }, { navigateToRoute, 1 }]`, which fits `viaA` and `viaB` → `go`'s call, `exact: true`, `alternatives: []`.
- `'the name and index as a one-entry path'`: `operationSystemName` + `operationIndex` without `operationPath` gives the same result as the one-entry path; a query with neither → `undefined`.
The `locateInitFailure` tests stay unchanged (reg.).

**Implement** (module 5):
- `constants.ts`: `export const ROUTE_ACTION_PREFIX = '__route__';` with a one-line comment. `routeActionName` (`navigate-operations.ts:194`) returns `` `${ROUTE_ACTION_PREFIX}${routeName}` ``.
- `eligian-map.ts`: `export interface OperationPathQuery { operationPath?, operationSystemName?, operationIndex?, phase?: 'start' | 'end', actionName?: string, actionKind?: EligianMapActionKind, skipRouteActions?: boolean }` (all readonly) and `export function locateOperationPath(map: EligianMap, query: OperationPathQuery): LocatedEngineError | undefined`.
- Move the loop of `locateInitFailure` (`:261-297`) into a private `fittingOperations(map, query)` (one-entry path, `callableActions`, `followOperationPath` per action; without `phase` the start and then the end operations of each action), and the building of the result into a second private function. `locateInitFailure` calls both with `actionKind: 'init'` and `phase: failure.phase === 'end' ? 'end' : 'start'`, without deduplication; its behaviour does not change.
- `locateOperationPath` drops later fits whose `candidate.operation` is the same object; `exact` is "one left".
- `eligian-map.ts` may import `ROUTE_ACTION_PREFIX` from `./constants.js` only. It must not import `navigate-operations.ts`: the module is also in the separate `@eligian/language/eligius-lint` bundle.
- Export `locateOperationPath` and `type OperationPathQuery` from the `./eligian-map.js` block of `compiler/index.ts:28-42`.

**Verify**: `pnpm -C packages/language exec vitest run src/compiler/__tests__/eligian-map.spec.ts src/compiler/__tests__/route-navigation.spec.ts src/compiler/__tests__/eligius-lint.spec.ts`; `pnpm effect:check:language` 0 / 0.

### T003 `programRoutes` and `resolveRouteTime` in `@eligian/language/mcp` (FR-040 prerequisite)

**Files**: `language/mcp.ts`; `language/__tests__/mcp-entry.spec.ts`.

**Test first**: in `mcp-entry.spec.ts` "exports exactly the list" (`:22`) add `'programRoutes'` and `'resolveRouteTime'` at their sorted places (after `'parameterRoles'`; after `'resolveOperationData'`).

**Implement**: `export { programRoutes, resolveRouteTime } from './compiler/transformers/route-times.js';` in `mcp.ts`, in the file's path order.

**Verify**: `pnpm -C packages/language exec vitest run src/__tests__/mcp-entry.spec.ts`.

### T004 The `route-home-not-at-start` text (FR-006; SC-016)

**Files**: `language/validators/route-validator.ts`; `language/__tests__/route-validation.spec.ts`; `curriculum/diagnostics/route-home-not-at-start.md`; `cli/__tests__/mcp-knowledge.spec.ts`.

**Test first**:
- `route-validation.spec.ts`, `describe('home route')` (`:350`): `it('the message names an unknown route and Back, not an empty hash (spec 061 phase 3)')`: the program of the "first route at 5s" case; the message contains `unknown` and `Back`, and does not contain `empty or unknown`. The existing cases keep their counts and severities (reg.).
- `mcp-knowledge.spec.ts`: `describe('route pages (spec 061 phase 3)')`, `it('route-home-not-at-start names an unknown route and Back')`: `readText(path.join(OVERLAYS_DIR, 'route-home-not-at-start.md'))` contains `unknown` and `Back`, does not contain `an empty hash and an unknown`; the body has at most 120 words (`wordCount(chunkOf(text).body)`).

**Implement** (module 2), text only; the code, severity and condition of `checkHomeRoute` (`route-validator.ts:321-337`) stay:
- message: ``Route '${home.name}' is the home route (the first route of the program): with routeHistory, an unknown #/ name in the URL, and Back to an entry without a hash, open it. Declare a route at 0s on the first timeline ("${firstTimeline.name}") first, so the home route is where the presentation starts``.
- the page: the cause says the same, and that opening the page without a hash starts at `0s` of the first timeline; the fix stays.

**Verify**: `pnpm -C packages/language exec vitest run src/__tests__/route-validation.spec.ts`; `pnpm -C packages/language build`; `pnpm -C packages/cli exec vitest run src/__tests__/check-routes.spec.ts`; `pnpm -C packages/cli exec vitest run src/__tests__/mcp-knowledge.spec.ts -t "route pages"`.

### T005 A preview lens above each route (FR-021; SC-010 lens half)

**Files**: `language/lsp/eligian-code-lens-provider.ts`; `language/lsp/__tests__/code-lens.spec.ts`; `extension/package.json`.

**Test first**: in `code-lens.spec.ts`, with the file's `lenses(code)` helper (`:23`):
- `test('a lens per route at its resolved time (spec 061 phase 3)')`: a `raf` timeline with a route at `0s`, an event `at 0s..5s as intro […]`, a route at `intro.end`, and a `video` timeline `from "./clip.mp4"` with a route at `2s`. Each route gives one line `<line>: ▶ Preview from <t>s -> <uri> <t>`, with uri `./clip.mp4` for the media timeline. Assert the whole array with `toEqual`; the lenses of a timeline are its header, its events, then its routes.
- `test('no lens for a route whose time does not resolve')`: `route "x" at 1s / 0` → only the other lenses.
- extend `'the eligian.codeLens.preview setting turns the lenses off'` (`:70`) with a program that has a route → `[]`.
- `test('the setting names routes')`: the description of `eligian.codeLens.preview` in `packages/extension/package.json` (read through `fileURLToPath(new URL(…, import.meta.url))`; walk `contributes.configuration`, an object or an array) matches `/route/`.

**Implement** (module 9): in `lensesFor` (`:59`), after the loop over the events:
```ts
for (const route of timeline.routes) {
  const position = resolveRouteTime(route, times);
  if (position !== undefined) lens(route, position, `▶ Preview from ${seconds(position)}`);
}
```
with `resolveRouteTime` from `../compiler/transformers/route-times.js`. The header comment and the setting's description (`extension/package.json:102-106`: "… timed events, sequence items, stagger blocks and routes: …") name routes. No new command.

**Verify**: `pnpm -C packages/language exec vitest run src/lsp/__tests__/code-lens.spec.ts`; then `pnpm -C packages/language build`.

---

## Group 2 — Bundler and the shared error module

Sequential. Needs `pnpm -C packages/language build` after Group 1.

### T006 `routeHistory` and `LabelController` in the bundle entry (FR-001 to FR-004; SC-003 unit half)

**Files**: `cli/bundler/runtime-bundler.ts`; `cli/__tests__/bundler/runtime-bundler.spec.ts`.

**Test first**: `describe('routes (spec 061 phase 3)')` next to `describe('templates (spec 060 phase 4)')` (`:514`). `buildConfig` has no `routes`, so spread them over the built config: `{ ...config, routes: [{ name: 'a', timelineUri: 'main', position: 0 }] }`.
- `it('turns the URL sync on for a program with routes')`: the entry contains `new EngineFactory(createBundleImporter(), window, { routeHistory: true });` and `{ routeHistory: true }` exactly once.
- `it('leaves the entry alone for an empty routes array')`: for `routes: []` the entry does not contain `routeHistory`, and its factory line, trimmed, is `const factory = new EngineFactory(createBundleImporter(), window);`.
- `it('keeps navigateToRoute of a __route__ action')` (reg.): `extractUsedOperations` of a config with an action `__route__a` running `navigateToRoute` contains `navigateToRoute`.
- `it('imports LabelController for a translated route menu')`: a config with a `getControllerInstance` of `NavigationController` and a route with `translationKey: 'menu.a'` → `extractUsedSystemEntries(…).controllers` contains `LabelController`, and the entry's controllers import names it.
- `it('no LabelController without NavigationController')`, `it('no LabelController without a translationKey')`.
The entry goldens and `'canvas controllers from eligius/runtime, no LabelController'` (`:440`) pass unchanged.

**Implement** (module 1):
- in `generateEntryPoint`, replace the factory line (`:260`) with
```ts
const routeOptions = (config.routes?.length ?? 0) > 0 ? ', { routeHistory: true }' : '';
lines.push(`    const factory = new EngineFactory(createBundleImporter(), window${routeOptions});`);
```
  and a comment naming spec 061 (the URL hash is the presentation's address; no key without routes, so every other entry is byte-identical).
- in `extractUsedSystemEntries` (`:85`), after the walks and before the return: when `controllers.has('NavigationController')` and `config.routes?.some(route => route.translationKey !== undefined)`, `controllers.add('LabelController')`, with the comment "NavigationController creates a LabelController by name for a translated route (engine :11374)".

**Verify**: `pnpm -C packages/cli exec vitest run src/__tests__/bundler/runtime-bundler.spec.ts src/__tests__/bundler/bundle-runs.spec.ts`; `pnpm effect:check:cli` 0 / 0.

### T007 `errorDetails` and its case table (FR-012 server half, A-2; SC-005)

**Files**: `cli/smoke/engine-error-format.ts`; NEW `cli/__tests__/error-details-cases.ts`; `cli/__tests__/engine-error-format.spec.ts`.

**Test first**:
- `error-details-cases.ts` (not a spec; like `hook-cases.ts`) exports `ERROR_DETAILS_CASES: readonly { readonly name: string; readonly values: () => readonly unknown[]; readonly message: string; readonly expected: ErrorDetails }[]`. `message` is what both callers build: each value described (an Error by its message), joined with a space. Header comment: one table for the two implementations, `errorDetails` here and `details` inside `DEV_CLIENT_SCRIPT` (plan C-7). Cases:
  1. an `Error` with no cause and no operation fields → `{}`;
  2. a string only → `{}`;
  3. `outer` with a cause that has a text and the three operation fields → `cause` = the text, and the three fields;
  4. the cause text is already in the message → no `cause`;
  5. outer → middle → inner, middle and inner with the same text, only inner with the operation fields → the text once, inner's fields;
  6. outer → operation error (`navigateToRoute: … X`, with the fields) → `X`: the first text only (A-2);
  7. `['Error in eventbus listener for "x":', err]` where `err` itself has the three fields and no cause → the fields, no `cause` key;
  8. two distinct cause texts → joined with `': '`, outer first;
  9. a cause that is a string → that string;
  10. a cause chain with a cycle → terminates, each text once.
- `engine-error-format.spec.ts`: `describe('errorDetails (spec 061 phase 3)')`, `it.each(ERROR_DETAILS_CASES)` → `expect(errorDetails(values(), message)).toEqual(expected)`, plus `not.toHaveProperty('cause')` for cases 1, 2, 4 and 7.

**Implement** (module 4): export `ErrorDetails` (`cause?`, `operationSystemName?`, `operationIndex?`, `operationPath?`, all readonly) and `errorDetails(values: readonly unknown[], message: string): ErrorDetails`. It walks the `cause` chain of each `Error` among `values` with one `Set` as cycle guard. A cause's text (an `Error`'s message, or a string cause, which ends the chain) is taken when it is not empty and neither `message` nor a text already taken contains it. The operation fields come from the first error of the walk, the value itself included, whose `operationSystemName` is a string. Only defined keys are set.

**Verify**: `pnpm -C packages/cli exec vitest run src/__tests__/engine-error-format.spec.ts`.

### T008 `routeErrorLocation` and `describeRouteError` (FR-013, A-1; SC-005)

**Files**: `cli/smoke/engine-error-format.ts`; `cli/__tests__/engine-error-format.spec.ts`.

**Test first**: in the spec's `beforeAll`, also write `routes.eligian` (its `layout.html` / `styles.css` need the ids it uses; extend `LAYOUT` / `STYLES`):
```eligian
action go(name) [ navigateToRoute(name) ]
action other(name) [ navigateToRoute(name) ]
action emit() [ broadcastEvent(["gone"], "dom-mutation") ]
on event "dom-mutation" action jump(name) [ navigateToRoute(name) ]

timeline "Main" in "#stage" using raf {
  route "a" at 0s
  route "b" at 3s
  on enter [ on click "#a" navigate to route "b" ]
  on leave [ with "#a" { removeControllerFromElement("DOMEventListenerController") } ]
  at 0s..5s [ selectElement("#b") ] []
}
```
`describe('routeErrorLocation (spec 061 phase 3)')`; positions computed from the source text, never hard-coded. `UNKNOWN` = `navigateToRoute: cannot navigate to route 'gone'. EngineServices.navigateToRoute('gone'): unknown route. Known routes: 'a', 'b'`; `OP` = `{ operationSystemName: 'navigateToRoute', operationIndex: 1, operationPath: [{ systemName: 'navigateToRoute', index: 1 }] }`.
- the message `Error reported by DOMEventListenerController: DOMEventListenerController: action 'other' (start) failed for DOM event 'click'` + cause `UNKNOWN` + `OP` → `other`'s call, `exact: true`, `alternatives: []`;
- the same with `action 'nope'` → `undefined`;
- `message: UNKNOWN` + `OP`, no action name → `go`'s call, `exact: false`; among the alternatives `other`'s call and no operation at the line of the `navigate to route` statement;
- a literal-call path (`index: 0`) with an unknown route → never the `__route__b` action;
- `Error in eventbus listener for "dom-mutation": ` + `UNKNOWN` + `OP` → `jump`'s call, `exact: true`, `alternatives: []`;
- `[EngineServices] navigateToRoute('b'): engine.navigate() failed …` and `[RouteHistoryAdapter] Navigating to route 'b' from the URL failed; …`, both without operation fields → the declaration `route "b"`, `exact: true`; a route name the map does not have → `undefined`;
- `[RouteHistoryAdapter] The URL names an unknown route 'zz'; …` → `undefined`; `some error` with another operation's fields → `undefined`.

SC-005 asks for "the other as the only alternative" in the unknown-name case: assert it with `jump` left out, on a second small program that has only `go`, `other` and the button.

`describe('describeRouteError')`: message + `: ` + cause; without a cause the message only; alternatives appended as `alsoAt` prints them (` [or at routes.eligian:<l>:<c>]`); case `'nope'` → the text and no `located`; not a route error → `undefined`.

**Implement** (module 4): the interfaces `RouteErrorInfo` and `RouteErrorLocation` and the two functions with the plan's signatures; the four regular expressions `ACTION_FAILED`, `EVENT_FAILED`, `UNKNOWN_ROUTE`, `UNREACHABLE_ROUTE` together at the top, each with its engine line. Order in `routeErrorLocation`:
1. `operationSystemName === 'navigateToRoute'` → `locateOperationPath` with: `ACTION_FAILED` → `actionName`, `phase`, `actionKind: 'action'`; else `EVENT_FAILED` → `actionKind: 'event'`; `UNKNOWN_ROUTE` in the message or the cause → `skipRouteActions: true`.
2. else `UNREACHABLE_ROUTE` → the entry of `map.routes` with that name.
3. else `undefined`.

Every location goes through `inFile` (`:58`); one without a file gives `undefined`. `locateOperationPath` is the file's first value import from `@eligian/language`; the header comment becomes "Import constraint: `node:path`, `@eligian/language` and type-only imports; no jsdom, no eligius and no dom-environment.ts, no module side effects."

**Verify**: `pnpm -C packages/cli exec vitest run src/__tests__/engine-error-format.spec.ts`; `pnpm effect:check:cli` 0 / 0.

### T009 Page reports carry the cause and the operation (FR-012 parser half; SC-005)

**Files**: `cli/dev/runtime-reports.ts`; `cli/__tests__/runtime-reports.spec.ts`.

**Test first**, in `describe('parseRuntimeReport')` (`:29`): `it.each` over `console-error`, `console-warn`, `unhandled-rejection`: `'keeps the cause and the operation of a page error: %s'` (a body with `cause`, `operationSystemName`, `operationIndex`, `operationPath` comes back `toEqual`); `it('refuses a malformed operationPath on a page kind')`: `[{ systemName: 'x' }]` and `'x'` → `undefined`, and a `cause` that is a number → `undefined`; a cause over 4,000 chars is cut to 4,000. The existing cases pass unchanged.

**Implement**: `PageErrorReport` (`:35`) gains the four optional readonly fields; the page branch of `parseRuntimeReport` reads them with `optStr`, `optNum` and `optPath`.

**Verify**: `pnpm -C packages/cli exec vitest run src/__tests__/runtime-reports.spec.ts`.

---

## Group 3 — `eligian dev`: the client, the located reports, the real bundle

Sequential: T010 and T011 share `client-runtime.ts`; T012 to T014 share `dev-server.spec.ts`.

### T010 The client posts what an error carries (FR-012 client half; SC-005)

**Files**: `cli/dev/client-runtime.ts`; `cli/__tests__/dev-client.spec.ts`.

**Test first**, in `describe('runtime reports')` (`:128`), with its `run()`, `posts()` and stubs:
- `describe('posts what an error carries (spec 061 phase 3)')` over `ERROR_DETAILS_CASES` (T007): through `console.error(...values())` → `posts()` `toEqual` `[{ kind: 'console-error', message, ...expected, buildId: 'b1' }]`; through `console.warn` with `kind: 'console-warn'`; and, for the cases with a single value, through an `unhandledrejection` event (built as in `'window errors and unhandled rejections post once each'`) with `kind: 'unhandled-rejection'`.
- `it("a selector miss with an error carrying a cause posts exactly today's object")`: `console.warn(Object.assign(new Error("selector '#x' wasn't found!", { cause: new Error('c') }), { operationSystemName: 'selectElement', operationIndex: 0 }))` → `toEqual` `[{ kind: 'selector-miss', message: "selector '#x' wasn't found!", selector: '#x', buildId: 'b1' }]`.
- each posted object of the table is accepted by `parseRuntimeReport`.

**Implement** (module 3, "Error details"): a plain JavaScript function `details(values, message)` inside `DEV_CLIENT_SCRIPT` with the contract of `errorDetails` (T007), spread into the report in three places: `console.error`, `console.warn` when it is not a selector miss, and `unhandledrejection` (`details([event.reason], message)`). `window-error` and the `engine-error` hook do not change. Do not inject `errorDetails.toString()`: the CLI build's `keepNames` / minify adds helper calls the page does not have. The header comment names the shared case table. The script is a template literal: escape backslashes, backticks and `${`.

**Verify**: `pnpm -C packages/cli exec vitest run src/__tests__/dev-client.spec.ts`.

### T011 Resume with a route hash (FR-010, FR-011, FR-016; SC-004 client half, A-6)

**Files**: `cli/dev/client-runtime.ts`; `cli/__tests__/dev-client.spec.ts`.

**Test first**: `describe('resume with a route hash (spec 061 phase 3)')` with the setup of `describe('eligian dev client')` (`:46-54`). Extend `fakeEngine` (`:15`) with `routes: []`, `currentRoute: undefined` and `navigate: vi.fn().mockResolvedValue(undefined)`. Set the URL with `history.replaceState(state, '', '/?x=1#/b')` and reset it to `/` in `afterEach`.
- `it('takes the hash away before the engine starts')`: with a saved playhead, right after `run()` (synchronously) `location.hash` is `''`, `location.search` is `?x=1`, `history.length` and a `history.state` of `{ k: 1 }` are unchanged.
- `it('keeps another hash')`: `#section` stays, through the whole resume.
- `it('leaves the URL alone without a playhead')`: `location.href` is unchanged after `run()` and `flush()`.
- `it('takes the hash away again when no route is current')`: the fake engine's `seek` sets `location` to `#/start` with `replaceState`, `currentRoute` stays `undefined` → `''` at the end; with `currentRoute: { name: 'start' }` the hash stays `#/start`.
- `it('keeps the playhead and the hash when the engine fails to start')`: `ready: Promise.reject(new Error('x'))` → after `flush()` `sessionStorage` holds the saved string unchanged, `location.hash` is `#/b`, `history.length` unchanged; then `await listeners.reload({ data: '{}' })` (stub `console.error` as `'keeps the playhead before reloading'` does) leaves the saved value. With no hash before, there is none after.
- `it('a gone timeline goes to the route the hash named and stays paused')`: `switchTimeline` rejects, `routes: [{ name: 'b' }]`, `playing: false` → `navigate` called once with `('b', { history: 'replace' })`, `pause` called once, a `console.warn` starting `[eligian dev] could not resume`.
- `it('a gone timeline keeps playing when it was playing')` (A-6): the same with `playing: true` → `navigate` called, `pause` not called.
- `it('a gone timeline and a gone route: stays at the start')`: `routes: []` → `navigate` not called; `pause` called when it was paused.

**Implement**: the resume code of plan module 3 (`isRouteHash`, `setHash`, `removed`, the failed-start branch, the `catch` that navigates with `{ history: 'replace' }`, the last `setHash('')` when `current.currentRoute === undefined && isRouteHash()`), replacing `:155-177`; the scheduling and the `reload` listener (`:180-190`) stay. The hash is removed synchronously, before the deferred bundle module runs. The header comment says who wins (the playhead over the hash) and what happens when it cannot be restored.

**Verify**: `pnpm -C packages/cli exec vitest run src/__tests__/dev-client.spec.ts`.

### T012 The server locates route errors (FR-014, FR-015; SC-005 server half)

**Files**: `cli/dev/dev-server.ts`; `cli/__tests__/dev-server.spec.ts`; NEW `cli/__tests__/__fixtures__/dev-routes/errors/{main.eligian,layout.html,styles.css}`.

**Fixture** `errors/main.eligian` (compiles with one warning, `route-navigation-reruns`); `layout.html`: `<div id="stage"><button id="other"></button><button id="ev"></button><button id="to-b"></button><div id="box"></div></div>`; `styles.css` with a rule per id and `.on`:
```eligian
// dev-routes/errors (spec 061 phase 3, SC-005): unknown route names that reach navigateToRoute
// through a parameter, behind a click, in an event action and in a timeline event
layout "./layout.html"
styles "./styles.css"

action go(name) [ navigateToRoute(name) ]
action other(name) [ navigateToRoute(name) ]
action emit() [ broadcastEvent(["gone"], "dom-mutation") ]
on event "dom-mutation" action jump(name) [ navigateToRoute(name) ]

timeline "Main" in "#stage" using raf {
  route "a" at 0s
  route "b" at 3s
  on enter [
    on click "#other" run other("gone")
    on click "#ev" run emit()
    on click "#to-b" navigate to route "b"
  ]
  on leave [
    with "#other" { removeControllerFromElement("DOMEventListenerController") }
    with "#ev" { removeControllerFromElement("DOMEventListenerController") }
    with "#to-b" { removeControllerFromElement("DOMEventListenerController") }
  ]
  at 0s..1s [ go("gone") ] []
  at 1s..5s [ selectElement("#box") addClass("on") ] [ selectElement("#box") removeClass("on") ]
}
```

**Test first**: `describe('eligian dev route errors (spec 061 phase 3)')` in `dev-server.spec.ts`, on `devProject('…', <the fixture's files>)` (`:228`). Messages as in T008 (`UNKNOWN`, `OP`); positions computed from the fixture text. After each post `await project.server.idle()`, then read the entry with `file()`.
- `'a failing navigateToRoute behind a click'`: `console-error`, message `… action 'other' (start) failed for DOM event 'click'`, `cause: UNKNOWN`, `OP` → the line is exactly `` `console error: ${message}: ${UNKNOWN} at main.eligian:<l>:<c>` `` with `other`'s call; the entry has the absolute `file`, `line`, `column`, `exact: true`, no `alternatives`, and `kind: 'console-error'`.
- `'the same in an event action'`: message `Error in eventbus listener for "dom-mutation": ${UNKNOWN}` + `OP`, no cause → `jump`'s call.
- `'several calls fit'`: `unhandled-rejection`, `message: UNKNOWN` + `OP` → the line contains ` [or at main.eligian:`, ends with the position of `go`'s call, and the entry has `exact: false` and `alternatives`.
- `'an unreachable route'`: `[EngineServices] navigateToRoute('b'): engine.navigate() failed EligiusEngine.navigate('b'): route 'b' at 3s is beyond the timeline duration of 2s of timeline 'Main'` → the declaration `route "b"`.
- `'an unknown name in the URL has no location'`: `console-warn`, `[RouteHistoryAdapter] The URL names an unknown route 'zz'; going to the home route 'a' instead. Known routes: 'a', 'b'` → exactly `console warning: ${message}`; the entry has no `file`.
- `'an engine-error stays located'` (FR-015, reg.): `engine-error` with the id of the timeline action of `at 0s..1s` (`servedActions()`), `phase: 'start'`, `operationPath: [{ systemName: 'startAction', index: 1 }, { systemName: 'navigateToRoute', index: 1 }]` → the line starts with `runtime error: ` and contains `main.eligian:<l>:<c>` of `go`'s call; the entry has the same position and `exact: true`.
- `'a cause that is not a route error'`: `console-error`, message `x`, `cause: 'y'`, `operationSystemName: 'addClass'`, `operationIndex: 1` → exactly `console error: x`; the entry has no location and message `x`.
`'page kinds print their prefix and are stored without a location'` (`:872`) passes unchanged.

**Implement** (module 6): the last branch of `describeReport` (`:452-531`) first calls `describeRouteError(build.map, report)` and, when it answers, returns the line and entry of module 6; otherwise what it returns today. Extract the `flatMap` of the engine branch into `alternativesOf(candidates, map)`, which returns `undefined` for an empty list, and use it in both branches. The function's comment names the route errors.

**Verify**: `pnpm -C packages/cli exec vitest run src/__tests__/dev-server.spec.ts -t "route errors|page kinds|runtime reports"`; `pnpm effect:check:cli` 0 / 0.

### T013 Resume on the real bundle (FR-010, FR-016; SC-004 server half)

**Files**: `cli/__tests__/dev-server.spec.ts`; NEW `cli/__tests__/__fixtures__/dev-routes/resume/{main.eligian,layout.html,styles.css}`. A red here is a defect in `cli/dev/client-runtime.ts` (T011): fix it there.

**Fixture** `resume/main.eligian` (compiles clean); `layout.html`: `<div id="stage"><button id="to-b"></button><div id="box"></div></div>`; `styles.css` with a rule per id and `.on`:
```eligian
// dev-routes/resume (spec 061 phase 3, SC-004): routes on two timelines, B has a place before its route
layout "./layout.html"
styles "./styles.css"

timeline "A" in "#stage" using raf {
  route "start" at 0s
  route "middle" at 3s
  on enter [ on click "#to-b" navigate to route "b" ]
  on leave [ with "#to-b" { removeControllerFromElement("DOMEventListenerController") } ]
  at 0s..6s [ selectElement("#box") addClass("on") ] [ selectElement("#box") removeClass("on") ]
}

timeline "B" in "#stage" using raf {
  route "b" at 2s
  at 0s..5s [ selectElement("#box") addClass("on") ] [ selectElement("#box") removeClass("on") ]
}
```

**Tests**: `describe('eligian dev resumes on a real bundle with routes (spec 061 phase 3)')`, one server for all cases. A helper `resumeAt(hash, saved)` follows `'end to end: the real engine, hook and client report boom located'` (`:1069`): a JSDOM of the served page with `runScripts: 'outside-only'`, `pretendToBeVisual: true`, `url: server.url + hash`; wait until `document.readyState !== 'loading'`; `stubMissingBrowserApis`; a fake `EventSource`; a `sendBeacon` that collects the bodies; `sessionStorage.setItem('eligian-dev-playhead', JSON.stringify(saved))`; read `history.length`; then, without an `await` in between, eval the client, eval the bundle, dispatch `DOMContentLoaded`. It awaits `EligiusBundled.ready`, polls with `vi.waitFor` (interval 50 ms) for the expected timeline and position, then waits 300 ms (Eligius coalesces URL writes for 250 ms) and reads everything in one tick. `finally`: destroy the engine, `dom.window.close()`.
- saved `{ uri: 'A', position: 3.2, playing: false }`, once with `#/gone` and once with `#/b`: timeline `A`, position within 0.1 of 3.2, `playState` not `playing`, 0 posted bodies, `location.hash` `#/middle`, `history.length` unchanged.
- saved `{ uri: 'B', position: 1, playing: false }`: `B` at 1s, `location.hash` `''`.
- saved `{ uri: 'Removed', position: 4, playing: false }` with `#/b`: `B` within 0.1 of 2s, hash `#/b`; with `#/gone`: `A` at 0s, hash `#/start`. Both: `playState` not `playing`, `history.length` unchanged.

**Verify**: `pnpm -C packages/cli exec vitest run src/__tests__/dev-server.spec.ts -t "resumes on a real bundle"`.

### T014 End to end: a real click and a real event action are located (FR-012 to FR-014; SC-005)

**Files**: `cli/__tests__/dev-server.spec.ts`. A red is a defect in the file of T008, T010 or T012: fix it there.

**Tests**: `describe('eligian dev route errors, end to end (spec 061 phase 3)')`, on a **server of its own** over the `dev-routes/errors` fixture (a line is printed once per merge key, so T012's server would stay silent). Page, client and bundle as in `:1069`, with a `sendBeacon` that posts to the server. After `ready`, seek to 1s and wait until `#box` has the class `on`, so `on enter` has attached the listeners.
- `it('locates a click')`: dispatch a real `click` on `#other`; `vi.waitFor` a line that starts with `console error: `, contains `'gone'`, and ends with ` at main.eligian:<line>:<column>` of `other`'s call.
- `it('locates an event action')`: a `click` on `#ev`; a line that ends with the position of `jump`'s call.
The `runtime error: ` line of the event at 0s is expected; filter by prefix.

**Verify**: `pnpm -C packages/cli exec vitest run src/__tests__/dev-server.spec.ts src/__tests__/dev-client.spec.ts`; `pnpm effect:check:cli` 0 / 0.

---

## Group 4 — `eligian smoke`: media clock, `--timeline`, route errors, the `route` path

Sequential: T016 to T018 share `smoke-runner.ts`. The new fixtures are used by several tasks.

### T015 The media clock reaches a route past the last event (FR-031, FR-032 media half; SC-007)

**Files**: `cli/smoke/media-clock.ts`; `cli/__tests__/smoke-media.spec.ts`; NEW `cli/__tests__/__fixtures__/mcp/smoke-routes/{main,scroll,video,video-past-end}.eligian`, `layout.html`, `styles.css`.

**Fixtures** in `smoke-routes/`. `layout.html`: `<div id="stage"><button id="to-other"></button><button id="jump"></button><div id="scroller"><div id="box"></div></div></div>`; `styles.css`: a rule per id, `.on`, and `#scroller { overflow-y: auto; }`. `main.eligian`:
```eligian
layout "./layout.html"
styles "./styles.css"

action jump() [ navigateToRoute("target") ]

timeline "Main" in "#stage" using raf {
  route "intro" at 0s
  on enter [
    on click "#to-other" navigate to route "target"
    on click "#jump" run jump()
    on key "n" navigate to route "target"
  ]
  on leave [
    with "#to-other" { removeControllerFromElement("DOMEventListenerController") }
    with "#jump" { removeControllerFromElement("DOMEventListenerController") }
    with "#stage" { removeControllerFromElement("KeyboardController") }
  ]
  at 0s..2s [ selectElement("#box") addClass("on") ] [ selectElement("#box") removeClass("on") ]
}

timeline "Other" in "#stage" using raf {
  route "target" at 1s
  at 0s..4s [ selectElement("#box") addClass("on") ] [ selectElement("#box") removeClass("on") ]
}
```
The others differ only in `Other`: `scroll.eligian` `using scroll "#scroller" duration 10s` with the route at `3s`; `video.eligian` `using video from "./clip.mp4"` with the route at `3s`; `video-past-end.eligian` the same source with the event `at 0s..2s` and the route at `10s`. No media file is committed.

**Test first** in `smoke-media.spec.ts`:
- `describe('mediaDurations with routes (spec 061 phase 3)')`, on config literals like those of `describe('mediaDurations')` (`:154`): a `mediaplayer` timeline with duration 2 and a route at 10 → exactly 70; a route at 1 → 2; two timelines with the same `src`, one with duration 2 and a route at 10, the other with duration 5 and no route → 70 in both orders; the same two without routes → today's value, the last timeline's (reg.).
- `describe('routes on a video timeline')`: `video.eligian` with the steps `{ click: '#to-other' }`, `{ click: '#jump' }` and `{ key: 'n' }`, one run each: assertion `{ after: 0, timeline: 'Other', position: 3 }`, `problems` `[]` (reg.). `video-past-end.eligian` with steps `[{ click: '#to-other' }, { wait: 400 }]` and assertions `[{ after: 0, timeline: 'Other', position: 10 }, { after: 1, timeline: 'Other', position: { greaterThan: 0 } }]`: `[]` (fails today: `beyond the timeline duration of 2s`).

**Implement** (module 7): in `mediaDurations` (`:45-54`) the loop stays (the last timeline wins). For each `mediaplayer` timeline whose largest route position is `>= timeline.duration`, its extended duration is that position + `ROUTE_TAIL_S` (60, a named constant: "playback goes on from the route; `play()` at the end would start again at 0"). A source with at least one extended timeline gets the maximum over the values of all timelines with that source. The doc comment says so. The module keeps its import constraint (types only).

**Verify**: `pnpm -C packages/cli exec vitest run src/__tests__/smoke-media.spec.ts`.

### T016 `--timeline` with routes, and scenario clicks to routes (FR-030, FR-032; SC-006, SC-007)

**Files**: `cli/smoke/smoke-runner.ts`; `cli/__tests__/smoke.spec.ts`; `cli/__tests__/mcp-smoke.spec.ts`; NEW `cli/__tests__/__fixtures__/mcp/smoke-routes/one-sided.eligian` (`main.eligian` without `route "intro"`: only `Other` has a route).

**Test first**:
- `smoke.spec.ts`, `describe('--timeline with routes (spec 061 phase 3)')`, with `smokeFile(file, { format: 'json', strict: false, cwd, … })`:
  - `main.eligian` with `timelines: ['Main']`, with and without `determinism: true` → `problems` `[]` (today `Invalid configuration at routes[1].timelineUri`);
  - `it('a scenario click reaches a route of a left-out timeline')`: `timelines: ['Main']`, step `{ click: '#to-other' }`, assertion `{ after: 0, timeline: 'Other', position: 1 }` → `[]`;
  - `it('no routes key when none remain')`: `one-sided.eligian`, `timelines: ['Main']`; `const { EngineFactory } = await loadEligius()` and `vi.spyOn(EngineFactory.prototype, 'createEngine')` (restored in `afterEach`): the first call's configuration `not.toHaveProperty('routes')`; `problems` `[]`.
- `describe('scenario clicks to routes (spec 061 phase 3)')` (reg.): `main.eligian` (position 1) and `scroll.eligian` (position 3) with `{ click: '#to-other' }`, `{ key: 'n' }` and `{ click: '#jump' }`, one run each: assertion on `Other` and its position, `[]`.
- `mcp-smoke.spec.ts`: `it('timelines with routes on a left-out timeline (spec 061 phase 3)')`: `handle({ paths: ['main.eligian'], timelines: ['Main'] }, { ...context(), cwd: <smoke-routes> })` → `ok: true`, `problems` `[]`.

**Implement** (module 7): `runnableWith` (`:206-217`) spreads the config without `routes` and adds `routes` only when at least one route's `timelineUri` is the `uri` of a kept timeline. The scenario and `domEquals` engines call it with every timeline, so they keep every route. Its comment names the routes beside the provider settings. `createEngine` (`:252-272`) does not change (FR-037).

**Verify**: `pnpm -C packages/cli build && pnpm -C packages/cli exec vitest run src/__tests__/smoke.spec.ts src/__tests__/mcp-smoke.spec.ts`.

### T017 Smoke locates route errors (FR-036; SC-015)

**Files**: `cli/smoke/smoke-runner.ts`; `cli/__tests__/smoke.spec.ts`; NEW `cli/__tests__/__fixtures__/mcp/smoke-routes/errors.eligian`; NEW `cli/__tests__/__fixtures__/mcp/smoke-routes/host.ts`.

**Fixture** `errors.eligian`: `extensions "./host.ts" { operation boom() }`; the actions `go(name)`, `other(name)`, `emit()` and `jump(name)` of T012; `action bad() [ boom() ]`; one `raf` timeline "Main" with routes `a` at 0s and `b` at 3s whose `on enter` attaches five clicks (`run go("gone")`, `run other("gone")`, `run emit()`, `run bad()`, `navigate to route "b"`), each on a button of its own, `on leave` removes them, and one event `at 0s..5s` with an inverse end block. Add the buttons to `smoke-routes/layout.html` and `styles.css`. `host.ts` exports an `operations` map whose `boom` throws, in the form of `__fixtures__/dev-runtime-error/host.ts`.

**Test first**: `describe('route errors (spec 061 phase 3)')`, each a scenario with one click; `TEXT(name)` = `` `Error reported by DOMEventListenerController: DOMEventListenerController: action '${name}' (start) failed for DOM event 'click'` ``, `UNKNOWN` as in T008:
- the click on `go`: exactly 1 problem, `code: 'smoke-console-error'`, `severity: 'error'`, `message` exactly `` `${TEXT('go')}: ${UNKNOWN}` `` (`unknown route` occurs once), `location` the file, line and column of `go`'s call;
- the click on `other`: located at `other`'s call, no `[or at`;
- the click on `emit`: exactly 1 problem, `message` exactly `` `Error in eventbus listener for "dom-mutation": ${UNKNOWN}` ``, located at `jump`'s call;
- the click on `bad`: exactly 1 problem, `message` exactly `TEXT('bad')`, `not.toHaveProperty('location')` (reg.).

**Implement** (module 7): in `captureRuntime` (`:476-525`), `console.error` only, after the two filters:
```ts
const route = describeRouteError(map, { message: text, ...errorDetails(args, text) });
report({
  code: 'smoke-console-error',
  severity: 'error',
  message: route?.message ?? text,
  ...(route?.located ? { location: route.located.location } : {}),
});
```
`console.warn` and `onRejection` do not change.

**Verify**: `pnpm -C packages/cli exec vitest run src/__tests__/smoke.spec.ts src/__tests__/smoke-teardown.spec.ts`; `pnpm effect:check:cli` 0 / 0.

### T018 The `route` path of `--determinism` (FR-033 to FR-035, FR-037; SC-008, SC-009)

**Files**: `cli/smoke/determinism.ts`; `cli/smoke/smoke-runner.ts` (comments only); `cli/smoke/smoke-command.ts` (comment only); `cli/__tests__/smoke-determinism.spec.ts`; NEW `cli/__tests__/__fixtures__/mcp/determinism/{route-jump,route-jump-inverse,route-jump-twice,route-not-to-blame}/{main.eligian,layout.html,styles.css}`.

**Fixtures.** The tested timeline is the second one (on the first, `end-back` already reports it; P-6). `layout.html`: `<div id="stage"><div id="box"></div></div>`; `styles.css`: `#stage {} #box {} .o {}`. `route-jump/main.eligian`:
```eligian
// Determinism (spec 061 phase 3, P-6): a jump to "late" on a fresh page never runs 0s..2s
layout "./layout.html"
styles "./styles.css"

timeline "first" in "#stage" using raf {
  route "home" at 0s
  at 0s..1s [ log("first") ] []
}

timeline "second" in "#stage" using raf {
  at 0s..2s [ selectElement("#box") addClass("o") ] []
  at 0s..10s [ log("second") ] []
  route "late" at 3s
}
```
`route-jump-inverse`: the end block `[ selectElement("#box") removeClass("o") ]`. `route-jump-twice`: also `at 5s..8s [ selectElement("#box") addClass("o") ] []` and `route "later" at 7s`. `route-not-to-blame`: the class is added in `at 1s..2s` instead of `0s..2s`, the route stays at 3s, the timeline's end at 10s.

**Test first**: `describe('the route path (spec 061 phase 3)')` with the file's `smoke`, `nondeterministic` and `lineOf` (`:36-63`):
- `route-jump` → exactly 1 problem: `timeline: 'second'`, `time: 3`, message contains `after the route path`, `location.line` = `lineOf('route-jump', 'at 0s..2s')`, sorted keys of `JSON.parse(actual)` = `['end-back', 'fresh', 'route']`;
- `route-jump-inverse` → `problems` `[]`;
- `route-jump-twice` → exactly 1 problem, at 3s, with the same class and line rule;
- `route-not-to-blame` → exactly 1 problem, at 10s, keys of `actual` exactly `['end-back', 'fresh']`;
- `it('one engine per route position')`: `timelines: ['second']`: `route-jump` → 4 engines, `route-jump-twice` → 5;
- `it('leaves the URL alone')`: after a run of `route-jump`, `(await smokeWindow()).location.hash` is `''` and `history.length` is what it was before.
Every existing test passes unchanged, `three engines per non-first timeline` (`:125`) included.

**Implement** (module 8):
- `PathKind` gains `'route'`; `pathStates` takes `Exclude<PathKind, 'route'>` (its caller in `smoke-runner.ts` passes a `DomEqualsKind`, `scenario.ts:470`, which fits).
- The common frame of `pathStates` (reset the body, inject the styles, create, `init`, run, `stop`, `destroy`, the cleanup when a step throws, `removeStyles`) moves to a private `onFreshEngine(env, kind, run)`.
- `routeStates(env, timeline, routes: ReadonlyMap<number, string>)`: per position one `onFreshEngine`, whose step calls `engine.navigate(name, { history: 'none' })` and then `engine.pause()` before it awaits the navigation (as the `switchTimeline` step does), then `quiescentState`. It visits neither 0s nor another route.
- In `checkDeterminism`, `routes` maps each position to the first route name there, from `config.routes` with `timelineUri === timeline.uri`; the compared positions are the sorted union of `boundaries(timeline)` and its keys. `boundaries()` does not change.
- `PathValues<T>` gains `readonly route?: T`, set only at route positions; `OTHER_PATHS` becomes `['fresh', 'end-back', 'route']`, and a missing `route` never differs; `differences` includes the classes of the `route` state; `actual` gets the `route` key only when there is a value.
- Comments that say "three": the header of `determinism.ts` (add the `route` path and why each route gets an engine of its own, R-2) and `:254`; `smoke-runner.ts:22-23`, `:125` and `:397`; `smoke-command.ts:44`.
- The module keeps its import constraint.

**Verify**: `pnpm -C packages/cli build && pnpm -C packages/cli exec vitest run src/__tests__/smoke-determinism.spec.ts src/__tests__/smoke.spec.ts src/__tests__/smoke-media.spec.ts src/__tests__/mcp-scenario.spec.ts`; `pnpm effect:check:cli` 0 / 0.

---

## Group 5 — VS Code: the timeline view and the preview

Sequential.

### T019 A double-click on a route marker previews from there (FR-022; SC-010)

**Files**: `extension/media/timeline-view.ts`; `extension/media/timeline-view-render.ts`; `extension/media/__tests__/timeline-view.spec.ts`.

**Test first**: in `describe('timeline view webview script')` (`:167`), `test('a double-click on a route marker previews from it (spec 061 phase 3)')`: MAIN with `routes: [{ name: 'b', position: 5, range: range(7) }]`; a `dblclick` on `.route` posts `{ type: 'preview', timelineUri: 'Main <1>', seconds: 5 }`; a `click` still posts `{ type: 'reveal', range: range(7) }`; a route at 0 posts `seconds: 0`; a `dblclick` on `.name` posts no `preview`. In `'route markers on the axis'` (`:116`): the marker's `title` contains `Double-click: preview from 5s`.

**Implement**: the `dblclick` handler (`timeline-view.ts:88-92`) posts for `hit.bar?.start ?? hit.route?.position` when that is not `undefined`; `routeHtml` (`timeline-view-render.ts:60`) ends its tooltip with `\nClick: go to source · Double-click: preview from ${seconds(route.position)}`. `TimelineViewProvider.ts` does not change.

**Verify**: `pnpm -C packages/extension exec vitest run media/__tests__/timeline-view.spec.ts`.

### T020 The preview: no `routeHistory`, media routes, one missing-file entry (FR-020, FR-023; SC-010)

**Files**: `extension/src/extension/preview/MediaResolver.ts`; `extension/src/extension/preview/__tests__/media-resolver.spec.ts`; `extension/media/__tests__/preview-messages.spec.ts`.

**Test first**:
- `media-resolver.spec.ts`: `test('a route on a media timeline gets the timeline uri (spec 061 phase 3)')` (reg.): `routes[0].timelineUri === timelines[0].uri` after the rewrite, both webview uris; `test('a missing file is listed once')`: one timeline and two routes with `./missing.mp4` → `getMissingFiles()` is `['./missing.mp4']`.
- `preview-messages.spec.ts`: the mocked `EngineFactory` (`:49`) gets a constructor that records its arguments in a new `h.factoryArgs` (cleared in `beforeEach`); `test('the preview never syncs the URL (spec 061 FR-020)')` (reg.): `initialize` with a config that has `routes` → the third argument has `eventbus` and `not.toHaveProperty('routeHistory')`.

**Implement**: in `resolveMediaPath` (`MediaResolver.ts:223-225`) push the path only when `missingFiles` does not contain it. No route-specific rewrite; `media/preview.ts` does not change.

**Verify**: `pnpm -C packages/extension exec vitest run src/extension/preview/__tests__/media-resolver.spec.ts media/__tests__/preview-messages.spec.ts`.

---

## Group 6 — MCP: `eligian_project` and `eligian_compile`

Sequential. Needs the exports of T003 in `packages/language/dist`. From here to T026 the `tools/list` snapshot is red.

### T021 `eligian_project` lists the routes (FR-040, FR-043, A-4; SC-011)

**Files**: `cli/mcp/tools/project.ts`; `cli/__tests__/mcp-project.spec.ts`.

**Test first**: `describe('routes (spec 061 phase 3)')` inside `describe('eligian_project')`, programs written to temp dirs as the `'malformed locales.json'` case does (`:277-298`; push each dir to `tempDirs`):
- two timelines, `Main` with `route "intro" at 0s`, `route "chapter-2" at <label>.end label "Chapter 2"`, `route "credits" at 10s unlisted`, and a second timeline with `route "outro" at 1s label key "menu.outro"` (with `languages` and `locales`) → `program.routes` `toEqual` the four entries in program order: `name`, `timeline` (the source name), `position` in seconds, `line` (1-based), and `label`, `labelKey` or `unlisted: true` only where declared;
- the same program with an unrelated compile error → the same list;
- `route "x" at 1s / 0` → `position: null`;
- a valid route and an incomplete line (`route "b"` with nothing after it) → only the valid one, and the call succeeds;
- a program without routes → `[]`;
- agreement with the outline: for each entry, the outline has under `timeline "<timeline>"` a child named `route "<name>"` with the same `line`, whose `detail` is `<position>s` (for `null`, the time as written).
The result decodes with `Success`.

**Implement** (module 10): the schema `ProjectRoute` of the plan, `routes: Schema.Array(ProjectRoute)` in `ProjectProgram` (`:151`), filled in `inspect` (`:380`) from `programRoutes(program)`, leaving out a route without a `name` or a `time` before the entry is built. `startOf` (`:230`) takes `Statement | Route`, with `type Route = ReturnType<typeof programRoutes>[number]`; do not import `langium`. `outline` does not change. `DESCRIPTION` (`:62`) gains one phrase after its first 200 characters: "`routes` lists every declared route in program order (the first is the home route) with its timeline and resolved position." The header comment names the routes.

**Verify**: `pnpm -C packages/cli exec vitest run src/__tests__/mcp-project.spec.ts`; `pnpm effect:check:cli` 0 / 0.

### T022 `eligian_compile` `explain` carries the origin of the routes (FR-041 to FR-043; SC-012)

**Files**: `cli/mcp/tools/compile.ts`; `cli/mcp/origin-rules.ts`; `cli/__tests__/mcp-compile.spec.ts`; `cli/__tests__/mcp-knowledge.spec.ts`.

**Test first**:
- `mcp-compile.spec.ts`, in `describe('explain')` (`:448`), on a temp copy of `packages/language/src/compiler/__tests__/__fixtures__/routes/` (five routes on "Main" and "Clip", with a label, a key and an unlisted one; it navigates to none; a copy, because the brief gate may write into the project):
  - `it('lists the routes: full and summary')`: `explain.routes` has every route in order, each `{ path: 'routes[<i>]', name, origin: 'route', location }` with the line of its declaration; `at(fullConfig, entry.path)` (the file's helper) has that `name`; `rules.route` `toEqual(ROUTE_RULE)`;
  - `it('a timeline fragment lists only its own')`: `select: { timeline: 'Clip' }` → one entry with `path: 'routes[4]'`; the `fragment` itself has no `routes`;
  - `it('counts operations only')`: in `summary`, `counts` has no `route` key and `toEqual`s the counts of a second copy whose `route …` lines are removed;
  - `it('no routes and no route rule without a route')`: `CLEAN` in `summary`, `full` and a timeline fragment, and an action fragment of a program with routes (the T016 fixture `smoke-routes/main.eligian`, `select: { action: 'jump' }`) → `explain` `not.toHaveProperty('routes')`, `explain.rules` `not.toHaveProperty('route')`;
  - `it('the route rule resolves through eligian_docs')`: `docsHandle({ ids: [ROUTE_RULE.docs] }, …)` as in `'each docs id resolves through eligian_docs'` (`:533`) → no `unknown`;
  - without `explain` there is no `explain` key (reg.).
- `mcp-knowledge.spec.ts`, `describe('origin rules')` (`:1591`): `it('ROUTE_RULE: 1 to 300 chars, its docs id exists (spec 061 phase 3)')`.

**Implement** (module 11): `ExplainedRoute` and `routes: Schema.optionalKey(Schema.Array(ExplainedRoute))` in `Explain` (`:125`); `explainedRoutes(compiled, view, selection?)`: `summary` and `full` list every route, a timeline selection those whose `timelineUri` is `config.timelines[selection.timeline]?.uri`, an action or a line selection none; `path` always has the index in the full `config.routes`; `location` is `compiled.map.routes?.[i]?.location`, left out when absent. `explainOf` (`:460`) adds `routes` and `rules.route` only when the list is not empty; `counts`, `rulesOf` and `fragmentOf` do not change. `origin-rules.ts` gets `export const ROUTE_RULE: OriginRule` outside `ORIGIN_RULES`, `docs: 'map-program-and-config'`, with the 283-character text of module 11. `DESCRIPTION` (`:59`) gains, after its first 200 characters: "`explain.routes` names the declaration behind each `routes[i]`." The header comment names FR-041.

**Verify**: `pnpm -C packages/cli build && pnpm -C packages/cli exec vitest run src/__tests__/mcp-compile.spec.ts && pnpm -C packages/cli exec vitest run src/__tests__/mcp-knowledge.spec.ts -t "origin rules"`; `pnpm effect:check:cli` 0 / 0.

---

## Group 7 — Texts, then the `tools/list` snapshot

Sequential; the snapshot is last.

### T023 The help and the tool description name the route path (FR-039; SC-017)

**Files**: `cli/main.ts`; `cli/mcp/tools/smoke.ts`; `cli/__tests__/mcp-smoke.spec.ts`.

**Test first**: in `mcp-smoke.spec.ts` `'description carries the security note and the paths/timelines advice'` (`:414`) add `expect(DESCRIPTION).toMatch(/route/i)`. The help text is asserted by `routes-cli.spec.ts` (T027); before the change, `node packages/cli/bin/cli.js smoke --help | grep -i route` prints nothing.

**Implement**:
- `main.ts:484-488`: "also compare the DOM at every boundary reached by linear play, a straight seek and a seek back from the end, and at every route reached by a jump on a fresh page (position-nondeterministic)".
- `smoke.ts:81-83`: "`determinism: true` compares linear play, a straight seek, a seek back from the end and, for each route, a jump to it on a fresh page; about three times slower, plus one engine per route position, so pass `timelines` for a subset." Keep the backticked `` `timelines` `` and `` `paths` `` (the test reads them).

**Verify**: `pnpm -C packages/cli build && node packages/cli/bin/cli.js smoke --help | grep -i "route"`; `pnpm -C packages/cli exec vitest run src/__tests__/mcp-smoke.spec.ts`.

### T024 The curriculum pages and the README's determinism texts (FR-039, A-3; SC-017)

**Files**: `curriculum/diagnostics/position-nondeterministic.md`; `curriculum/verification-ladder.md`; `packages/cli/README.md`; `cli/__tests__/mcp-knowledge.spec.ts`.

**Test first**: in `describe('route pages (spec 061 phase 3)')` (T004), `it('the determinism pages and the README name the route path')`: `position-nondeterministic.md`, section 5 of `verification-ladder.md` (from `## 5. determinism` to the next `## `) and the README section from `#### Determinism` to the next `#### ` each match `/route/i`; the README section contains neither `Three fresh engines` nor `three more times`. The existing word limits stay (overlay body ≤ 120 words, 103 today; ladder ≤ 1,500, about 1,200 today), and so do the phrases of `describe('verification ladder')` (`:1609`).

**Implement**:
- `position-nondeterministic.md`: the cause also names a jump to a route on a fresh page (`route`); "`actual` holds the other paths (`route` only at a route's position)". The fix also names an open range (`at 5s..`) for what a later route needs on screen. ≤ 120 words.
- `verification-ladder.md` §5: three fresh engines plus one per route position; the fourth way, a jump to each route on a fresh page, as a shared link does; route positions are compared too; "about three times slower than a plain smoke, plus one engine per route position".
- README "Determinism" (`:360-395`): an engine per path, plus one per distinct route position; the list gains "**route**: on a fresh page, a jump to the route (what opening `#/<route>` does)"; route positions are compared too; the closing sentence gives the cost without "three more times". The `eligian_smoke` row (`:486`): "(about three times slower, plus one engine per route position; pass `timelines` for a subset)". Nothing else in the README changes: its feature list is phase 4.

**Verify**: `pnpm -C packages/cli build && pnpm -C packages/cli exec vitest run src/__tests__/mcp-knowledge.spec.ts`.

### T025 The roadmap's risk on deep links (FR-038; SC-014 text half)

**Files**: `specs/061-routes/roadmap.md` (§6, one bullet, on one line).

Replace the bullet "Deep links skip history" with:

> - **Deep links skip history** (H4): a route shows only what actions covering its position (or open ranges) put on screen. `eligian smoke --determinism` covers this through its `route` path (phase 3), which jumps to each route on a fresh engine; a program can pass the other paths and still fail that one. The tour must pass it once it has routes (phase 4), and so must new examples.

**Verify**:
```bash
! grep -q "which is the same property" specs/061-routes/roadmap.md &&
  grep "Deep links skip history" specs/061-routes/roadmap.md | grep '`route` path' | grep -q "tour must pass"
```

### T026 The `tools/list` snapshot (FR-039, FR-043, A-5; SC-012, SC-017)

**Files**: `cli/__tests__/mcp-server.spec.ts`; `cli/__tests__/__snapshots__/tools-list-phase3.json.snap` (written by vitest only).

**Test first**: in `describe('budgets')`, `it('project, compile and smoke name the routes (spec 061 phase 3)')`: the `tools/list` descriptions of `eligian_project`, `eligian_compile` and `eligian_smoke` each match `/route/i`. The limits (`:220-233`) stay as they are.

**Implement**: run the spec without `-u` and read the snapshot diff. Only three descriptions (`eligian_project`, `eligian_compile`, `eligian_smoke`) and two `outputSchema`s (the new `routes` of `eligian_project` and `eligian_compile`) may differ; anything else is a defect of T021 to T023, fixed there. Then update this one spec: `pnpm -C packages/cli exec vitest run src/__tests__/mcp-server.spec.ts -u`, and check that `git status --short packages/cli/src/__tests__/__snapshots__` shows only `tools-list-phase3.json.snap`.

**Verify**: `pnpm -C packages/cli exec vitest run src/__tests__/mcp-server.spec.ts src/__tests__/mcp-instructions.spec.ts`.

---

## Group 8 — End-to-end specs

Parallel: the three tasks create new files only, all disjoint. They verify finished behaviour, so they should pass on the first correct run; a red is a defect in the file the task names. Do not edit source here: report the defect with its output (the group's fixer repairs it). Only T027 may run a build. Run Biome on your own files only: `pnpm exec biome check --write <files>`.

### T027 [P] The routes fixture and the CLI gates on it (SC-013, SC-017 help half)

**Files**: NEW `cli/__tests__/__fixtures__/routes/{main.eligian,layout.html,styles.css,locales.json,routes.scenario.json}`; NEW `cli/__tests__/routes-cli.spec.ts`.

**Fixture** (it passed `check` 0 / 0, `fmt --check`, the scenario and the three existing determinism paths on the built CLI). `main.eligian`:
```eligian
// routes (spec 061 phase 3, SC-013): routes on two timelines, a route button and a route menu
languages {
  * "en-US" "English"
}
layout "./layout.html"
styles "./styles.css"
locales "./locales.json"

timeline "Main" in "#main" using raf {
  route "intro" at 0s
  route "chapter-2" at 3s label "Chapter 2"
  on enter [
    on click "#to-credits" navigate to route "credits"
    selectElement("#menu")
    addController("NavigationController")
  ]
  on leave [
    with "#to-credits" { removeControllerFromElement("DOMEventListenerController") }
    with "#menu" { removeControllerFromElement("NavigationController") }
  ]
  at 0s..6s [ selectElement("#title") addClass("on") ] [ selectElement("#title") removeClass("on") ]
}

timeline "Credits" in "#credits" using raf {
  route "credits" at 1s label key "menu.credits"
  on enter [
    selectElement("#menu")
    addController("NavigationController")
  ]
  on leave [
    with "#menu" { removeControllerFromElement("NavigationController") }
  ]
  at 0s..4s [ selectElement("#thanks") addClass("on") ] [ selectElement("#thanks") removeClass("on") ]
}
```
- `layout.html`: `#stage` holding `<nav id="menu"></nav>`, `<button id="to-credits">Credits</button>`, `<section id="main"><h1 id="title">Main</h1></section>`, `<section id="credits"><h1 id="thanks">Credits</h1></section>`.
- `styles.css`: a rule for each of the seven ids and `.on`.
- `locales.json`: `{ "en-US": { "menu": { "credits": "Credits" } } }`.
- `routes.scenario.json`: steps `{ "click": "#to-credits" }` and `{ "click": "#menu a[href=\"#/chapter-2\"]" }`; assertions `{ "after": 0, "timeline": "Credits", "position": 1 }` and `{ "after": 1, "timeline": "Main", "position": 3 }`.

**Tests**: `routes-cli.spec.ts`: `requireFreshBundle()` in `beforeAll`; `spawnSync(process.execPath, [BIN, …], { encoding: 'utf8' })` as `check-routes.spec.ts:70-80` does; the exit code is asserted with `stderr` as the message.
- `'check: no error, no warning'`: `check <fixture> --format json` → exit 0, every file's `diagnostics` `[]`;
- `'fmt --check'` → exit 0;
- `'smoke with the scenario'`: `smoke <fixture> --scenario <scenario> --format json` → exit 0, `problems` `[]`, two timelines;
- `'smoke --determinism'` → exit 0, `problems` `[]`;
- `'names the route path in the help'`: `smoke --help`; the text from `--determinism` to the next option matches `/route/i`.

**Verify**: `pnpm -C packages/cli build` only when `requireFreshBundle()` asks for it; `pnpm -C packages/cli exec vitest run src/__tests__/routes-cli.spec.ts`.

### T028 [P] Bundles with routes in jsdom (FR-004, FR-005; SC-001, SC-002, SC-003 bundle half)

**Files**: NEW `cli/__tests__/bundler/bundle-routes.spec.ts`. A red is a defect in `cli/bundler/runtime-bundler.ts` (T006).

**Harness** (as `'runs the renderer'` in `bundle-runs.spec.ts:141-190`): write each program to a temp dir, `createBundle` once per program in `beforeAll`; per case a JSDOM of its own from `index.html` without its script tags, `runScripts: 'outside-only'`, `pretendToBeVisual: true`, `url: 'http://localhost/' + hash`, a `VirtualConsole` that collects errors and warnings; wait for `document.readyState === 'complete'` (evaluated earlier, the bundle starts twice); `stubMissingBrowserApis`; eval; dispatch `DOMContentLoaded`; await `EligiusBundled.ready`; `finally`: destroy the engine, close the window.
**Measurement** (SC-001): poll with `vi.waitFor` (interval ≤ 50 ms) until `engine.currentRoute?.name` and `engine.currentTimelineUri` are the expected ones, then read the position, `playState` and `location.hash` in the same tick; the position is within 0.25s. If playback starts seconds ahead under load, put `requestAnimationFrame` and `performance.now()` on one clock as `packages/language/src/compiler/__tests__/routes-engine.spec.ts:22-29` does.

**Programs.** 1: `raf` timelines "Main" (routes `a` 0s, `b` 3s, an event `0s..8s`) and "Other" (route `c` 2s, an event `0s..6s`); on each, buttons that `navigate to route` to the others, attached in `on enter` and removed in `on leave`. 2: "Main" with its first route `home` at 3s and `next` at 5s, and a button to `next`. 3: a `NavigationController` menu with a route `label key "menu.a"` (with `languages`, `locales`).

**Tests**:
- `describe('a deep link')`: program 1: `''` → Main at 0s, `playState` `playing`, hash `#/a`; `#/b` → Main at 3s; `#/c` → Other at 2s. Program 2: `''` → Main at 0s, hash still `''`; `#/zz` → `home` at 3s and exactly 1 warning containing `unknown route 'zz'`. `it('plays on from the route')`: `#/b`; a second reading 300 ms later is on the same timeline at a greater position.
- `describe('the history')`, on `history.length`: +1 per click to another route; +0 while playing across a route boundary (seek to 2.8s, let it play past 3s); +0 for a seek; after the clicks `a` → `b` → `c`, `history.back()` twice and `history.forward()` twice go to `b`, `a`, `b`, `c`, each with the hash, `currentRoute.name`, timeline and position of its route; program 2: a click to `next`, then `history.back()` to the empty entry → `home` at 3s.
- `describe('a translated route menu')`: program 3: the menu link's text is the translation; 0 console errors.

**Verify**: `pnpm -C packages/cli exec vitest run src/__tests__/bundler/bundle-routes.spec.ts`, three times in a row, all green.

### T029 [P] The contract with Eligius' wording (FR-013, A-1; SC-005)

**Files**: NEW `cli/__tests__/route-error-contract.spec.ts`. A red is a defect in `cli/smoke/engine-error-format.ts` (T008), or an Eligius wording that changed.

**Harness** (default node environment): `const window = await smokeWindow()` and `const { EngineFactory, EligiusResourceImporter, RafPositionSource } = await loadEligius()` (`cli/smoke/dom-environment.ts:20`, `:40`); a temp program compiled with `compileFile`; the engine from `new EngineFactory(new EligiusResourceImporter(), window, { routeHistory: true }).createEngine({ ...config, containerSelector: '#app', cssFiles: [] })` with `<div id="app"></div>` in the body. `console.error` and `console.warn` are spied and muted; the captured arguments are joined as the dev client does (an `Error` by its message, joined with a space), then `routeErrorLocation(map, { message, ...errorDetails(args, message) })`. No Eligius text is written as a literal in the assertions on wording. One engine at a time: `afterEach` destroys it, restores the spies and resets the URL with `history.replaceState(null, '', '/')`.

**Program**: the actions `go(name)`, `other(name)`, `emit()` and the event action `jump(name)` of T012; one `raf` timeline with `route "a" at 0s`, `route "far" at 5s`, an event `0s..8s`, and clicks for `run other("gone")`, `run emit()`, `run toFar()` and `navigate to route "a"`; `action toFar() [ broadcastEvent(["far"], "dom-mutation") ]`.

**Tests**:
- `it('the action name')`: the click on `other` → `other`'s call, `alternatives: []`, `exact: true`;
- `it('the event listener')`: the click on `emit` → `jump`'s call, `alternatives: []`;
- `it('an unknown route')`: for the click on `other`, the `cause` that `errorDetails` returns names `gone`, and no location is at the line of the `navigate to route` statement;
- with `vi.spyOn(RafPositionSource.prototype, 'getDuration').mockReturnValue(2)` (the configuration stays valid; Eligius refuses a `raf` route past the configured duration):
  - `it('an unreachable route from the URL')`: the hash `#/far` before `init()` → the `console.warn` of the `RouteHistoryAdapter` → the line and column of `route "far"`;
  - `it('an unreachable route from an operation')`: the click on `toFar` → the `console.error` of `EngineServices` → the same declaration.

**Verify**: `pnpm -C packages/cli exec vitest run src/__tests__/route-error-contract.spec.ts`.

---

## Group 9 — Integration gates (SC-014, the roadmap exit)

Sequential. A red here is fixed in the file of the task that caused it, then the gate is re-run.

### T030 Build, lint, Effect

**Files**: none.

**Verify**, each exit 0:
1. `pnpm build`; `pnpm typecheck`; `pnpm typecheck:tests`.
2. `pnpm check` → 0 errors / 0 warnings; then `pnpm run ci`.
3. `pnpm effect:check` → 0 errors / 0 warnings.

### T031 Tests, coverage and the examples gates

**Files**: none (when coverage drops, add cases in the spec file of the owning task).

**Verify**, each exit 0:
1. `pnpm test`.
2. `pnpm test:coverage:ci`; the thresholds stay as they are: language 79.8 / 80 / 69.9 / 79 (`packages/language/vitest.config.ts`), CLI 77.1 / 77.6 / 64.5 / 76.6 (`packages/cli/vitest.config.ts:72-77`), lines / functions / branches / statements. `git diff --stat -- packages/*/vitest.config.ts` is empty.
3. `pnpm run check:examples`, `pnpm run fmt:examples`, `pnpm run smoke:examples`, `pnpm run smoke:examples:determinism` (about 5 min).

### T032 Invariants and documentation scope

**Files**: none.

**Verify**:
1. FR-038: the command of T025 exits 0.
2. FR-002: `git status --short -- packages/cli/src/__tests__/bundler/__fixtures__/entry-point` is empty.
3. FR-020, FR-037: `grep -rn "routeHistory" packages/extension/media/preview.ts packages/cli/src/smoke` exits 1.
4. Import constraints: `grep -nE "from '(jsdom|eligius|jquery)'" packages/cli/src/smoke/engine-error-format.ts packages/cli/src/smoke/determinism.ts packages/cli/src/smoke/media-clock.ts` shows only `import type` lines, and `grep -n "navigate-operations" packages/language/src/compiler/eligian-map.ts` exits 1.
5. Stdout purity: `grep -nE "console\.(log|info)|process\.stdout" packages/cli/src/mcp/tools/project.ts packages/cli/src/mcp/tools/compile.ts packages/cli/src/mcp/origin-rules.ts` exits 1.
6. Phase 4 owns LANGUAGE_SPEC, the README feature list, CHANGELOG, the snippets, the `eligian_docs` chunk on routes, the brief tree (`TREE_VERSION`), the `chapters` starter and the tour (spec "Out of scope", roadmap §4 phase 4), and the roadmap lists no AGENTS.md change for phase 3. So `git status --short -- README.md CHANGELOG.md LANGUAGE_SPEC.md AGENTS.md packages/*/AGENTS.md packages/*/CHANGELOG.md packages/cli/src/mcp/brief packages/language/src/starters packages/extension/snippets examples` is empty, and `git diff -- packages/cli/README.md` touches only the section "Determinism" and the `eligian_smoke` row. Revert this phase's edits anywhere else.

---

## Coverage of the requirements

| Requirement | Tasks |
| --- | --- |
| FR-001 to FR-005; SC-001, SC-002, SC-003 | T006, T028 |
| FR-006; SC-016 | T004 |
| FR-010, FR-011, FR-016; SC-004 | T011, T013 |
| FR-012 | T007, T009, T010 |
| FR-013 | T002, T008, T029 |
| FR-014, FR-015 | T012, T014 |
| SC-005 | T002, T007 to T010, T012, T014, T029 |
| FR-020 to FR-023; SC-010 | T005, T019, T020 |
| FR-030; SC-006 | T016 |
| FR-031, FR-032; SC-007 | T015, T016 |
| FR-033 to FR-035, FR-037; SC-008, SC-009 | T018 |
| FR-036; SC-015 | T017 |
| FR-038 | T025, T032 |
| FR-039; SC-017 | T023, T024, T026, T027 |
| FR-040; SC-011 | T003, T021 |
| FR-041 to FR-043; SC-012 | T021, T022, T026 |
| SC-013 | T027 |
| SC-014 | T030, T031, T032 |

## Defects found
