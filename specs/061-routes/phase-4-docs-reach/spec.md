# Feature Specification: routes and deep links, Phase 4: documentation and reach

**Feature**: spec 061 (routes and deep links, Eligius 4.5.0 / 4.6.0), Phase 4 of `specs/061-routes/roadmap.md` §4
**Branch**: `chore/eligius-4.5.0` (phase 1 `f31148e`, phase 2 `3d671cd`, phase 3 `c64654f`, Eligius 4.6.0 `095e9d5` = HEAD, checked 2026-12-22)
**Created**: 2026-12-22
**Status**: Draft (specify stage; clarified 2026-12-22, see Clarifications)
**Input**: roadmap §4 "Phase 4: documentation and reach" (eight bullets), the goal and success criterion in §1, the decisions D1-D4 in §3, the tests in §5, the risks in §6, the 4.6.0 note in §7; the Eligius hand-off `../eligius/specs/009-routing/eligian-handoff.md` (H4). Claims about existing code were checked at HEAD with typegraph (`ts_module_exports`, `ts_navigate_to`) or by reading, and are cited as `file:line`. Eligius behaviour is cited from the installed package (4.6.0), `node_modules/eligius/dist/engine-factory-53259a39.mjs` ("engine" below). Statements marked **probed** were observed by running the built CLI on scratch programs outside the repo.

## Overview

Phases 1 to 3 made routes declarable, navigable, checked and runnable: `route "<name>" at <time>`, `navigate to route "<name>"`, the URL hash in the bundle and `eligian dev`, `smoke --determinism`, `eligian_project` and `eligian_compile`. Almost nobody can find out about it:

- `LANGUAGE_SPEC.md` (version 1.10.2) has no word on route declarations or the verb. Its only traces are the `timeline-route-change` event and the `NavigationController` row of 8.1.1.
- `eligian_docs` mentions routes in single lines of five chunks. No chunk explains them.
- The brief interview, the starters, the tour, the READMEs, the snippets and the MCP eval cases do not use them.
- `CHANGELOG.md:12` (Unreleased) says "Eligian cannot declare routes yet". That is false since phase 1.

This phase writes that documentation and that reach. It also settles what the roadmap leaves to it: `navigate to route` asks for playback with a `play` suffix, `check` warns where a chapter is certain to stay stopped, and `check` reports the mistakes in a route menu. `smoke --timeline` keeps failing on a menu that names routes of left-out timelines, and the documentation says so.

### What probing found

| # | Observation (probed) | Requirement |
| --- | --- | --- |
| P-1 | A hub with only `on enter` / `on leave` and `on click "#go" navigate to route "one"`: `check` reports nothing, plain `smoke` reports nothing, and the click lands on the chapter with the position stuck at 0. With `navigate "One"` the same click plays | FR-040, FR-045 |
| P-2 | `addController("NavigationController", "yes", 3, "nope")` with `data-route="tow"` in the layout: `check` reports no type error, no unknown class and no unknown route. `smoke` fails at the call: `NavigationController: data-route="tow" names an unknown route. Known routes: 'hub', 'one'` | FR-041 to FR-043 |
| P-3 | An action named `play`, called on the line after `on click "#x" navigate to route "one"`, parses today. A `play` suffix on the verb must not take that name | FR-040 |
| P-4 | A copy of the tour with a route per timeline, `data-route` cards and `with "#hub-cards" { addController("NavigationController", true) }`: `check` 0 errors 0 warnings, `fmt --check` clean, `smoke` 0 problems, and a scenario card → chapter → hub → card passes | FR-020 to FR-022 |
| P-5 | The same copy **fails** `smoke --determinism` with 8 errors, one per chapter at 0s: `#progress-fill` has `width: 0%` after linear play and no inline width after the route path. `ProgressbarController` writes the width on the first `timeline-time` event (engine, `_positionUpdateHandler`), and a paused jump to 0s has not had one. The viewer sees no difference, because `tour.css` gives the fill `width: 0` | FR-024 |
| P-6 | Giving the element that inline style in the layout (`style="pointer-events: none; width: 0%;"`) removes the errors: all 9 timelines pass `smoke --determinism`, 0 errors, 0 warnings | FR-024 |
| P-7 | `eligian smoke tour.eligian --timeline Hub --timeline Logic` on that copy fails with 5 errors, `data-route="timeline-and-time" names an unknown route`. `--timeline` leaves out the routes of the other timelines (phase 3 FR-030), and the layout still names them. The tour without routes passes the same command | FR-033 |
| P-8 | The `chapters` starter with routes, `data-route` cards and `navigate to route "hub"` back buttons: `check`, `fmt --check`, `smoke` and `smoke --determinism` 0 problems; in a scenario, a card click plays the chapter and Escape returns to the hub | FR-016 |
| P-9 | What `--determinism` says about a wrong deep link. Program: a hub first, then a timeline with `at 0s..2s [ selectElement("#title") addClass("in") ] []`, the class removed in `on leave`, and a route at 4s. `check` gives 0 errors and 0 warnings, plain `smoke` exits 0, and `smoke --determinism` exits 1 with one `position-nondeterministic`: `class 'in' present after linear play to 4s, absent after the route path`. With `at 0s.. [ … ] [ removeClass("in") ]` all three are clean. The finding names the timeline, the time and the path, not the route. In a program with only that one timeline, the finding comes from the `end-back` path instead, at the last boundary | FR-003, SC-021 |
| P-10 | The routed starter of P-8 has the limit of P-7 too: `--timeline Hub` fails with `data-route="chapter-1" names an unknown route`; `--timeline "Chapter 1"` alone passes, because the menu is never attached | FR-033 |

## Scope and non-goals

In scope: the eight bullets of roadmap §4 phase 4, and texts in the repo that they make false.

Out of scope:

- **"Branching presentations"**, **"Eligius action routes"**, **"`routeHistory` in the VS Code preview … or in the smoke runner"** and **"Rewriting the existing `navigate "<timeline>"` verb"** (roadmap §1, non-goals).
- A change to the `route` declaration (D1) or to the form `navigate to route "<name>"` (D2). This phase only adds the `play` suffix to the verb (FR-040).
- New behaviour of the bundle, `eligian dev`, preview, smoke or MCP tools (phase 3), except the `starterFiles` option that `eligian_init` passes (FR-016). `smoke --timeline` does not change (FR-033).
- Changes to the prompts `new-presentation` and `add-to-presentation`: the roadmap names none.
- A fifth starter, or a new flag of `eligian init`.
- Running the real-agent eval: that is the user's (R-6).

There is no later phase: phase 4 is the last of roadmap §4.

## User scenarios and testing

### User story 1: an author reads how to make a deep link (P1)

An author opens `LANGUAGE_SPEC.md`, finds the route declaration, its options, the verb and the rule that a route shows only what is active at its position. Every example there compiles.

**Independent test**: SC-001 to SC-003, SC-021.

### User story 2: an agent builds a presentation with links per chapter (P1)

The brief interview asks whether each view needs a link of its own. When the answer is yes, `eligian_init` with the `chapters` template writes, after approval, a project with a route per chapter. `eligian_docs` explains routes and the traps.

**Independent test**: SC-004 to SC-009.

### User story 3: a viewer shares a chapter of the tour (P1)

A viewer opens the published tour at `#/engine-reach`, lands on that chapter, follows the link there to `#/logic`, returns with Back, goes back to the hub, clicks another card, and uses Back and Forward.

**Independent test**: SC-010 to SC-012.

### User story 4: `check` finds a broken route menu (P2)

An author misspells a `data-route`, or writes a hub whose buttons leave the chapter stopped. `eligian check` and the editor say so, at the source.

**Independent test**: SC-013, SC-014, SC-025.

## Requirements

### LANGUAGE_SPEC (bullet 1)

- **FR-001**: `LANGUAGE_SPEC.md` 6.1 MUST have a part "Routes" that documents `route "<name>" at <time> (label "<text>" | label key "<key>" | unlisted)?`: where it may stand (a timeline body, D1); which times it accepts (the timeline's own labels, constants, relative times); program order and the first route as home route; the name pattern; what each option does in a menu; and the compiled `routes` entry (`name`, `timelineUri`, `position`, `label`, `translationKey`, `menu: false`). It MUST name each of the eleven route codes: the nine in `packages/language/src/validators/codes.ts:170-180` and the two new ones, `route-navigation-stays-stopped` (FR-040, FR-045) and `route-menu-unknown-route` (FR-043).
- **FR-002**: The verb table of 6.1 "Interactions" MUST have a row `navigate to route "<name>"`. The text MUST say how it differs from `navigate "<timeline>"`: it adds a history entry, and it keeps the play state, so a stopped or ended presentation stays stopped. It MUST give the way to ask for playback, the suffix `navigate to route "<name>" play` (compiles to `play: true`), the warning of FR-040 and FR-045 where the target is certain to stay stopped, and the synthetic action the verb compiles to (`__route__<name>`).
- **FR-003**: The same part MUST state the authoring rule for deep links (H4, roadmap bullet 1): a route shows only what actions covering its position, open ranges and `on enter` put on screen, because a jump does not play what came before. It MUST show one wrong and one right example, both complete programs, and name `eligian smoke --determinism` as the check. The wrong example passes `check` and plain `smoke` and fails `--determinism` on the route path, as the program of P-9 does; the right one passes all three.
- **FR-004**: The same part MUST describe the URL: `#/<name>` in a bundle and in `eligian dev`; an empty hash starts at 0s of the first timeline; a page opened with an unknown name goes to the home route with a console warning, and so does Back to an entry without a hash, without the warning (phase 3 FR-006); playback and seeks add no history entries; the preview and smoke do not use the URL. It MUST also say that following the URL (Back, Forward, a typed address, a link) keeps the play state, whatever the program's `play` options, so a chapter reached with Back from an ended hub is stopped at its start.
- **FR-005**: The rest of the document MUST agree with the grammar: the keyword block and categories of 2.4 have `route`, `to`, `label`, `key` and `unlisted`, as contextual keywords; the grammar summary has `RouteDeclaration` in the timeline body and `InteractionStatement` with all its verbs; the output format of 11.2 has `routes`; 8.1.1's `NavigationController` row links to the new part. The version becomes 1.11.0, with its entry under "Recent changes" and in the version table of the appendix.

### `eligian_docs` (bullet 2)

- **FR-010**: The curriculum MUST have a chunk `map-routes`, kind `mapping`, title "Routes and deep links". It MUST cover the declaration and its options, the verb with its `play` suffix and `navigateToRoute`, the warning of FR-040 and FR-045, that Back to a chapter from an ended hub leaves it stopped at its start (FR-004), the route menu (rendered, and `data-route` markup with `play`), the authoring rule of FR-003, and the history semantics: only user navigation pushes an entry, `navigate "<timeline>"` replaces it, playback adds none. It MUST have at least one compiled probe. The existing chunk budgets hold.
- **FR-011**: `configShapeChunk()` (`packages/cli/scripts/generate-knowledge.ts:1078`) MUST say, under "What Eligian fills in", what `routes` holds, that it is absent without routes, and that the bundle turns on `routeHistory` when it is there.
- **FR-012**: Chunks that touch the subject MUST point to `map-routes`: `runtime-engine-lifecycle`, `map-events-and-interactions`, `map-program-and-config`, `map-controllers`, `decisions`, `presentation-patterns`, the `NavigationController` and `navigateToRoute` cards, and the pages of the eleven route codes. `ROUTE_RULE.docs` (`packages/cli/src/mcp/origin-rules.ts:88`) becomes `map-routes`. The syntax cheatsheet's intent table has a row for `navigate to route`.
- **FR-013**: Sentences that FR-040 to FR-045 make false MUST be corrected. Today these are "`check` does not see it. `check` does not check the types of the arguments or `currentClass` either" in the `NavigationController` card, and "the verb `navigate to route` has no such option" in the `navigateToRoute` card.

### Brief and starter (bullet 3)

- **FR-014**: The brief tree (`packages/cli/src/mcp/brief/tree.ts`) MUST have a question `I6`, last in branch I, `since: 3`, shape yes/no, that asks whether each view gets a link of its own (a URL that opens the presentation at that view). It applies when there is more than one view, as I4 does. A view addition asks it too (FR-018). Its `docs` include `map-routes`. `TREE_VERSION` becomes 3. I3 already asks about a chapter menu (`chapter-menu`); its text and options stay, and its `docs` gain `map-routes`.
- **FR-015**: A brief confirmed under tree version 1 or 2 MUST stay confirmed. An unconfirmed one gets I6 and records version 3 at its next write (the existing rule, `recordedTreeVersion`, `packages/cli/src/mcp/brief/engine.ts:598`). The brief fixtures of the eval cases and the persona sheets with more than one view MUST answer I6, so that they stay complete. In the five eval `brief.md` files (`audio-lyrics`, `keyboard-deck`, `port-from-json`, `three-chapters`, `video-subtitles`) the I6 section carries the round of I4: I6 depends on S2 (round 3), so the round of I5 (2) would make it stale (`staleness`, `engine.ts`), and two of the files have no I5.
- **FR-018**: The interview for adding a view to an approved presentation MUST ask I6 for the added view: I6 joins `SCOPE_IDS.view` (`packages/cli/src/mcp/brief/scoped.ts`) under I4's rule, so it is asked when the presentation then has more than one view and is absent otherwise. An addition section of a view that is not approved and was written before this phase MUST reopen with I6, also when it is already confirmed: the version gate that keeps a confirmed main brief (FR-015; `evaluate`, `packages/cli/src/mcp/brief/engine.ts:584`, which `evaluateAddition` uses with the file's tree version) MUST NOT keep an unapproved view addition confirmed without I6. An addition section approved before this phase stays approved, also after the file's header has become `- tree: 3`. Language and host-module additions ask no new question.
- **FR-016**: `StarterOptions` (`packages/language/src/starters/starters.ts:23`) MUST get an optional `routes`. With it, `starterFiles('chapters', …)` writes the variant of P-8: `route "hub" at 0s unlisted` first, a route with a label per chapter, the cards as `data-route` elements of a `NavigationController` with `play`, and `navigate to route "hub"` for the back buttons and Escape, and `on key "space" toggle` in each chapter, so that a chapter that Back left stopped can be started (FR-004). Without it, all four starters stay byte-identical, and for the other three the option changes nothing.
- **FR-017**: `eligian_init` with `template: "chapters"` MUST write that variant when the directory's brief is approved and its I6 is `yes`. In every other case it writes the starter of today, also when I3 contains `chapter-menu` and I6 is `no`: that starter's hub is already a chapter menu, without routes (`on click "#card-1" navigate "Chapter 1"`, `packages/language/src/starters/starters.ts:308`). The files written and the program entered in `.eligian/programs.json` MUST come from the same options: the handler calls `starterFiles` itself and again through `runInit` (`packages/cli/src/mcp/tools/init.ts`). `eligian init` and the extension's *New Presentation…* do not change.

### The tour (bullet 4)

- **FR-020**: Every timeline of `examples/eligian-tour/tour.eligian` MUST declare a route at 0s: `hub`, the first and `unlisted`, and one per chapter (eight) with a readable name. The routes of the *Logic* and *Engine Reach* chapters are named `logic` and `engine-reach`.
- **FR-021**: The hub MUST keep its cards, as `data-route` elements of one `NavigationController` with `play`, attached in `on enter` and removed in `on leave`. It replaces the eight click listeners and their clean-up. The eight digit keys keep working and start the chapter, each through `navigate to route "<name>" play` (FR-040).
- **FR-022**: The back button and Escape of every chapter MUST use `navigate to route "hub"`, so Back returns to the chapter.
- **FR-023**: The *Engine Reach* chapter MUST have one new beat, before the recap, that shows a deep link to another chapter: the code pane shows the `route` line of the *Logic* chapter (`route "logic" at 0s`), and the effect pane shows the address `#/logic` as a real link. A click on it goes to *Logic*, and Back returns to *Engine Reach*. Existing texts that quote the hub's code or the way back MUST match the new code: beat 4's narration, the snippets `#c5-code-interact`, `#c5-code-keys` and `#c5-code-recap`, and the editor demos of chapter 07 that show `on click "#card-ch3" navigate …`, which take another selector because the cards have no click listener any more. The storyboard, the beat map in `tour.css` and `examples/README.md` follow.
- **FR-024**: The tour MUST pass `smoke --determinism` with its routes, without a change to the determinism check. P-5's cause is fixed in the tour, by giving `#progress-fill` in `layout.html` the inline style the controller writes at 0s.

### Left over from phases 2 and 3 (bullet 7)

- **FR-030**: The root `AGENTS.md` one-liners MUST be brought up to date: `eligian dev` (owns the URL hash when the program has routes; a saved playhead wins over it), `eligian smoke --determinism` (also a jump to each route on a fresh engine), and the lint rules Eligian checks itself (`W111`, `E320`, `E330`, `W331`: `LINT_RULES_CHECKED_BY_ELIGIAN`, `packages/language/src/compiler/eligius-lint.ts:32`). "DSL features" MUST have an entry for routes, and the `eligian init` line MUST name the routed `chapters` variant.
- **FR-031**: The eval check `interactions.listener` with `runs: true` (`packages/cli/src/mcp/evals/assert.ts:965`) MUST NOT count a generated route action as a declared action, as it already does for `__nav__` and `__on__`. It takes the prefix from `ROUTE_ACTION_PREFIX` (`packages/language/src/compiler/constants.ts:37`), through `packages/language/src/mcp.ts`. The eval check `storyboard.beatsCovered` MUST accept an interactions row with the verb `navigate` when the program navigates by route: (a) the listener of the row's trigger runs a generated route action (`__route__<name>`, with or without `:play`) and the route `<name>` of `config.routes` lies on the row's target timeline; or (b) for a click row, the row's timeline adds a `NavigationController` to an element that contains the trigger element in the layout, and the trigger element, or the closest element around it inside that container, has a `data-route` naming a route on the target timeline. A route on another timeline, an unknown route, or a `data-route` outside such a container MUST NOT be accepted, and the problem text names what was found. Reason: `approve-storyboard` requires `navigate` rows with the timeline name (`navigationRows`, `packages/cli/src/mcp/brief/storyboard-check.ts`), so without this rule an approved storyboard fails for every program that navigates by route.

- **FR-037**: `specs/061-routes/roadmap.md` §7 MUST get a follow-up for Eligius: an option to start playback when the engine follows the URL (Back, Forward, a typed address), because today a chapter reached that way from an ended hub stays stopped (FR-004). This phase does not change Eligius and does not work around it beyond the Space key of FR-016 and the tour.

### Reach (bullet 8)

- **FR-032**: The root `README.md`, `packages/extension/README.md` and `packages/cli/README.md` MUST name routes and deep links. The CLI README says what `--bundle` and `eligian dev` do with the URL.
- **FR-033**: `eligian smoke --timeline` and the `timelines` argument of `eligian_smoke` MUST keep failing as today on a menu whose `data-route` names a route of a left-out timeline (no change to smoke), so a run that includes a hub must name every timeline of its menu, and `--timeline Hub` alone on the routed tour fails. The CLI README's text on `--timeline` MUST say that a layout whose `data-route` elements name routes of a timeline that is left out makes the menu fail (P-7, P-10), and to include those timelines. The `map-routes` chunk says the same of the `timelines` argument of `eligian_smoke`.
- **FR-034**: `CHANGELOG.md`, "Unreleased", MUST have an "Added" section with the user-visible changes of phases 1 to 4 (none has an entry today). The Eligius 4.5.0 bullet MUST no longer say that Eligian cannot declare routes or that `NavigationController` is `do-not-use`.
- **FR-035**: The extension's snippets (`packages/extension/snippets/eligian.json`) MUST get two entries, with the prefixes `route` (a declaration in a timeline body) and `navigate to route` (an interaction). That makes 11.
- **FR-036**: The MCP evals MUST have one case that needs deep links, `deep-links`: a prompt that asks for a multi-chapter presentation whose chapters can be linked to, with its scenario, its brief fixture (I6 = yes), assertions and a reference solution. Its assertions MUST fail for a program without routes and for one whose hub leaves the chapter stopped. The assertion kind `routes.declared` (parameter `names`) checks `config.routes`.

### Playback of `navigate to route` (bullet 5)

- **FR-040**:
  - The grammar MUST get the suffix `play`: `navigate to route "<name>" play` MUST compile to `navigateToRoute` with `play: true`. The form without `play` compiles exactly as today.
  - The verb with and without `play` to the same route MUST give two synthetic actions. The new name starts with `__route__`, so that existing prefix checks hold, and cannot equal the name for any valid route: what follows the prefix contains a character that the route name pattern does not allow (`[A-Za-z0-9][A-Za-z0-9._~-]*`, `packages/language/src/validators/route-validator.ts:47`), so a suffix like `-play` is not enough.
  - `play` stays usable as a name, including an action `play()` called on the next line (P-3).
  - Formatting, highlighting, completion and hover know the suffix.
  - A warning (new code `route-navigation-stays-stopped`) MUST be reported when the verb without `play` stands in a `raf` or `custom` timeline with no timed events, no duration and no `loop`, and the target route's timeline has timed events. In that case the target is certain to stay stopped (P-1). Its message names the one-word fix, the suffix `play`. "Stands in a timeline" means written in the timeline body itself, also inside a `with`, `if` or `for` block there; the verb inside an action that the timeline calls gives no warning. The call must not stand in `on leave`, whose listeners live on in the next timeline.
  - The text that adoption writes into the brief for an interaction (I2, V6) contains the suffix.
  - The tour's digit keys use the new form.

- **FR-045**: The same warning (`route-navigation-stays-stopped`) MUST be reported on an `addController` call of a `NavigationController` whose `play` argument is absent, or the literal `false` or `null` (the engine plays only on `true`), when the call is written in the body itself (as in FR-040) of a `raf` or `custom` timeline with no timed events, no duration and no `loop`, and the program has a route on a timeline with timed events. Its message names the fix, `play` set to `true`. A `play` of `true`, or one not known at compile time, gives no warning. A call inside an action that the timeline calls, a library action included, gives no warning. The call must not stand in `on leave`, whose listeners live on in the next timeline.

### Checks for the route menu (bullet 6)

- **FR-041** (part a): Literal arguments of `addController` MUST be checked against the controller's parameter types, for every Eligius controller and for host controllers with declared types. A mismatch is the error `parameter_type`, on the argument. Arguments whose value is not known at compile time are not checked. A host parameter without a declared type accepts every basic type, so `addController("Confetti", 3)` for `controller Confetti(count)` stays valid. The `renderer` of `CanvasController` and the `anchor` of `PinnedLabelController` keep their own checks and codes, and are not reported a second time. A string literal outside a controller parameter's constant list (`scope` of `KeyboardController`) is reported too, as for operations: this replaces R-2 of spec 060 phase 1 for the check, not for completion (user ruling, 2026-12-22).
- **FR-042** (part b): A literal argument for a controller parameter of type class name (`NavigationController`'s `currentClass` today) MUST be checked against the imported CSS like `addClass`'s, with the same code, `unknown_css_class`, and suggestions, and completed the same way.
- **FR-043** (part c): When a program attaches a `NavigationController` and its imported layout has an element whose `data-route` names no route of the program, a warning (new code) MUST be reported at the `addController` call, with the name, the known routes and a did-you-mean when a route name is similar. A `data-route` that names an `unlisted` route is fine. A program without a `NavigationController` gets no such warning, and a program that declares no route gets only `navigation-controller-without-routes`.
- **FR-044**: Each new code MUST be in the code registry (`packages/language/src/validators/codes.ts`) and have a diagnostics page in the curriculum. No example, starter, reference solution or probe may get a new finding from FR-040 to FR-043 or FR-045.

### Readings (decided here, because the roadmap leaves a detail open)

- **R-1**: Phase 4 has no exit line in the roadmap. Its exit is: every bullet met, the success criterion of §1 including the tour, and the gates of the earlier phases (SC-015).
- **R-2**: The chunk "routes and deep links" is a `map-*` chunk, not a `runtime-*` one: it maps syntax to configuration, and only `map-*` chunks have compiled probes. "Next to `runtime-engine-lifecycle.md`" is met by the location and by links both ways.
- **R-3**: "The brief tree asks about deep links / a chapter menu": the chapter menu is already asked (I3), so only the deep link is new.
- **R-4**: "The `chapters` starter declares a route per chapter if the brief says so": the brief says so with I6 `yes`, the question about links. I3 asks how progress is shown, so `chapter-menu` alone does not ask for routes. Only `eligian_init` knows a brief, so only it passes the option.
- **R-5**: The routed starter and the tour's cards use `NavigationController` with `play`, which exists since 4.6.0. The menu's `play` and the verb's `play` suffix (FR-040) are independent.
- **R-6**: The eval run with a real agent costs the user's subscription. The build records it as `pending user`, as spec 060 phase 5 did.
- **R-7**: Withdrawn: P-7 became a clarification, answered in FR-033.
- **R-8**: Routes on the tour lie at 0s only: "a route per chapter" asks for no routes inside a chapter.

## Success criteria

Spec files are under `packages/cli/src/__tests__/` unless a path is given. "The real entry" is `node packages/cli/bin/cli.js`.

Two measurements are used more than once:

- **Baseline snapshots** (SC-008, SC-013). The test jobs of CI check out one commit only, so a test cannot read an older version from git. Before the first edit to the code under test, its output at `095e9d5` is recorded as a committed snapshot; the spec compares with that snapshot, and this phase does not update it.
- **Click plays** (SC-008, SC-012, SC-013, SC-020). A bare number for `position` in a scenario is an equality within 0.1s, and `greaterThan` takes a step reference (`packages/cli/src/smoke/scenario.ts`). So the scenario is: `{ "wait": 300 }`, `{ "snapshot": "hub" }`, the click or key, `{ "wait": 500 }`, `{ "snapshot": "chapter" }`, with the assertions `{ "after": "hub", "position": 0 }` and `{ "after": "chapter", "timeline": "<name>", "position": { "greaterThan": "hub" } }`. The first wait is there so that the zero-length hub has ended and the presentation is stopped; without it the chapter plays even when nothing asks for playback. Probed on the starter of P-8, before the first wait was added: 0 problems.

- **SC-001** (FR-001 to FR-004): a new `packages/language/src/__tests__/language-spec-routes.spec.ts` slices 6.1 by heading, as `language-spec-canvas.spec.ts` does. The "Routes" part contains `label key`, `unlisted`, `home route`, `#/`, `smoke --determinism` and every route code, taken from `DIAGNOSTIC_CODES` (the names that start with `route-`, plus `navigation-controller-without-routes`: eleven, among them `route-navigation-stays-stopped` and `route-menu-unknown-route`). It also contains `__route__`, `history entry`, `play state`, `console warning`, `Back`, `navigate to route "<name>" play`, one sentence that contains both `Back` and `stopped`, and one sentence that names both the preview and smoke; and the wrong and the right example, each introduced by a line that says which it is. The verb table has a row with `navigate to route`.
- **SC-002** (FR-001, FR-003): a new `language-spec-routes-blocks.spec.ts` in the same directory (a file of its own, because it loads CSS) extracts the part's `eligian` blocks. Each fragment parses with 0 errors; each complete program checks with 0 errors and 0 warnings; the `routes` JSON shown equals the compiled `config.routes`.
- **SC-003** (FR-005): in `language-spec-routes.spec.ts`: the fenced keyword block of 2.4 contains `route`, `to`, `label`, `key` and `unlisted` as whole tokens, and the category bullets name each of them and mark them contextual; the grammar summary has `RouteDeclaration` in the `Timeline` rule, and the text of its `InteractionStatement` rule has `navigate`, `to`, `route`, `play`, `pause`, `toggle`, `stop`, `seek` and `run`; 11.2 contains `routes`; the `NavigationController` row of 8.1.1 links to the Routes part. The header says `1.11.0`, "Recent Changes" says `v1.11.0`, and Appendix C, which is newest first, has a `| 1.11.0 |` row as the first row of its table.
- **SC-004** (FR-010, FR-012): `pnpm -C packages/cli generate:knowledge` exits 0. `mcp-knowledge.spec.ts` passes with `map-routes` in `FR_039_CHUNKS`, the probe chunk count 16 → 17, a body of 300 to 1500 words, a card of at most 120 words, and a stored snapshot per probe. The body of `map-routes` names `on enter` and open ranges in its authoring rule, says that `navigate to route` pushes a history entry, that `navigate "<timeline>"` replaces it and that playback adds none, has `timelines` in the same paragraph as `data-route`, contains `route-navigation-stays-stopped`, has a `navigate to route` line that ends with `play`, and has one sentence that contains both `Back` and `stopped`. Each chunk that FR-012 names contains `map-routes`. The intent table of the syntax cheatsheet has a row with `navigate to route`. The AGENTS.md block stays at or below 8192 bytes (5864 today).
- **SC-005** (FR-010): `mcp-docs.spec.ts`, `searchIndex(knowledge, query, 8)`: `deep link`, `navigate to route` and `browser back button` each have `map-routes` in the first 3 hits.
- **SC-006** (FR-011 to FR-013): the generated `config-shape` chunk has a line with `routes` and `routeHistory` between "## What Eligian fills in" and the next heading; `rules.route.docs` of `eligian_compile` is `map-routes` and resolves through `eligian_docs`; the sentences FR-013 quotes are gone.
- **SC-007** (FR-014, FR-015): `brief-tree.spec.ts`: 65 questions, I has 6, `TREE_VERSION` is 3, I6 is the only question with `since: 3`, open with two views and not applicable with one. `question('I3').docs` and `question('I6').docs` contain `map-routes`. `brief-engine.spec.ts`: a confirmed brief with `- tree: 2` stays confirmed, and so does one with `- tree: 1`. Through `eligian_brief`, in a spec that does not mock the tree (`brief-tool-tree-version.spec.ts` does): an unconfirmed brief with two views and `- tree: 2` has `I6` in the round of `status`, and the next `answer` call writes `- tree: 3`. `mcp-solutions-brief.spec.ts` and `evals-interview.spec.ts` pass with the updated fixtures.
- **SC-008** (FR-016): `packages/language/src/starters/__tests__/starters.spec.ts`: `starterFiles(name, { title: 'Demo Talk' })` without `routes` equals the baseline snapshot for all four starters, and with `routes: true` it equals the same snapshot for `blank`, `video` and `library`. In the routed variant each of the two chapter timelines has a Space key listener that toggles. `init.spec.ts`: the routed variant checks with 0 errors and 0 warnings, is formatted, and passes smoke with `--determinism`; its `config.routes` is `hub`, `chapter-1`, `chapter-2`. The "click plays" scenario on the first card ends on `Chapter 1`.
- **SC-009** (FR-017): `mcp-init.spec.ts`: an approved brief with I6 `yes` gives the routed files, and the record entry lists their timelines. An approved brief with I6 `no` gives today's files, with I3 `chapter-menu` as well as without it. Two more cases give today's files: a brief that is only confirmed, with I6 `yes`, so that the case proves that the approval counts and not the answer alone; and no brief. For these two, `.eligian/programs.json` already has an entry for `main.eligian` and the call passes `force: true`, because the gate refuses a program it does not know (`gateVerdict`, `packages/cli/src/mcp/brief/gate.ts:181`); the test asserts that the call succeeds. The template `blank` under an approved I6 `yes` brief is unchanged.
- **SC-010** (roadmap §1; FR-020 to FR-023): a new `bundler/tour-routes.spec.ts` bundles the tour with `createBundle` and runs it in jsdom, with the measurement of phase 3 SC-001. The window gets `stubMissingBrowserApis` and `installCanvasContexts` before the bundle is evaluated: the tour attaches a `CanvasController` in `init`, and without a 2D context `EligiusBundled.ready` rejects (probed on a routed copy of the tour; with both helpers `ready` resolved with 0 errors, and three of the chapter links, one card, Back, Forward and the link below behaved as written here). `ready` resolves and the window reports 0 errors.
  - For each of the 8 chapter routes, `#/<name>` gives that chapter's timeline within 0.25s of the route's position, with `playState` `playing` and `location.hash` equal to `#/<name>`; a second reading 300 ms later is on the same timeline with a greater position.
  - For each of the 8 cards, a click gives the route and the timeline of its chapter, and the chapter plays (the same second reading); before each card click the test waits until the hub's `playState` is no longer `playing`. A card click and then "back to hub" add exactly 1 `history.length` each; Back returns to the chapter and Forward to the hub (route, timeline and hash; the play state is not asserted, because following the URL keeps it: a chapter reached with Back from the ended hub is stopped).
  - In *Engine Reach*, at the beat of FR-023, a click on the `a[href="#/logic"]` gives the route `logic`, the timeline `Logic` and the hash `#/logic`; Back then returns to the route `engine-reach`, its timeline and its hash.
  - 2s of playback in a chapter add 0 entries. This is a sanity check only, because the tour has no route boundary inside a chapter (R-8). That playback across a boundary adds none is covered by `bundler/bundle-routes.spec.ts` (phase 3 SC-002), which still passes.
- **SC-011** (roadmap §1; FR-023, FR-024): `pnpm run check:examples`, `pnpm run fmt:examples`, `pnpm run smoke:examples` and `pnpm run smoke:examples:determinism` exit 0. The tour has 0 errors and 0 warnings in each, so no `eligius-E001`. `git diff 095e9d5 -- packages/cli/src/smoke` is empty. `tour-beat-map.spec.ts` passes, and because it asserts no number of beats, a new `tour-route-map.spec.ts` checks the beat: the effect pane of `#ch5` contains exactly one `a[href="#/logic"]`, its code pane a block whose text contains `route "logic" at 0s`; both blocks are revealed in the same beat, the one before the recap's. No text in `layout.html` contains `on click "#card-` or `on key "Escape" navigate "Hub"`. A click on that link from *Engine Reach* reaches *Logic*; because smoke does not use the URL, `bundler/tour-routes.spec.ts` performs that click (SC-010).
- **SC-012** (FR-020 to FR-022): `tour-route-map.spec.ts` checks the compiled config and the layout against a table (card id, digit, route, timeline) written in the test:
  - `config.routes` has 9 entries at position 0: `hub` first, with `menu: false`, then one per chapter timeline;
  - `layout.html` has 8 hub cards whose `data-route` is the route of the expected timeline; the Hub timeline attaches one `NavigationController`, with `play: true`, removes it in `on leave`, and attaches no `DOMEventListenerController`;
  - each of the 8 digit-key listeners runs an action that opens the expected chapter; a `navigateToRoute` with `play: true`;
  - in each of the 8 chapters, the click on the back button and the Escape key run `__route__hub`.

  With smoke, the "click plays" scenario runs for the key `1` and ends on `Timeline & Time`; another scenario clicks a card, returns with Escape and clicks a second card, with 0 problems.
- **SC-013** (FR-040): in `packages/language`:
  - `… play` compiles to `play: true`. The compiled config of a program with the form without it equals the baseline snapshot (generated ids normalised);
  - a program with the routes `a` and `a-play`, each used with and without `play`, gives 4 distinct action names; the part of the new names after `__route__` does not match the route name pattern;
  - an action `play` called on the next line still parses as a call;
  - the formatter writes one space before the suffix (`route "a"   play` → `route "a" play`) and leaves its own output unchanged; completion after `navigate to route "a" ` offers `play`; hover on the suffix returns text; `textmate-grammar.spec.ts` gives it a keyword scope, and `play(` on the next line the scope of a call;
  - the hub of P-1 gives exactly 1 warning `route-navigation-stays-stopped`, whose message contains `play`. It gives 0 with `play`, 0 with a timed event in the hub, and 0 for `navigate to route "hub"` from a chapter, and 0 when the verb stands in an action that the hub's `on enter` calls. It also gives 0 with `loop` on the hub, 0 with a `video` hub, and 0 when the verb stands in `on leave`.

  In `packages/cli`, the "click plays" scenario passes on the hub of P-1 with `play`; the same scenario on the hub of P-1 without `play` fails with a position error. In `mcp-brief-adopt.spec.ts`, a key and a click interaction with `play` read `navigate to route "intro" play`.
- **SC-014** (FR-041 to FR-044):
  - on the program of P-2, `check --format json` gives exactly 2 `parameter_type` errors (`"yes"`, `3`), 1 `unknown_css_class` for `"nope"` and 1 warning naming `tow`, the last with `hub` and `one` as known routes. `true`, an `html` import and a known class give 0. `$globaldata.x` as `play` gives 0;
  - other controllers: `addController("MutationObserverController", "yes")` gives 1 `parameter_type`. For a host `controller Confetti(count: number)`, `"three"` gives 1 and `3` gives 0; for `controller Confetti(count)`, `3` and `"three"` give 0;
  - arguments with a check of their own: `addController("CanvasController", 3)` gives 1 `renderer-not-literal` and 0 `parameter_type`; an anchor `3` for `PinnedLabelController` gives 1 `invalid-pinned-label-anchor` and 0 `parameter_type`;
  - completion inside the string of the `currentClass` argument lists the classes of the imported CSS, and inside the string of `itemTemplate` it does not;
  - `data-route="chapter-on"` with a route `chapter-one` gives a message that suggests `chapter-one`. The name of an `unlisted` route gives 0. A layout with `data-route` and no `NavigationController` gives 0. A menu with `data-route` in the layout, in a program that declares no route, gives 1 `navigation-controller-without-routes` and 0 `route-menu-unknown-route`;
  - one `check --format json` run over two programs that share one `layout.html`, of which only one declares the route, gives exactly 1 warning, in the other file. The result is the same with the files in the other order;
  - in one language-service instance, after the registered layout gets the correct name (`HTMLRegistry.updateHTMLFile`) and the program is validated again, the warning is gone;
  - each new code has a page in `eligian_docs`.
- **SC-025** (FR-045, FR-044): in `packages/language`, a hub without timed events whose `on enter` has `with "#cards" { addController("NavigationController") }`, in a program with a route on a timeline with events, gives exactly 1 warning `route-navigation-stays-stopped` on that call, whose message contains `play`; with `false` also 1, and `null` gives 1. It gives 0 with `true`, with `$globaldata.x`, with a timed event in the hub, without a route on a timeline with events, and when the call stands in an action that `on enter` calls, a library action included. It also gives 0 with `loop` on the hub, 0 with a `video` hub, and 0 when the call stands in `on leave`.
- **SC-015** (R-1): these exit 0: `pnpm build`, `pnpm typecheck`, `pnpm typecheck:tests`, `pnpm run ci`, `pnpm test`, `pnpm effect:check` (0 errors, 0 warnings) and `pnpm test:coverage:ci` with the thresholds unchanged.
- **SC-016** (FR-030, FR-032, FR-033): in `AGENTS.md`, the `check:examples` line names the four rules, the `eligian init`, `eligian dev` and `--determinism` lines each contain `route`, and "DSL features" has a line with `navigate to route`. `grep -i "deep link"` finds a line in each of the three READMEs. The CLI README's sections "Standalone Bundle" and "Work in the Browser" each contain `#/`, and its `--timeline` text contains `data-route`.
- **SC-017** (FR-034): between `## Unreleased` and the next `## ` of `CHANGELOG.md` there is an `### Added` with `route "`, `navigate to route` and `spec 061`, and the whole section has no `cannot declare routes yet` and no `do-not-use`.
- **SC-018** (FR-035): `packages/language/src/completion/__tests__/timeline-events.spec.ts`: 11 snippets. The `route` snippet parses inside a timeline body and the `navigate to route` snippet inside `on enter`, with 0 errors.
- **SC-019** (FR-031): `mcp-evals-assert.spec.ts`: a click listener whose only action is `__route__intro` fails `interactions.listener` with `runs: true`, also when the program declares an action of that name; a listener with a declared action passes. `storyboard.beatsCovered` with a `navigate` row passes for `__route__<name>`, for `__route__<name>:play` and for a `data-route` element of a `NavigationController`, and fails for each of them when the route lies on another timeline, for an unknown route, and for a `data-route` element outside the controller's element; the `__nav__` cases stay as they are.
- **SC-020** (FR-036): `eval-cases.spec.ts` and `mcp-solutions-*.spec.ts` pass with 16 cases and 14 brief fixtures. The reference solution of `deep-links` passes every gate step, including `--determinism` and the scenario. Two mutants of it, one without routes and one whose hub does not ask for playback, each fail an assertion or the scenario. `mcp-evals-assert.spec.ts` has a passing and a failing case of `routes.declared`. `compliance.md` records `pnpm evals:mcp --case deep-links --runs 3` as `pending user`.
- **SC-021** (FR-003, FR-010): a new `routes-authoring-rule.spec.ts` takes the wrong and the right example from the Routes part of `LANGUAGE_SPEC.md`, and those that `map-routes` shows, and writes each to a temp project with a layout and CSS that have their ids and classes. With the real entry, `check` gives 0 errors and 0 warnings and plain `smoke` exits 0 for every one. `smoke main.eligian --determinism` exits 0 for the right one. For the wrong one it exits 1 with a `position-nondeterministic` finding at the time of its route, whose message contains `after the route path`.

- **SC-022** (FR-033): with the real entry, `smoke examples/eligian-tour/tour.eligian --timeline Hub` exits 1 with a failure that contains `names an unknown route`; the same command with `--timeline` for each of the nine timelines exits 0. SC-011 shows that `packages/cli/src/smoke` is unchanged.
- **SC-023** (FR-037): `specs/061-routes/roadmap.md` §7 has an entry that names Eligius, following the URL and playback; `compliance.md` quotes it.
- **SC-024** (FR-018): `brief-scoped.spec.ts`: the view scope asks I6 when the addition makes two or more views and not with one view; the language and host-module scopes do not ask it. Through `eligian_brief`, in a spec that does not mock the tree: in a brief with `- tree: 2`, an unapproved view addition section without I6, once unconfirmed and once confirmed, has `I6` open; an approved one stays approved. It also stays approved when the header changes: in an unconfirmed main brief of an adopted presentation with an approved view section without I6, after an `answer` to the main brief the header says `- tree: 3` and the section is still approved.

## Edge cases

- **Windows and Linux paths**: the new tests build paths with `path.join` and temp directories with `fs.mkdtempSync`. The layout that FR-043 reads is found through `readLayoutHtml` / `layoutElementsOf`, which already resolve URIs on both. Tests that compare generated text accept CRLF checkouts.
- **Shared Langium services**: `eligian_init` and `eligian_docs` do not compile. The new validators run inside `eligian_check` and `eligian_compile`, under the existing compiler lock, and keep no state per program. The layout scan stays cached by its text (`packages/language/src/css/selector-sources.ts`), so two programs with one layout and different routes MUST NOT share a finding.
- **Stdout purity**: `eligian mcp` writes protocol frames only. Nothing here logs to stdout, and `brief gate` prints nothing on it.
- **Missing files**: without a `layout` import, or with one that cannot be read, FR-043 reports nothing; the missing file has its own diagnostic.
- **Stale caches**: `packages/cli/dist/docs` is rebuilt by every CLI build. A test that reads the index generates it first, as `mcp-docs.spec.ts` does. When the layout is saved in the editor, FR-043 must follow, as the selector checks do (SC-014).
- **Cold start**: the chunk is loaded with the others on the first `eligian_docs` call. No new import at the start of `eligian mcp`.
- **`data-route` outside a menu**: another library may use the attribute, or it may sit outside the selected element. That is why FR-043 needs a `NavigationController` and is a warning, not an error.
- **`data-route` in HTML imports**: templates (`import … as html`, `itemTemplate`) are not scanned. They reach the page only at runtime.
- **Libraries**: a library that attaches a `NavigationController` has no layout and no routes of its own. FR-043 follows what `navigation-controller-without-routes` does for libraries today (`packages/language/src/validators/route-validator.ts:198`).
- **An ended chapter**: a "next chapter" button pressed after the chapter's content ended also leaves the next one stopped. This is not certain at compile time, so FR-040 gives no warning; the documentation says it (FR-002, FR-010).
- **Hub at 0s with no content**: `route "hub" at 0s` on a timeline of zero length gives no diagnostic (P-1).
- **Old projects**: a starter written before this phase keeps working. `^1.1.0` in its `package.json` resolves to the newest 1.x. The routed variant keeps the same range: a fresh install gets the release that has routes, once it is published.

## Existing components (verified)

| Component | File | Reused for |
| --- | --- | --- |
| `route` / `navigate to route` grammar | `packages/language/src/eligian.langium:557`, `:624`, `:636` | FR-001, FR-002, FR-005; extended for FR-040 |
| `programRoutes(program: Program): readonly RouteDeclaration[]`, `resolveRouteTime(route, resolved?): number \| undefined` | `packages/language/src/compiler/transformers/route-times.ts:31`, `:60` | FR-040, FR-043 |
| `routeActionName(routeName: string): string`, `buildRouteAction(routeName, sourceLocation): EndableActionIR` | `packages/language/src/compiler/transformers/navigate-operations.ts:194`, `:352` | FR-040 |
| `ROUTE_ACTION_PREFIX = '__route__'` | `packages/language/src/compiler/constants.ts:37` (not exported from `mcp.ts`) | FR-031 |
| `SCOPE_IDS` (not exported), `scopedTree`; `evaluateAddition` | `packages/cli/src/mcp/brief/scoped.ts`, `packages/cli/src/mcp/brief/gate.ts` | FR-018 |
| `LabelParameterValidator.checkControllerCall(operation, accept)` | `packages/language/src/validators/operation-call/label-parameter-validator.ts:32`, `:55` | FR-041 (counts arguments, checks no types) |
| `validateParameterTypes(signature: OperationSignature, args): ParameterTypeError[]` | `packages/language/src/compiler/operations/validation/parameter-types.ts:184` | FR-041. It takes an `OperationSignature`, so a controller needs an adapter (next rows); the index it reports is one less than the index in the call, because argument 0 is the controller name |
| `controllerMetadata(name, context): ControllerMetadata \| undefined` | `packages/language/src/compiler/operations/host-operations.ts:149` | FR-041, FR-042, for the Eligius controllers only. Its parameter `type` is one string (`'ParameterType:array\|ParameterType:string'` for the anchor of `PinnedLabelController`) or a list of `{ value }`; the adapter splits the string on `\|` and passes the list on. Not for the types of host controllers: it keeps only the first type, so an untyped parameter looks like a string (`:163`) |
| `findHostController(name, context): HostController \| undefined`, `hostSignature(declaration): OperationSignature` | `packages/language/src/compiler/operations/host-operations.ts:106`, `:80` | FR-041 for host controllers: an untyped parameter has all five basic types (`:71`) |
| `checkClassNameParameter(operation, accept)` | `packages/language/src/validators/operation-call/css-parameter-validator.ts:71` | FR-042. Does not see controller arguments today: it reads the operation's signature, and the synthetic one of `addController` has only `controllerName` (`packages/language/src/compiler/operations/index.ts:23`). Needs an `addController` branch |
| `argumentRole(call, index): ParameterRole \| undefined`; `detectCompletionContext(context)` | `packages/language/src/css/parameter-roles.ts:50`; `packages/language/src/css/context-detection.ts` | FR-042 (completion). Also needs an `addController` branch: resolve the controller from `args[0]` with `controllerMetadata` and give `args[i]` the role of `parameters[i-1]`. `detectCompletionContext` asks `argumentRole` only for a call of an action today, so it must ask for `addController` too |
| `scanLayoutElements(html): LayoutElements`; `layoutElementsOf(services, program, documentUri): LayoutElements \| undefined` | `packages/language/src/html/layout-elements.ts:21`; `packages/language/src/css/selector-sources.ts:38` | FR-043 (has ids and classes, no `data-route`) |
| `unknownRouteMessage(name, routes, context?): string` | `packages/language/src/validators/route-references.ts:133` | FR-043 (known routes, did-you-mean) |
| `starterFiles(name: StarterName, options?: StarterOptions): Record<string, string>`; `STARTERS` (4) | `packages/language/src/starters/starters.ts:81`, `:33` | FR-016 |
| `runInit(directory, options: InitOptions): Promise<InitOutcome>` | `packages/cli/src/init.ts:55` | FR-017 |
| `TREE`, `TREE_VERSION` (2), `Question` | `packages/cli/src/mcp/brief/tree.ts:869`, `:9`, `:94` | FR-014 |
| `GoverningBrief`; `approvedSetOf` (not exported) | `packages/cli/src/mcp/brief/gate.ts:77`, `:327` | FR-017 (has no answers today) |
| `ROUTE_RULE: OriginRule` | `packages/cli/src/mcp/origin-rules.ts:88` | FR-012 |
| `agentsMdBlock(index): string` | `packages/cli/src/mcp/instructions.ts:218` | SC-004 |
| `createBundle` | `packages/cli/src/bundler/index.ts:161` | SC-010; `bundler/bundle-routes.spec.ts` is the pattern |
| `stubMissingBrowserApis(window)`; `installCanvasContexts(window)` | `packages/cli/src/smoke/dom-environment.ts:71`; `packages/cli/src/smoke/canvas-contexts.ts:156` | SC-010 (the first one adds no canvas context) |
| `parseAssertions`, `interactions.listener` | `packages/cli/src/mcp/evals/assert.ts:217`, `:965` | FR-031, FR-036 |
| Eval case `canvas-labels` (json, scenario, brief) | `evals/mcp/cases/` | FR-036, as template |

## New components

| Module | Package | File | Public API (sketch) |
| --- | --- | --- | --- |
| Chunk "Routes and deep links" | cli | `packages/cli/src/mcp/knowledge/curriculum/map-routes.md` | id `map-routes`, kind `mapping` |
| Starter option | language | `packages/language/src/starters/starters.ts` | `StarterOptions.routes?: boolean` |
| Init option | cli | `packages/cli/src/init.ts` | `InitOptions.routes?: boolean`, passed on to `starterFiles` |
| Brief answer for init | cli | `packages/cli/src/mcp/brief/gate.ts` | `GoverningBrief.routes: boolean` (I6 is `yes`) |
| Question I6 | cli | `packages/cli/src/mcp/brief/tree.ts`, `scoped.ts` | `since: 3`; in `SCOPE_IDS.view` |
| Spec tests | language | `packages/language/src/__tests__/language-spec-routes.spec.ts`, `language-spec-routes-blocks.spec.ts` | none |
| Tour tests | cli | `packages/cli/src/__tests__/bundler/tour-routes.spec.ts` (bundle), `packages/cli/src/__tests__/tour-route-map.spec.ts` (config and layout) | none |
| Authoring rule test | cli | `packages/cli/src/__tests__/routes-authoring-rule.spec.ts` | none |
| Baseline snapshots | language | next to `starters.spec.ts` and the spec of SC-013, under `__snapshots__/` | none |
| Eval case | repo, cli | `evals/mcp/cases/deep-links.json`, `deep-links.scenario.json`, `deep-links/brief.md`; `packages/cli/src/__tests__/__fixtures__/mcp-solutions/deep-links/` | none |
| Layout routes (FR-043) | language | `packages/language/src/html/layout-elements.ts` | `LayoutElements.routeNames: ReadonlySet<string>` |
| Codes (FR-040, FR-043, FR-045) | language | `packages/language/src/validators/codes.ts`, pages in `curriculum/diagnostics/` | `route-navigation-stays-stopped`, `route-menu-unknown-route` |

## Differences between the roadmap and the code

- The roadmap says a plain `navigate to route` from the hub "leaves it stopped". Confirmed (P-1).
- The roadmap asks for `routes` in "the compiled configuration section". The generated `config-shape` chunk already lists `routes` from Eligius' JSON schema. What is missing is Eligian's own part (FR-011).
- The brief already asks about a chapter menu (I3), see R-3.
- Roadmap §6 says that the `controllers` chunk and the AGENTS.md block are near their caps. The block has room (5864 of 8192 bytes). `controllers` has about 440 words left, so the route menu's details belong in `map-routes`.
- `AGENTS.md` gives about 5 minutes for `smoke:examples:determinism`; phase 3 measured 97 s. Routes on the tour add one engine per route. The build measures it again and corrects the line that FR-030 edits.

## Review notes

Two issues were applied with a change:

- **"A finding that names its route"** (SC-021): a `position-nondeterministic` message names the timeline, the time and the path, not the route (P-9), and this phase does not change the determinism check (FR-024). SC-021 therefore asserts the time of the route and `after the route path`, which together identify it.
- **Unknown route name** (FR-004): the sentence is limited to the moment the page opens. When an unknown name is entered later, Eligius warns and puts the current route back in the URL (engine, `_followUrl`).

The plan stage amended these rows:

- Plan amendment A-1 (C-2), 2026-12-22: the "click plays" scenario waits 300 ms before its first snapshot, SC-013 has a negative control without `play`, and SC-010 waits until the hub has stopped before each card click.
- Plan amendment A-2 (C-3), 2026-12-22: the "stays stopped" warning is limited to a `raf` or `custom` timeline without `loop` and leaves out `on leave` (FR-040, FR-045); SC-013 and SC-025 test the excluded cases.
- Plan amendment A-3 (C-4), 2026-12-22: FR-041 does not report the `renderer` of `CanvasController` and the `anchor` of `PinnedLabelController` a second time; SC-014 tests both.
- Plan amendment A-4 (C-5), 2026-12-22: an approved addition section stays approved also after the header becomes `- tree: 3` (FR-018); SC-024 tests it.
- Build ruling (T034, user), 2026-12-22: FR-041 covers controller constant lists and replaces spec 060 phase 1 R-2 (Q3 there). `constant-list-validation.spec.ts` expects exactly one `parameter_type` error for `scope` "everywhere", and none for `"element"`.
- Build ruling (T031), 2026-12-22: FR-031 and SC-019 let `storyboard.beatsCovered` accept navigation by route. The reference storyboard of `deep-links` keeps its six `navigate` rows.
- Plan amendment A-5 (C-6), 2026-12-22: FR-036 adds the assertion kind `routes.declared`; SC-020 asks for a passing and a failing case of it.
- Plan amendment A-6 (C-8, C-9), 2026-12-22: a program without any route gets only `navigation-controller-without-routes` (FR-043, SC-014), and a `null` for `play` counts like `false` (FR-045, SC-025).
- Plan amendment A-7 (C-16), 2026-12-22: the text that adoption writes for an interaction contains the suffix `play` (FR-040); SC-013 tests it for a key and a click.

## Clarifications

### Session 2026-12-22

- Q1, how does `navigate to route` ask for playback? Suffix and warning: the grammar gets `navigate to route "<name>" play` (compiles to `play: true`), and `check` warns where the target is certain to stay stopped, naming the one-word fix. [FR-002, FR-021, FR-040, SC-012, SC-013]
- Q2, which mistakes in a route menu does `check` report? All three: (a) wrong types of literal `addController` arguments for every controller are errors, (b) unknown class names in controller arguments are errors with completion, (c) a `data-route` in the layout that names no route is a warning. [FR-013, FR-041, FR-042, FR-043, FR-044, SC-014]
- Q3, what does `smoke --timeline` do with routes of left-out timelines? Fail as today, and document it: no change to smoke; a run that includes the hub must name every timeline of its menu, so `--timeline Hub` on the tour stops passing. [FR-033, SC-011, SC-016, SC-022]
- Q4, how far does the "stays stopped" warning reach? The verb and the menu, both written directly in the timeline body: a `NavigationController` whose `play` is absent or `false` gets the same warning on the `addController` call when the program has a route on a timeline with events; called actions stay silent. [FR-040, FR-045, SC-013, SC-025]
- Q5, is it accepted that Back from an ended hub leaves the chapter stopped? Accept and document: `LANGUAGE_SPEC.md` and `map-routes` say it, the routed starter gets `on key "space" toggle` in its chapters, and roadmap §7 gets an Eligius follow-up (play when following the URL). [FR-004, FR-010, FR-016, FR-037, SC-001, SC-004, SC-008, SC-023]
- Q6, where does the link in the new *Engine Reach* beat point? To another chapter, `#/logic`: a click goes to that chapter and Back returns; the code pane shows that chapter's `route` line, and SC-010 and SC-011 click the link from *Engine Reach*. [FR-020, FR-023, SC-010, SC-011]
- Q7, does the interview for adding a view ask I6? Ask I6 for the added view: I6 joins `SCOPE_IDS.view` under I4's rule (more than one view); every view addition gets one more question, and an unapproved addition section written before this phase reopens with it. [FR-014, FR-018, SC-024]
