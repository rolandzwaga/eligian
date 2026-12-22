# Roadmap: routes and deep links (spec 061)

Source: the Eligius hand-off `../eligius/specs/009-routing/eligian-handoff.md` (Eligius 4.5.0, spec 009). Section numbers like "H4" point into that hand-off; its line numbers into Eligian are from 2026-12-20 (commit `18c42a1`), so re-verify them. Where the hand-off and the installed package differ, the package wins: 4.5.0 also has `label`, `translationKey` and `menu` on a route, and `getCurrentRoute` / `getRouteHref` on the services (`node_modules/eligius/dist/configuration-api.d.mts`, `IRouteConfigurationBase`).

## 1. Goal and non-goals

### Goal

A linear Eligian presentation has named, addressable places: `presentation.html#/chapter-2` opens it at chapter 2, and browser Back and Forward move between the places the user went to.

- `route "<name>" at <time>` in a timeline body declares a route, compiled to an Eligius **position** route (`IPositionRouteConfiguration`) with the time resolved at compile time.
- `on click "#next" navigate to route "chapter-2"` navigates with a history entry (the `navigateToRoute` operation from a DOM listener, history `push`).
- A route can carry its menu text (a literal label or a locale key) or stay out of the menu, so `NavigationController` renders a menu of the routes.
- The bundle opts in to the URL (`routeHistory: true`) when the program has routes.

### Non-goals

- Branching presentations (variables or choices that survive a deep link): out of scope in Eligius too (H1).
- Eligius **action** routes: Eligian names its timeline actions `timeline-action-<start>-<end>`, so an action route would point at a generated name. Position routes only (H5 step 2).
- `routeHistory` in the VS Code preview (a webview URL is not a user-facing address) or in the smoke runner, unless a phase needs it for a test (H5 step 4).
- Rewriting the existing `navigate "<timeline>"` verb: it keeps compiling to `request-timeline-uri` (a `switch` with history `replace`). Whether it should become a route navigation when a route lies at that timeline and position is decided in the phase 2 spec (H5 step 3 leaves it to Eligian).

### Success criterion

The tour (`examples/eligian-tour/`) declares a route per chapter. Its bundle opened at `#/<chapter>` lands on that chapter; Back and Forward between `navigate to route` clicks work; playback adds no history entries; and the tour still passes `check:examples`, `fmt:examples`, `smoke:examples` and `smoke:examples:determinism`. A compiled program with routes passes `eligius/lint` with no `E001`.

## 2. Phase 0: dependency (done, commit `183208b` on `chore/eligius-4.5.0`)

- `eligius` 4.4.1 → 4.5.0 in the root `package.json` and `packages/cli/package.json`; metadata regenerated (`navigateToRoute`, `timeline-route-change`, `NavigationController` without parameters).
- `timelineFlow` no longer emitted; the services doubles gained `getRoutes`, `getCurrentRoute`, `getRouteHref`, `navigateToRoute`.
- The removed events (`before-request-video-url` and eight more, `before-request-timeline-uri`): specs re-pointed to `timeline-seek`, demo fixture handler removed, LANGUAGE_SPEC 1.10.1 lists the 33 events.
- The event metadata generator now takes the first line of the description as the name (`engine-error`, `timeline-route-change` and the request events were unknown to `on event` before).
- MCP knowledge: `RoutingController` card removed; `NavigationController` is `do-not-use` (Eligian emits no routes yet); an operation card `navigateToRoute` (also "not usable yet"); `E330` and `W331` curated with overlays.

## 3. Decisions

Decided by the user on 2026-12-21.

| # | Question | Decision | Rejected |
|---|---|---|---|
| D1 | Where is a route declared? | **Inside the timeline body**: `route "chapter-2" at intro.end`. The timeline is implicit (its `timelineUri`, see `timelineUri()` in `navigate-operations.ts`), labels resolve with the timeline's own labels, and the routes' order is program order (the first route of the program is the home route) | Program level `route "x" in "Main" at …` (the hand-off's form); a `route` marker on an event label |
| D2 | The interaction verb | `navigate to route "<name>"`: `on click "#next" navigate to route "chapter-2"` (and `on key …`); the synthetic action runs `navigateToRoute` | `go "<name>"`; `navigate "#/<name>"` |
| D3 | A route-aware menu | **In scope, with route options**: a route can carry a literal menu label, a locale key (checked against the `locales` import) or be left out of the menu; `NavigationController` goes back to `recommended` | Later |
| D4 | Process | Phase workflow (`.claude/workflows/routes-phase.js`, cloned from `canvas-rendering-phase.js`) | One pass on the branch |

## 4. Phases

Each phase runs through the phase workflow `.claude/workflows/routes-phase.js`: specify, plan, build. Artifacts in `specs/061-routes/phase-N-<slug>/`.

### Phase 1: routes in the DSL

**Status: ✅ COMPLETE (2026-12-21)** — see specs/061-routes/phase-1-routes-in-dsl/compliance.md

1. **Grammar** (D1, D3): a `RouteDeclaration` in the timeline body, `route "<name>" at <time>` with optional menu options (a literal label, a locale key, out of the menu; the exact form is the spec's to propose). `route` is a contextual keyword: it stays usable as a name (keyword-as-identifier lists, `RESERVED_KEYWORDS` ×2, `NAME_RULES`, parser regression test, `pnpm langium:generate`). Not in `library` files (a library has no timelines).
2. **Times**: the `at` time resolves at compile time with the timeline's labels and constants, through the shared resolver (`utils/time-constants.ts`, `resolveTimelineTimes` in `time-resolver.ts`, as `interactionLabelTimes` in `navigate-operations.ts` does for `navigate … at`).
3. **Compiler**: `routes` in the `IEngineConfiguration` literal (`ast-transformer.ts`), position routes in program order, each with `timelineUri(timeline)`; left out when there are none. The menu options map to `label`, `translationKey`, `menu: false`. Provenance (`origin`) for `explain`, and the routes in the Eligian map so `locateConfigPath` puts an `E001` on `routes[i]` at its source.
4. **Validators** (new codes in `validators/codes.ts`, registered like `NavigateValidator`; `diagnostic-code-registry.spec.ts` green): the name pattern `/^[A-Za-z0-9][A-Za-z0-9._~-]*$/`, duplicate names across the program, a time past the timeline's duration (not for media timelines: the media duration is known only at run time), two routes at the same time on one timeline, an unknown locale key (as for `LabelController`).
5. **IDE**: outline (routes under their timeline), formatter rule, completion of the keyword in a timeline body, hover (the resolved position), highlighting (TextMate), the timeline (Gantt) view marks routes; inlay hint of the resolved time when it is computed.

Exit: `pnpm run ci`, `pnpm test`, the example gates and `effect:check` green; a fixture program with routes on two timelines compiles to the expected `routes` and passes `eligius/lint` with no finding.

### Phase 2: navigating to a route

**Status: ✅ COMPLETE (2026-12-22)** — see specs/061-routes/phase-2-navigate-to-route/compliance.md

1. **Verb** (D2): `navigate to route "<name>"` in `InteractionStatement` (`on <event> "<sel>" …` and `on key …`); `to` and `route` contextual. A synthetic action per route name (a variant of `interactionActionName`, e.g. `__route__<name>`) whose start operation is `navigateToRoute({routeName})`, so it runs from a `DOMEventListenerController` / `KeyboardController` and pushes a history entry.
2. **Checks**: the route name of the verb and of a direct `navigateToRoute("…")` call is checked against the program's routes (unknown route, did-you-mean), completed and hovered; `E330` then moves into `LINT_RULES_CHECKED_BY_ELIGIAN` if Eligian reports every case at the source (decide in the spec). `W331` (a navigation in a timeline action, an init action or an event action on a playback event) reported at its source by `eligian check` and the language server: a validator of its own, or the located lint finding (decide in the spec).
3. **Existing `navigate "<timeline>"`**: the spec decides whether it stays a `switch` (`replace`, no Back entry) or becomes a route navigation when a route lies at that timeline and position, and documents the difference either way.
4. **Menu** (D3): `NavigationController` back to `recommended` with a probe that declares routes with labels and a locale key; its card and `map-controllers.md` rewritten.

Exit: as phase 1, plus a compiled program whose `navigate to route` click pushes history in a real-engine test (jsdom, `routeHistory: true`: `history.length` grows by one per click, playback adds none).

### Phase 3: runtimes

**Status: ✅ COMPLETE (2026-12-22)** — see specs/061-routes/phase-3-runtimes/compliance.md

1. **Bundler** (H5 step 4): `new EngineFactory(importer, window, {routeHistory: true})` in `bundler/runtime-bundler.ts` when `CONFIG.routes` is non-empty; `navigateToRoute` reaches the bundle's `createImporter` operations (check the collector picks it up from synthetic actions). A bundle opened at `#/<route>` lands there and plays from it.
2. **`eligian dev`**: the reload that resumes the timeline / position must not fight the URL hash (decide which wins after a rebuild); the page's runtime reports locate route errors.
3. **Preview**: no `routeHistory`; a way to start the preview at a route (for example *Eligian: Preview at Route…*, or the existing `eligian.previewAt` from the route's position) if the spec finds it worth it.
4. **Smoke**: `navigate to route` clicks and `navigateToRoute` run in `eligian smoke` (scenarios), and `--determinism` treats a route jump like a seek.
5. **MCP**: `eligian_project` lists the routes; `eligian_compile` `explain` carries their origin.

Exit: the success criterion of section 1, except the tour (phase 4).

### Phase 4: documentation and reach
**Status: ✅ COMPLETE (2026-12-22)** — see specs/061-routes/phase-4-docs-reach/compliance.md

- LANGUAGE_SPEC: the `route` declaration, the menu options, the `navigate to route` verb (the verb table), the authoring rule for deep links (H4: what a route needs on screen lives in actions that cover its position, or in open ranges).
- `eligian_docs`: a chunk "routes and deep links" next to `runtime-engine-lifecycle.md`, with the authoring rule and the history semantics (`push` only for user navigation); `generate-knowledge.ts` describes `routes` in the compiled configuration section.
- The brief tree asks about deep links / a chapter menu (bump `TREE_VERSION`); the `chapters` starter declares a route per chapter if the brief says so.
- The tour: a route per chapter, and a beat that shows a deep link. The hub keeps its cards, as `data-route` elements of a `NavigationController` with `play` (Eligius 4.6.0): the Hub timeline has only lifecycle blocks, so it ends at once, and a plain `navigate to route` from it reaches the chapter but leaves it stopped.
- `navigate to route` and `play` (open question): how the verb asks for playback, or a warning when it can run on an ended timeline.
- Checks for the route menu (open question, found with the 4.6.0 bump): `addController` arguments get no type check, for any controller (`"yes"` for `play` passes); `currentClass` is not checked against the CSS (`css/parameter-roles.ts` skips `addController`); a `data-route` in the layout that names no route only fails at runtime.
- Left over from phases 2 and 3: the AGENTS.md one-liners for `eligian dev`, `eligian smoke --determinism` and the lint rules Eligian checks itself; the eval filter in `packages/cli/src/mcp/evals/assert.ts` that skips generated actions must know `__route__`.
- README feature list, CHANGELOG, extension snippets (`route`, `navigate to route`), the MCP eval: one case that needs deep links.

## 5. Tests worth having

Parser keywords (`route`, `to`) as names (P1, P2); the name pattern, duplicates, past-duration and same-position validators (P1); route resolution with labels, constants and relative times (P1); `routes` absent without routes (P1); a real-engine history test (P2); the bundle deep link in jsdom with `routeHistory` (P3); `E001` / `E330` / `W331` located at the source (P1, P2).

## 6. Risks

- **Keyword growth** (`route`, `to`): existing programs that use them as names. The keyword-as-identifier rules and regression tests cover it; run `check:examples` after each grammar change.
- **Deep links skip history** (H4): a route shows only what actions covering its position (or open ranges) put on screen. `eligian smoke --determinism` covers this through its `route` path (phase 3), which jumps to each route on a fresh engine; a program can pass the other paths and still fail that one. The tour must pass it once it has routes (phase 4), and so must new examples.
- **One URL owner per window**: the preview and smoke never enable `routeHistory`; `eligian dev` serves one page per engine.
- **MCP knowledge budgets**: the AGENTS.md block and the `controllers` chunk are near their caps (spec 060 roadmap §2); a new chunk needs room made first.

## 7. Eligius follow-ups

- 4.6.0 (2026-12-22): `play` for `navigate`, `navigateToRoute` and `NavigationController`; `data-route` markup, `itemTemplate` and `currentClass` for the menu. Requested from here, pinned in its own commit after phase 3.
- Open, for Eligius: an option to start playback when the engine follows the URL (Back, Forward, a typed address). Following the URL keeps the play state, so today a chapter reached that way from an ended hub stays stopped at its start (phase 4, FR-004 and FR-037).
