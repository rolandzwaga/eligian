# Tasks: routes and deep links, Phase 4: documentation and reach

**Input**: [spec.md](./spec.md) (clarified 2026-12-22, Q1-Q7), [plan.md](./plan.md) (modules 1-13, corrections C-1 to C-16, amendments A-1 to A-7), roadmap `specs/061-routes/roadmap.md` §1, §3 (D1-D4), §4 phase 4, §5 to §7.
**Branch**: `chore/eligius-4.5.0` (HEAD `095e9d5`). The workflow never commits.

## How to read and run these tasks

- Each task is self-contained: **Files**, **Test first** (write it, run it, see it fail for the right reason; "(reg.)" marks a case that passes before the change), **Implement**, **Verify** (the exact command). After the implementation `pnpm check` (Biome autofix) must leave 0 errors / 0 warnings. Where a task says "module N", plan.md "Module design" §N has the code to follow.
- Paths: Windows paths (`F:\projects\eligius\eligian\...`) for the file tools, `/f/projects/eligius/eligian/...` in Bash. Paths are repo-relative. In prose, `curriculum/` means `packages/cli/src/mcp/knowledge/curriculum/` and "the real entry" is `node packages/cli/bin/cli.js`.
- Run every command from the repo root, in the foreground, with a timeout of 600000 ms, output to a log file, and read its tail. Read the exit code of the command itself, never after a pipe.
- **Builds.** CLI tests resolve `@eligian/language` to `packages/language/dist`: after a change in `packages/language/src/`, run `pnpm -C packages/language build` before a CLI test. Specs that spawn the real entry (`routes-cli`, `check-routes`, `init`, `tour-route-map`, `routes-authoring-rule`, `mcp-solutions-*`) need `pnpm -C packages/cli build` too. `requireFreshBundle()` (`packages/cli/src/__tests__/fresh-bundle.ts`) fails when a source, curriculum pages included, is newer than `packages/cli/dist/cli.mjs`.
- **Effect.** No task adds an Effect function. Files that use Effect are edited, so `pnpm effect:check:language` / `pnpm effect:check:cli` must stay 0 errors / 0 warnings; tasks name the one to run.
- Never import from `../eligius/src`; Eligius comes from `'eligius'`. Never edit `**/generated/` or `*.generated.ts` by hand. `packages/cli/src/smoke/` does not change in this phase.
- **The two baseline snapshots of Group 1 are never updated later in this phase.** Never run `vitest -u` on `starters.spec.ts` or `navigate-to-route-play.spec.ts` after Group 1; write any other new snapshot by name.
- **The code ranking.** `mcp-knowledge.spec.ts` "the ranking selection equals the script output" compares `packages/cli/scripts/diagnostic-code-ranking.json` with a fresh count over the fixtures and examples. When a task adds fixtures or a code and this case goes red, run `pnpm -C packages/cli exec tsx scripts/rank-diagnostic-codes.ts` and read its diff: only counts and their order may change.
- Read `specs/TESTING_GUIDE.md` before the first test. CSS validation tests stay in spec files of their own. New tests build paths with `path.join`, temp directories with `fs.mkdtempSync`, and compare text after `\r\n` → `\n`.
- If a task cannot be done as written (a contradiction with the spec, a decision only the user can take), STOP with status `blocked` and the exact question.

**Order rationale.** The baselines come first, on unchanged code. The suffix `play` comes before the checks (their messages name it) and before the tour (its digit keys use it). The chunk `map-routes` comes before the brief, because `brief-tree.spec.ts` looks every docs id of a question up in a fresh index. The tour needs the suffix and the checks. The texts describe what exists by then. The evals come last: the case needs I6, the suffix and the checks. No group is parallel: almost every task edits an existing shared file, and the end-to-end specs each belong to the behaviour of their own group.

**Red until T022**: `packages/language/src/compiler/__tests__/origin.spec.ts` (its tour case) and `packages/cli/src/__tests__/mcp-brief-additions.spec.ts` (its tour baseline case) are red from T018 until T022 rewrites the two tour baselines. Both must pass **unchanged** at the end of Groups 2, 3 and 4: that proves those groups changed no compiled config.

**Corrections to the plan, found while writing the tasks (checked 2026-12-22)**

- The plan's amendments A-1 to A-7 are not in spec.md, and the compliance stage reads the FR / SC rows verbatim. T001 applies them.
- The snippets in `examples/eligian-tour/layout.html` are split into `<span>`s, so `grep` cannot find `on click "#card-`. The checks of SC-011 compare `textContent` (JSDOM), not the file text.
- `layout.html:557` quotes a second hub card (`on click "#card-ch3" navigate "Logic" at b4.start`); it changes with `:556`.
- `eligian smoke --determinism` is in no group gate of the workflow. T022 runs it itself on all examples.
- The ranking file (above) is in no task of the plan; phase 3 had to update it.

---

## Group 1 — Spec amendments and baselines

Sequential. No source code changes in this group.

### T001 Apply plan amendments A-1 to A-7 to spec.md

**Files**: `specs/061-routes/phase-4-docs-reach/spec.md` (only).

Apply the text of plan.md "Spec amendments required before tasks.md (gate)" to the rows it names:

1. **A-1** ("Click plays", SC-008, SC-010, SC-012, SC-013, SC-020; C-2). In "Click plays" the scenario becomes `{ "wait": 300 }`, `{ "snapshot": "hub" }`, the click or key, `{ "wait": 500 }`, `{ "snapshot": "chapter" }`, with the reason "so that the zero-length hub has ended and the presentation is stopped", and the list of users of the scenario gains SC-020. SC-013 gains: "the same scenario on the hub of P-1 without `play` fails with a position error". SC-010 gains: "before each card click the test waits until the hub's `playState` is no longer `playing`".
2. **A-2** (FR-040, FR-045, SC-013, SC-025; C-3). In both FRs "a timeline that has no timed events and no duration" becomes "a `raf` or `custom` timeline with no timed events, no duration and no `loop`", and both gain "The call must not stand in `on leave`, whose listeners live on in the next timeline." SC-013 and SC-025 each gain: 0 warnings with `loop`, 0 with a `video` hub, 0 in `on leave`.
3. **A-3** (FR-041, SC-014; C-4). FR-041 gains: "the `renderer` of `CanvasController` and the `anchor` of `PinnedLabelController` keep their own checks and codes, and are not reported a second time". SC-014 gains: `addController("CanvasController", 3)` gives 1 `renderer-not-literal` and 0 `parameter_type`; an anchor `3` gives 1 `invalid-pinned-label-anchor` and 0 `parameter_type`.
4. **A-4** (FR-018, SC-024; C-5). FR-018: "An addition section approved before this phase stays approved, also after the file's header has become `- tree: 3`." SC-024 gains: an unconfirmed main brief of an adopted presentation with an approved view section without I6; after an `answer` to the main brief the header says 3 and the section is still approved.
5. **A-5** (FR-036, SC-020; C-6). FR-036 gains: "the assertion kind `routes.declared` (parameter `names`) checks `config.routes`". SC-020 gains: a passing and a failing case of it in `mcp-evals-assert.spec.ts`.
6. **A-6** (FR-043, FR-045, SC-014, SC-025; C-8, C-9). FR-043 gains "a program that declares no route gets only `navigation-controller-without-routes`"; SC-014 gains the case (a menu, `data-route` in the layout, no route: 1 `navigation-controller-without-routes`, 0 `route-menu-unknown-route`). FR-045 says "absent, or the literal `false` or `null`", because the engine plays only on `true`; SC-025 gains: `null` gives 1.
7. **A-7** (FR-040, SC-013; C-16). FR-040 gains: "the text that adoption writes into the brief for an interaction (I2, V6) contains the suffix". SC-013 gains, in `mcp-brief-adopt.spec.ts`: a key and a click interaction with `play` read `navigate to route "intro" play`.
8. Under "## Review notes", one bullet per amendment: "Plan amendment A-<n> (C-<n>), 2026-12-22: <one line of what changed>".

Change no other FR / SC, and no threshold.

**Verify**: `grep -cE "Plan amendment A-[1-7]" specs/061-routes/phase-4-docs-reach/spec.md` prints 7; `grep -nE '"wait": 300|no .loop.|renderer-not-literal|tree: 3|routes.declared|declares no route gets only|literal .false. or .null.|intent|contains the suffix' specs/061-routes/phase-4-docs-reach/spec.md` shows each of the seven changes.

### T002 Baseline of the four starters (FR-016; SC-008 baseline)

**Files**: `packages/language/src/starters/__tests__/starters.spec.ts`; `packages/language/src/starters/__tests__/__snapshots__/starters.spec.ts.snap` (new, written by vitest).

**Test**: in `describe('project starters')` add `describe('baseline (spec 061 phase 4)')` with `it.each(STARTERS.map(s => s.name))('%s without routes', …)`: `expect(starterFiles(name, { title: 'Demo Talk' })).toMatchSnapshot()`. A comment above says: recorded at `095e9d5`, not updated in spec 061 phase 4. This is a baseline, so it is green at once (reg.); do it before any edit of `starters.ts`.

**Verify**: `pnpm -C packages/language exec vitest run src/starters/__tests__/starters.spec.ts` twice (the second run writes nothing); `git status --short -- packages/language/src/starters` shows only the spec and its snapshot.

### T003 Baseline of `navigate to route` without `play` (FR-040; SC-013 baseline)

**Files**: `packages/language/src/__tests__/navigate-to-route-play.spec.ts` (new); `packages/language/src/__tests__/__snapshots__/navigate-to-route-play.spec.ts.snap` (new, written by vitest).

**Test**: `describe('navigate to route … play (spec 061 phase 4)')`, `it('without play the compiled config equals the baseline')`. Compile a fixed program in memory with `compile` from `../compiler/pipeline.js` (as `packages/language/src/compiler/__tests__/route-navigation.spec.ts` does), pass the config through `normaliseIds` (exported, `packages/language/src/compiler/__tests__/config-baseline.ts:25`) and compare with `toMatchSnapshot()`. The program, kept as a constant for later tasks: two timelines, `Hub` with `route "hub" at 0s unlisted` and `on enter [ on click "#go" navigate to route "one"  on key "1" navigate to route "one" ]`, and `One` with `route "one" at 0s`, `route "two" at 2s`, `on enter [ on key "Escape" navigate to route "hub" ]` and an event `at 0s..4s`. Same comment as in T002.

**Verify**: `pnpm -C packages/language exec vitest run src/__tests__/navigate-to-route-play.spec.ts` twice; the snapshot contains `__route__one` and no `"play"`.

---

## Group 2 — The suffix `play`

Sequential.

### T004 Grammar and token pattern (FR-040; SC-013 parser half)

**Files**: `packages/language/src/eligian.langium`; `packages/language/src/eligian-token-builder.ts` (new); `packages/language/src/eligian-module.ts`; `packages/language/src/__tests__/navigate-to-route-play.spec.ts`; `packages/language/src/__tests__/navigate-to-route.spec.ts`; `packages/language/src/__tests__/navigate-to-route-completion.spec.ts`.

**Test first**, in `navigate-to-route-play.spec.ts`, `describe('parser')`:
- `it('reads the suffix')`: `on click "#a" navigate to route "a" play` gives an `InteractionStatement` with `routeName` `a` and `play === true`; without the suffix `play === false`.
- `it.each` "`play()` stays a call": in a timeline's `on enter`, in an action body and inside `if (true) { … }`, `navigate to route "a"` followed on the next line by `play()`, by `play("b", 3)`, by `play /* c */ ()`, by `play // c` + newline + `()`, each parses with 0 lexer and 0 parser errors, `play === false`, and the next statement is an operation call named `play`. The same with the suffix: `navigate to route "a" play` + newline + `play()` gives `play === true` and the call.
- `it.each` "`play` in other places" (reg.): `on click "#a" play`, `on play "#v" play`, `run play()`, `playful()`, `action play() [ … ]`.
- `it('a long comment after play does not hang the lexer')`: the verb `play` and the suffix, each followed by a line of 80 slashes, and by 50 lines of `/* a */ /* b */`: 0 errors, each parse under 1000 ms (`performance.now()`).

**Implement** (module 1):
- `eligian.langium:557`: `verb='navigate' 'to' 'route' routeName=STRING (play?='play')?`; the comment above the rule describes the suffix. Then `pnpm langium:generate`.
- New `eligian-token-builder.ts`, exactly the code of plan.md module 1: `class EligianTokenBuilder extends DefaultTokenBuilder` with `protected override buildKeywordPattern(…)` that returns `/play(?!(?:\s|\/\/[^\n\r]*[\n\r]|\/\*(?:[^*]|\*(?!\/))*\*\/)*\()/` for the keyword `play` and `super.buildKeywordPattern(…)` otherwise. Keep its comment: a looser pattern backtracks exponentially, and the lexer is synchronous.
- `eligian-module.ts:91-93`, in `parser`: `TokenBuilder: () => new EligianTokenBuilder()`.
- `navigate-to-route.spec.ts` and `navigate-to-route-completion.spec.ts` stay unchanged (reg.); listed so the gate runs them.

**Verify**: `pnpm langium:generate`; `pnpm typecheck`; `pnpm -C packages/language exec vitest run src/__tests__/navigate-to-route-play.spec.ts src/__tests__/navigate-to-route.spec.ts src/__tests__/navigate-to-route-completion.spec.ts`; `pnpm run check:examples` after `pnpm -C packages/language build && pnpm -C packages/cli build`.

### T005 The compiler and the export of the prefix (FR-040, FR-031 prerequisite; SC-013)

**Files**: `packages/language/src/compiler/transformers/navigate-operations.ts`; `packages/language/src/compiler/ast-transformer.ts`; `packages/language/src/compiler/transformers/operation-transformer.ts`; `packages/language/src/mcp.ts`; `packages/language/src/__tests__/mcp-entry.spec.ts`; `packages/language/src/__tests__/navigate-to-route-play.spec.ts`; `packages/language/src/compiler/__tests__/route-navigation.spec.ts`; `packages/language/src/compiler/__tests__/eligian-map.spec.ts`; `packages/language/src/compiler/__tests__/origin.spec.ts`.

**Test first**:
- `navigate-to-route-play.spec.ts`, `describe('compiler')`:
  - `it('play compiles to play: true')`: the action that the listener runs has one `navigateToRoute` with `operationData` equal to `{ routeName: 'one', play: true }`; without the suffix it equals `{ routeName: 'one' }`.
  - `it('each route and form has an action of its own')`: a program with the routes `a` and `a-play`, each used with and without `play`, twice: exactly 4 actions whose name starts with `__route__`, 4 distinct names, and for the two of the suffix form the part after `__route__` does not match `/^[A-Za-z0-9][A-Za-z0-9._~-]*$/`.
- `mcp-entry.spec.ts` "exports exactly the list" (`:22`): add `'ROUTE_ACTION_PREFIX'` at its sorted place.
- `route-navigation.spec.ts`, `eligian-map.spec.ts`, `origin.spec.ts` stay unchanged (reg.).

**Implement** (module 2):
- `navigate-operations.ts:195`: `routeActionName(routeName: string, play = false)` returns `` `${ROUTE_ACTION_PREFIX}${routeName}${play ? ':play' : ''}` ``, with the comment that a route name cannot contain `:`. `buildRouteAction(routeName, sourceLocation, play = false)` (`:351`): operation data `play ? { routeName, play: true } : { routeName }`.
- Pass `interaction.play` at both call sites: `ast-transformer.ts:223-229` (removes duplicates by name) and `operation-transformer.ts:415-421`.
- `mcp.ts`: export `ROUTE_ACTION_PREFIX` from `./compiler/constants.js`, in the file's path order.

**Verify**: `pnpm -C packages/language exec vitest run src/__tests__/navigate-to-route-play.spec.ts src/__tests__/mcp-entry.spec.ts src/compiler/__tests__/route-navigation.spec.ts src/compiler/__tests__/eligian-map.spec.ts src/compiler/__tests__/origin.spec.ts`; `pnpm effect:check:language` 0 / 0. The baseline case of T003 is green without `-u`.

### T006 Hover, completion, formatting and highlighting (FR-040; SC-013 IDE half)

**Files**: `packages/language/src/eligian-hover-provider.ts`; `packages/language/src/hover/route-hover.ts`; `packages/language/src/__tests__/navigate-to-route-play.spec.ts`; `packages/language/src/__tests__/textmate-grammar.spec.ts`; `packages/language/src/__tests__/hover-provider.spec.ts`; `packages/language/src/eligian-completion-provider.ts` (only when the completion case stays red).

**Test first**:
- `navigate-to-route-play.spec.ts`, `describe('editor')`:
  - `it('hover on the suffix')`: the hover on `play` in `navigate to route "a" play` returns text that contains `play state`; the hover on the verb `play` of `on click "#a" play` is what it was before (reg.).
  - `it('completion after the route name offers play')`: the labels at the end of `navigate to route "a" ` contain `play` (helper pattern: `navigate-to-route-completion.spec.ts`).
  - `it('the formatter')`: `navigate to route "a"   play` becomes `navigate to route "a" play`; formatting its own output changes nothing (pattern: `packages/language/src/lsp/__tests__/formatter.spec.ts`).
- `textmate-grammar.spec.ts`: next to the existing `navigate to route` cases, `play` after the route name has a keyword scope, and `play(` on the next line has the scope of a call.

**Implement** (module 3): in block 2.4c (`eligian-hover-provider.ts:212-219`), when the leaf is `GrammarUtils.findNodeForProperty(node.$cstNode, 'play')` of an `InteractionStatement` with a `routeName`, return a new `buildRoutePlayHover()` from `hover/route-hover.ts`: it plays from the route, whatever the play state is; without it a stopped presentation stays stopped. The formatter and the TextMate grammar already know `play` as a spaced keyword and exclude a following `(`: tests only. Touch the completion provider only when its keyword filter hides `play`.

**Verify**: `pnpm -C packages/language exec vitest run src/__tests__/navigate-to-route-play.spec.ts src/__tests__/textmate-grammar.spec.ts src/__tests__/hover-provider.spec.ts`.

### T007 The suffix in the brief's adopted text and on the real engine (FR-040, A-1, A-7; SC-013 CLI half)

**Files**: `packages/cli/src/mcp/brief/adopt.ts`; `packages/cli/src/__tests__/mcp-brief-adopt.spec.ts`; `packages/cli/src/__tests__/routes-cli.spec.ts`; `packages/cli/src/__tests__/mcp-brief-additions.spec.ts`.

**Test first**:
- `mcp-brief-adopt.spec.ts`, the case `a route key interaction reads as navigate to route` (`:190`): give its program a second key and a click, both `navigate to route "intro" play`. The I2 facts contain an action `navigate to route "intro" play` next to the plain one, and the V6 text of the view contains `navigate to route "intro" play`.
- `routes-cli.spec.ts`, `describe('navigate to route … play from an ended hub (spec 061 phase 4)')`: write the hub of P-1 to a temp directory (`Hub` with `route "hub" at 0s unlisted`, only `on enter` / `on leave`, `on click "#go" navigate to route "one" play`; `One` with `route "one" at 0s` and an event `at 0s..4s`; its own `layout.html` and `styles.css`) and the "click plays" scenario: steps `{ "wait": 300 }`, `{ "snapshot": "hub" }`, `{ "click": "#go" }`, `{ "wait": 500 }`, `{ "snapshot": "chapter" }`; assertions `{ "after": "hub", "position": 0 }`, `{ "after": "chapter", "timeline": "One", "position": { "greaterThan": "hub" } }`.
  - `it('with play the chapter plays')`: exit 0, 0 problems.
  - `it('without play the scenario fails with a position error')`: the same files without the suffix: exit 1 and a problem whose message contains `position`.
  The file's `cli()` helper (`:27`) demands exit 0; add a second helper that returns the status.
- `mcp-brief-additions.spec.ts` stays unchanged (reg.).

**Implement**: `adopt.ts:131` (`actionOf`): `` navigate to route ${quoted(s.routeName)}${s.play ? ' play' : ''} ``.

**Verify**: `pnpm -C packages/language build && pnpm -C packages/cli build`; `pnpm -C packages/cli exec vitest run src/__tests__/mcp-brief-adopt.spec.ts src/__tests__/routes-cli.spec.ts src/__tests__/mcp-brief-additions.spec.ts`; `pnpm effect:check:cli` 0 / 0.

---

## Group 3 — Checks of the route menu, and the chunk

Sequential. `validators/route-validator.ts`, `validators/codes.ts` and `mcp-knowledge.spec.ts` are shared.

### T008 The warning `route-navigation-stays-stopped` (FR-040, FR-045, FR-044, A-2, A-6; SC-013, SC-025)

**Files**: `packages/language/src/validators/route-validator.ts`; `packages/language/src/validators/codes.ts`; `packages/language/src/eligian-validator.ts`; `packages/language/src/__tests__/navigate-to-route-play.spec.ts`; `packages/language/src/__tests__/diagnostic-code-registry.spec.ts`; `packages/language/src/__tests__/navigation-controller-routes.spec.ts`; `packages/cli/src/mcp/knowledge/curriculum/diagnostics/route-navigation-stays-stopped.md` (new); `packages/cli/src/__tests__/mcp-knowledge.spec.ts`.

**Test first**, in `navigate-to-route-play.spec.ts`, counting only this code:
- `describe('route-navigation-stays-stopped: the verb')`. The hub of P-1 (`raf`, only `on enter` / `on leave`, `on click "#go" navigate to route "one"`; `one` on a timeline with a timed event): exactly 1 warning on the statement, whose message contains `navigate to route "one" play`. Also 1 inside `with "#x" { … }` and inside `if (…) { … }` of the hub's `on enter`. 0 for each of: the suffix `play`; a timed event in the hub; `duration 5s` on the hub; `loop`; a `video` hub (`using video from "./a.mp4"`); the verb in `on leave`; `navigate to route "hub"` from the chapter; a target timeline without timed events; an unknown route name; the verb in an action that `on enter` calls.
- `describe('route-navigation-stays-stopped: the menu')`. The same hub with `with "#cards" { addController("NavigationController") }`: exactly 1 warning on the call, whose message contains `addController("NavigationController", true)`; with `false` 1, with `null` 1. 0 for each of: `true`; `$globaldata.x`; a constant `@flag`; a timed event in the hub; `loop`; a `video` hub; `on leave`; no route on a timeline with timed events; the call in an action that `on enter` calls, and in a library action.
- `diagnostic-code-registry.spec.ts`: whatever list it pins gets the code. `navigation-controller-routes.spec.ts` stays unchanged (reg.: its timeline has a timed event).
- `mcp-knowledge.spec.ts` "no code lacks an overlay" is red until the page exists.

**Implement** (module 4):
- `stoppedHubOf(node: AstNode): Timeline | undefined` in `route-validator.ts`: `AstUtils.getContainerOfType(node, isTimeline)`, returned only when `events.length === 0`, no `duration`, no `loop`, `mapProviderToTimelineType(provider)` (`compiler/transformers/config-builder.ts:580`) is `'animation'`, and no `TimelineLifecycle` container with `kind === 'leave'`. An action has no timeline container, so calls inside actions and libraries give nothing.
- `checkStoppedNavigation(interaction, accept)`: `routeName` set, `play` false, the route found in `programRoutes(program)` (`compiler/transformers/route-times.ts:31`), its timeline has timed events. Message: `This timeline ends at once, so '<route>' stays stopped at its start: navigate to route keeps the play state. Add the suffix play: navigate to route "<route>" play`.
- In `checkNavigationController` (`:198`), after the no-routes branch: `args[1]` absent, `false` or `null`, and some route on a timeline with timed events. Message: `This timeline ends at once, so a chapter opened from this menu stays stopped at its start. Set play to true: addController("NavigationController", true)`.
- `eligian-validator.ts:301`: `InteractionStatement: [v.route.checkRouteReference, v.route.checkStoppedNavigation]`.
- `codes.ts:170-180`: `'route-navigation-stays-stopped'` as `'validator'` under a comment "spec 061 phase 4".
- The page: frontmatter `code: route-navigation-stays-stopped`, then `**Cause:** … **Fix:** …` in at most 120 words, for both the verb and the menu.

**Verify**: `pnpm -C packages/language exec vitest run src/__tests__/navigate-to-route-play.spec.ts src/__tests__/diagnostic-code-registry.spec.ts src/__tests__/navigation-controller-routes.spec.ts`; `pnpm -C packages/language build`; `pnpm -C packages/cli exec vitest run src/__tests__/mcp-knowledge.spec.ts`; `pnpm -C packages/cli build && pnpm run check:examples` with 0 warnings.

### T009 Literal arguments of `addController` get a type check (FR-041, A-3; SC-014)

**Files**: `packages/language/src/compiler/operations/host-operations.ts`; `packages/language/src/validators/operation-call/parameter-validator.ts`; `packages/language/src/__tests__/controller-argument-types.spec.ts` (new); `packages/language/src/compiler/operations/__tests__/parameter-types.spec.ts`.

**Test first**, in `controller-argument-types.spec.ts` (`createTestContext()` in `beforeAll`, `setupCSSRegistry()` in `beforeEach`), `describe('addController argument types (spec 061 phase 4)')`:
- the call of P-2, `addController("NavigationController", "yes", 3, "nope")`: exactly 2 `parameter_type` errors, one with the range of `"yes"` and one with the range of `3` (this checks the reported index).
- 0 for `true`; for an `html` import (`@item`) as `itemTemplate`; for `$globaldata.x` as `play`; for `null`.
- `addController("MutationObserverController", "yes")`: 1.
- host controllers: `controller Confetti(count: number)`: `"three"` gives 1, `3` gives 0. `controller Confetti(count)`: `3` and `"three"` give 0.
- A-3: `addController("CanvasController", 3)` gives 1 `renderer-not-literal` and 0 `parameter_type`; a `PinnedLabelController` anchor `3` gives 1 `invalid-pinned-label-anchor` and 0 `parameter_type`.
- an unknown controller, and too many arguments, give no `parameter_type` (reg.).
`parameter-types.spec.ts` stays unchanged (reg.).

**Implement** (module 5):
- `controllerSignature(name: string, context: AstNode | undefined): OperationSignature | undefined` next to `controllerMetadata` (`host-operations.ts:149`). An Eligius controller: each parameter's `type` string split on `|`; a list of `{ value }` passed on. A host controller: `hostSignature(findHostController(name, context))` (`:80`, `:106`), not `controllerMetadata`, which keeps only the first type of an untyped parameter (`:163`). An Eligius name wins.
- `ParameterValidator.checkParameterTypes`, which returns early for `addController` today: with a literal `args[0]` and a signature, `validateParameterTypes(signature, operation.args.slice(1))` (`compiler/operations/validation/parameter-types.ts:184`), reported as for operations with `index: error.parameterIndex + 1`. Skip the arguments of a small constant next to the check, `{ CanvasController: 'renderer', PinnedLabelController: 'anchor' }`.

**Verify**: `pnpm -C packages/language exec vitest run src/__tests__/controller-argument-types.spec.ts src/compiler/operations/__tests__/parameter-types.spec.ts`; `pnpm effect:check:language` 0 / 0; `pnpm -C packages/language build && pnpm -C packages/cli build && pnpm run check:examples`.

### T010 Class names in controller arguments (FR-042; SC-014)

**Files**: `packages/language/src/css/parameter-roles.ts`; `packages/language/src/css/context-detection.ts`; `packages/language/src/validators/operation-call/css-parameter-validator.ts`; `packages/language/src/__tests__/controller-argument-types.spec.ts`; `packages/language/src/__tests__/css-ide-features/context-detection.spec.ts`; `packages/language/src/__tests__/controller-completion.spec.ts`.

**Test first**, in `controller-argument-types.spec.ts`, `describe('currentClass (spec 061 phase 4)')`, with CSS that has `.active` and `.done`:
- `addController("NavigationController", true, null, "nope")`: 1 `unknown_css_class` on `"nope"`; `"activ"` gives 1 whose message suggests `active`; `"active"` gives 0.
- P-2 in total: 2 `parameter_type` and 1 `unknown_css_class`.
- completion inside the string of the `currentClass` argument lists `active` and `done`; inside the string of `itemTemplate` it lists neither.
- an action `action menu(cls: string) [ selectElement("#x") addController("NavigationController", true, null, cls) ]` called with `menu("nope")`: 1 `unknown_css_class` at the call (C-12, the existing rule of spec 056).
`context-detection.spec.ts` and `controller-completion.spec.ts` stay unchanged (reg.).

**Implement** (module 5, "Class names"):
- `parameter-roles.ts:31`: the private `operationParameterRole(name, index, context)` becomes `operationParameterRole(call: OperationCall, index: number)`; for `addController` with a literal name and `index > 0` it reads `controllerSignature(…)?.parameters[index - 1]`. Its callers `argumentRole` (`:50`) and `parameterRoles` pass the call.
- `css-parameter-validator.ts:71` (`checkClassNameParameter`): for `addController` the indices are those with `argumentRole(operation, i) === 'className'`. Message, code and the registration of the CSS imports do not change.
- `css/context-detection.ts` (`detectCompletionContext`): `addController` takes the branch of an action call (`argumentRole(call, argumentIndexAt(call, offset))`).

**Verify**: `pnpm -C packages/language exec vitest run src/__tests__/controller-argument-types.spec.ts src/__tests__/css-ide-features src/__tests__/controller-completion.spec.ts`; `pnpm -C packages/language build && pnpm -C packages/cli build && pnpm run check:examples`.

### T011 The warning `route-menu-unknown-route` (FR-043, FR-044, A-6; SC-014)

**Files**: `packages/language/src/html/layout-elements.ts`; `packages/language/src/validators/route-references.ts`; `packages/language/src/validators/route-validator.ts`; `packages/language/src/validators/codes.ts`; `packages/language/src/__tests__/route-menu.spec.ts` (new); `packages/language/src/__tests__/diagnostic-code-registry.spec.ts`; `packages/cli/src/mcp/knowledge/curriculum/diagnostics/route-menu-unknown-route.md` (new); `packages/cli/src/__tests__/check-routes.spec.ts`; `packages/cli/src/__tests__/__fixtures__/route-checks/menu/{main,other}.eligian`, `layout.html`, `styles.css` (new); `packages/cli/src/__tests__/mcp-knowledge.spec.ts`.

**Test first**:
- `route-menu.spec.ts`, `describe('route-menu-unknown-route (spec 061 phase 4)')`. The layout goes through the HTML registry: `HTMLRegistry.registerImports(documentUri, layoutUri)` and `updateHTMLFile(layoutUri, { content, errors: [] })`, with `documentUri` as the validator reads it, `program.$document.uri.toString()`. Without `registerImports` the check reads the file on disk.
  - routes `hub` and `one`, `data-route="tow"`: exactly 1 warning on the `addController` call; the message contains `tow`, `'hub'` and `'one'`.
  - `data-route="chapter-on"` with a route `chapter-one`: the message suggests `chapter-one`.
  - 0 for the name of an `unlisted` route; for a layout with an unknown `data-route` and no `NavigationController`; without a layout import; inside a library.
  - `data-route=" one"` gives 1 (compared as written, like the engine); the same unknown name on two elements gives 1.
  - no route at all (A-6): 1 `navigation-controller-without-routes`, 0 `route-menu-unknown-route`.
  - the edited layout: validate with the wrong name (1), `updateHTMLFile` with the right one, validate again in the same instance (0).
- `check-routes.spec.ts`, `describe('eligian check: the route menu (phase 4)')`, with the fixture directory `route-checks/menu/` (two programs that import one `layout.html`; only `main.eligian` declares the route `extra` that the layout names): one `check --format json` over both files gives exactly 1 `route-menu-unknown-route`, in `other.eligian`, and the same with the files in the other order. Also the program of P-2 as a temp file: 2 `parameter_type`, 1 `unknown_css_class`, 1 `route-menu-unknown-route` that names `tow`, `hub` and `one`.
- `mcp-knowledge.spec.ts` "no code lacks an overlay" is red until the page exists.

**Implement** (module 6):
- `LayoutElements` (`layout-elements.ts:13`) gets `readonly routeNames: ReadonlySet<string>`, filled in `onopentag` from `attributes['data-route']` as written, no trim. `scanLayoutElements(html)` keeps its signature. The scan stays cached by its text and holds only what the text says.
- `route-references.ts`: `unknownMenuRouteMessage(name: string, routes: readonly string[]): string` → `The layout has data-route="tow", which names no route of this program, so the menu fails at runtime. Known routes: 'hub', 'one'.`, plus the did-you-mean of `unknownRouteMessage` (`:133`) when `findSimilar` finds one.
- In `checkNavigationController`, only when the program has routes: `layoutElementsOf(services, program, documentUri)` (`css/selector-sources.ts:38`); one warning per unknown name, on the call; no layout gives nothing.
- `codes.ts`: `'route-menu-unknown-route'` as `'validator'`. The page as in T008 (at most 120 words).

**Verify**: `pnpm -C packages/language exec vitest run src/__tests__/route-menu.spec.ts src/__tests__/diagnostic-code-registry.spec.ts`; `pnpm -C packages/language build && pnpm -C packages/cli build`; `pnpm -C packages/cli exec vitest run src/__tests__/check-routes.spec.ts src/__tests__/mcp-knowledge.spec.ts`. If the ranking case is red, see "The code ranking" above.

### T012 The chunk `map-routes` (FR-010, FR-003, FR-033; SC-004, SC-005, SC-021 chunk half)

**Files**: `packages/cli/src/mcp/knowledge/curriculum/map-routes.md` (new); `packages/cli/src/__tests__/mcp-knowledge.spec.ts`; `packages/cli/src/__tests__/mcp-docs.spec.ts`; `packages/cli/src/__tests__/__snapshots__/probes/map-routes-1.json.snap` (new, written by vitest; one per probe); `packages/cli/src/__tests__/routes-authoring-rule.spec.ts` (new); `packages/cli/src/__tests__/mcp-solutions-1.spec.ts`; `packages/cli/src/__tests__/mcp-solutions-2.spec.ts`; `packages/cli/src/__tests__/mcp-solutions-3.spec.ts`; `packages/cli/src/__tests__/init.spec.ts`; `packages/cli/scripts/diagnostic-code-ranking.json` (only when its test is red).

**Test first**:
- `mcp-knowledge.spec.ts`: `'map-routes': 'mapping'` in `FR_039_CHUNKS` (`:523`) under a comment "Spec 061 phase 4"; `mapping: 15` → 16 (`:698`); `expect(mapChunks).toHaveLength(16)` → 17 (`:791`). New `it('map-routes says how links, history and the menu behave (spec 061 phase 4)')` on the body: contains `on enter`, `open range`, `route-navigation-stays-stopped`, `history entry`; one sentence with `navigate "<timeline>"` and `replaces`; one sentence with `playback` and `history`; `timelines` in the same paragraph as `data-route`; a line that matches `/navigate to route "[^"]+" play$/`; one sentence with both `Back` and `stopped`; 300 to 1500 words; a card of at most 120 words and 150 characters. The index case (at most 12,000 characters) stays as it is.
- `mcp-docs.spec.ts`, next to `canvas chunks by query` (`:241`): `describe('route chunk by query (spec 061 phase 4)')`: `searchIndex(knowledge, query, 8)` has `map-routes` in the first 3 hits for `deep link`, `navigate to route` and `browser back button`.
- `routes-authoring-rule.spec.ts`: `requireFreshBundle()`; a helper that takes, from a Markdown text, the `eligian` block after the line that starts with `Wrong:` and the one after `Right:`, writes each to a temp project with a `layout.html` and `styles.css` that define the ids and classes it uses, and spawns the real entry in it. `describe.each` over the documents, for now only `map-routes`: `check --format json` gives 0 errors and 0 warnings and plain `smoke` exits 0 for both; `smoke main.eligian --determinism --format json` exits 0 for the right one; for the wrong one it exits 1 with a `position-nondeterministic` problem at the time of its route, whose message contains `after the route path`.

**Implement** (module 11): frontmatter `id: map-routes`, `title: "Routes and deep links"`, `kind: mapping`, `use_cases` (among them "deep link", "navigate to route", "browser back button", "link to a chapter"), `see: runtime-engine-lifecycle, map-events-and-interactions, map-controllers`, card of at most 150 characters. Format: `map-frame-parameters.md`. Sections:
1. Declare: `route "<name>" at <time>` with `label`, `label key`, `unlisted`; the first route is the home route; the compiled `routes`.
2. Navigate: the verb, its suffix `play`, `navigateToRoute`; the play state; the warning `route-navigation-stays-stopped`.
3. The menu: `NavigationController` rendered, and `data-route` markup with `play`.
4. URL and history: `#/<name>`; only user navigation pushes a history entry; `navigate "<timeline>"` replaces it; playback adds none; Back to a chapter from an ended hub leaves it stopped at its start; give the chapter `on key "space" toggle`.
5. What a deep link shows: only actions that cover the position, open ranges and `on enter`. "Wrong: …" and "Right: …" introduce the two complete programs of P-9 (spec.md): a hub, then a timeline with `at 0s..2s [ selectElement("#title") addClass("in") ] []`, `in` removed in `on leave`, and a route at `4s`; the right one uses `at 0s.. [ … ] [ removeClass("in") ]`. `eligian smoke --determinism` finds the wrong one.
6. Smoke: a run with `timelines` (`--timeline`) leaves out the routes of the other timelines, so a layout whose `data-route` names one of them fails; name every timeline of the menu.
At least one ` ```eligian probe ` block against `curriculum/probe-assets/` (ids `stage`, `title`, `box`, `panel`, `next`; classes `view`, `item`, `visible`, `highlight`, `active`).

**Verify**: `pnpm -C packages/cli generate:knowledge` exits 0; `pnpm -C packages/cli build`; `pnpm -C packages/cli exec vitest run src/__tests__/mcp-knowledge.spec.ts src/__tests__/mcp-docs.spec.ts src/__tests__/routes-authoring-rule.spec.ts`. FR-044, no new finding on existing programs: `pnpm -C packages/cli exec vitest run src/__tests__/mcp-solutions-1.spec.ts src/__tests__/mcp-solutions-2.spec.ts src/__tests__/mcp-solutions-3.spec.ts src/__tests__/init.spec.ts` and `pnpm run check:examples`, all unchanged and green.

---

## Group 4 — Brief and starter

Sequential. The persona fixtures, `brief-gate.spec.ts` and `mcp-brief-adopt.spec.ts` are shared.

### T013 Question I6 and tree version 3 (FR-014, FR-015; SC-007)

**Files**: `packages/cli/src/mcp/brief/tree.ts`; `packages/cli/src/__tests__/brief-tree.spec.ts`; `packages/cli/src/__tests__/brief-engine.spec.ts`; `packages/cli/src/__tests__/brief-values.spec.ts`; `packages/cli/src/__tests__/brief-file.spec.ts`; `packages/cli/src/__tests__/brief-tool.spec.ts`; `packages/cli/src/__tests__/brief-signoff.spec.ts`; `packages/cli/src/__tests__/brief-tool-tree-version.spec.ts`; `packages/cli/src/__tests__/brief-tree-version-3.spec.ts` (new); `packages/cli/src/__tests__/mcp-brief-interview.spec.ts`; `packages/cli/src/__tests__/mcp-brief-adopt.spec.ts`; `packages/cli/src/__tests__/evals-interview.spec.ts`; `packages/cli/src/__tests__/mcp-solutions-brief.spec.ts`; `packages/cli/src/__tests__/eval-cases.spec.ts`; `packages/cli/src/__tests__/mcp-knowledge.spec.ts`; `packages/cli/src/__tests__/__fixtures__/mcp/brief/personas/detailed.json`; `packages/cli/src/__tests__/__fixtures__/mcp/brief/personas/vague.json`; `evals/mcp/personas/detailed.json`; `evals/mcp/personas/vague.json`; `evals/mcp/cases/audio-lyrics/brief.md`; `evals/mcp/cases/keyboard-deck/brief.md`; `evals/mcp/cases/port-from-json/brief.md`; `evals/mcp/cases/three-chapters/brief.md`; `evals/mcp/cases/video-subtitles/brief.md`.

**Test first**:
- `brief-tree.spec.ts`: 65 questions and the sizes `[5,5,8,6,6,8,5,6,4,5,4,3]` (`:149-162`); `TREE_VERSION` 3; `since` (`:237`): H4 = 2, I6 = 3, every other 1; the reads map (`:290`) gets `I6: ['S2']`; a SHAPES row for I6, `yes-no` (`:109`); "all 64" → 65 (`:335`); the RULE_CASES list for more than one view (`:384`) gets I6; `ruled.size` 25 → 26 (`:473`); the DOCS table (`:519`): `question('I3').docs` and `question('I6').docs` contain `map-routes`.
- `brief-engine.spec.ts` (`:245-253`): waiting 50 → 51, total 64 → 65; the rows at `:270` get I6. (reg.) a confirmed brief with `- tree: 1`, and one with `- tree: 2`, stay confirmed.
- `brief-values.spec.ts`: a canonical row for I6 in `CANONICAL` (`:96`).
- `mcp-brief-interview.spec.ts` (`:211-240`): `detailed` has 72 instances, `I: 5`. `evals-interview.spec.ts`: KEY_COUNTS (`:102`) detailed 72, vague 51, terse 40; the measured list (`:747`) gets I6 where the fixpoint puts it (after I4); its two-view answers get `{ id: 'I6', value: false }`. The only rejection of the three personas is still the planned S3 of `vague`.
- The two-view answer tables of `brief-tool.spec.ts` (`:103`) and `brief-signoff.spec.ts` (`:126`), and `fixedValue` of `mcp-brief-adopt.spec.ts` (`:546`), get `I6: false`.
- `brief-tool-tree-version.spec.ts` mocks a tree of version 2: it moves to version 3 (`TREE_VERSION: 3`, its question `since: 3`, `- tree: 3`; the old file stays `- tree: 1`), and its header comment and test names follow.
- `brief-tree-version-3.spec.ts`: the tree is not mocked; `startInMemoryServer` (`mcp-test-client.ts`) with docs `__fixtures__/mcp/docs-mini`. `it('an unconfirmed version-2 brief is asked I6 and records version 3')`: a `BRIEF.md` with two views, all else answered, `- tree: 2`: `status` has `I6` in its round and leaves the file as it is; the next `answer` writes `- tree: 3`.
- `mcp-knowledge.spec.ts` (`:460`): 64 → 65 brief questions.

**Implement** (module 7, first half): `TREE_VERSION = 3` (`tree.ts:9`); the comment "64" (`:868`) becomes 65; I3's `docs` gain `map-routes`; after I5 the question I6 as plan.md module 7 has it (title "Does each view get a link of its own, a URL that opens the presentation there?", `YES_NO`, `needs` and `reads` `['S2']`, `moreThanOneView`, `since: 3`). The engine does not change.

**Fixtures**, I6 = no: in the five `brief.md` files a section `### I6: <title>` after I5, or after I4 where there is no I5 (`keyboard-deck`, `port-from-json`), in the file's own form (`- by: delegated`, `- round: <n of I4>`, `no`; their `- tree: 1` line stays). The round of I4, not of I5: I6 depends on S2 (round 3), and the round of I5 (2) would make the answer stale; in `evals/mcp/personas/{detailed,vague}.json` an `"I6"` entry after `"I4"` or `"I5"` with `"mode": "states"`; in the `__fixtures__` persona sheets the same value without `mode`. `evals-interview.spec.ts` requires equal keys and values in both sets.

**Verify**: `pnpm -C packages/cli build`; `pnpm -C packages/cli exec vitest run src/__tests__/brief-tree.spec.ts src/__tests__/brief-engine.spec.ts src/__tests__/brief-values.spec.ts src/__tests__/brief-file.spec.ts src/__tests__/brief-tool.spec.ts src/__tests__/brief-signoff.spec.ts src/__tests__/brief-tool-tree-version.spec.ts src/__tests__/brief-tree-version-3.spec.ts src/__tests__/mcp-brief-interview.spec.ts src/__tests__/mcp-brief-adopt.spec.ts src/__tests__/evals-interview.spec.ts src/__tests__/mcp-solutions-brief.spec.ts src/__tests__/eval-cases.spec.ts src/__tests__/mcp-knowledge.spec.ts`. A changed expectation must follow from I6 alone.

### T014 I6 for an added view, and approvals that survive (FR-018, A-4; SC-024)

**Files**: `packages/cli/src/mcp/brief/scoped.ts`; `packages/cli/src/mcp/brief/gate.ts`; `packages/cli/src/mcp/tools/brief.ts`; `packages/cli/src/__tests__/brief-scoped.spec.ts`; `packages/cli/src/__tests__/brief-gate.spec.ts`; `packages/cli/src/__tests__/brief-tree-version-3.spec.ts`; `packages/cli/src/__tests__/mcp-brief-additions.spec.ts`; `packages/cli/src/__tests__/mcp-brief-refusals.spec.ts`.

**Test first**:
- `brief-scoped.spec.ts`: the view scope's id list (`:230`) gets I6 after I4; next to the I4 case (`:328`): I6 is absent with one view and present when the addition makes two; the language and host-module scopes have no I6 (`:416`, `:469`).
- `mcp-brief-additions.spec.ts`: `outroValues` (`:231`) gets `I6: false`.
- `brief-tree-version-3.spec.ts`, `describe('view additions')`, through `eligian_brief` with the real tree, on a `BRIEF.md` with `- tree: 2` and an addition section for a view without I6:
  - the section unconfirmed: I6 in the round of `status` with `scope: { addition: 'view', name }`;
  - the section confirmed, not approved: I6 is open again;
  - the section approved (signed in the test with the engine's `confirm` and `approve` over its tree-2 evaluation and the server's key): `status` replies `state: approved` with an empty round, and `eligian_check` on a program with that view runs;
  - the approved section in an adopted presentation whose main brief is unconfirmed: after an `answer` to the main brief the header is `- tree: 3`, and both checks of the previous point still hold.

**Implement** (module 7, second half):
- `scoped.ts`: `'I6'` after `'I4'` in `SCOPE_IDS.view`; `scopedTree` filters it with I4 (`viewsWith(scope.name, context) > 1`); `overrides` gives it `{ appliesWhen: ALWAYS, when: 'always' }`; the header comment follows.
- `gate.ts`: `sectionTreeVersion(kind, tree, section, facts): number`, with the doc comment of plan.md module 7. Language and host-module: `section.treeVersion`. View: with an approval and `evaluate(tree, { ...section, treeVersion: Math.min(section.treeVersion, 2) }, facts).state === 'approved'`, that version; else `TREE_VERSION`. `evaluateAddition` (`:350`) uses it with the scoped facts it builds, which carry the signer.
- `tools/brief.ts`: `additionFrame` (`:1546`) gets a parameter `signer: Signer | undefined`, in scope at its call (`:1845`, from `:1794`), and takes its tree version from `sectionTreeVersion(scope.addition, tree, state, factsOf(signer))`, with `factsOf` as the local form of today's `facts` closure. `Frame.facts` stays that function.

**Verify**: `pnpm -C packages/cli exec vitest run src/__tests__/brief-scoped.spec.ts src/__tests__/brief-gate.spec.ts src/__tests__/brief-tree-version-3.spec.ts src/__tests__/mcp-brief-additions.spec.ts src/__tests__/mcp-brief-refusals.spec.ts`; `pnpm effect:check:cli` 0 / 0.

### T015 The routed `chapters` starter (FR-016; SC-008)

**Files**: `packages/language/src/starters/starters.ts`; `packages/language/src/starters/__tests__/starters.spec.ts`; `packages/cli/src/init.ts`; `packages/cli/src/__tests__/init.spec.ts`.

**Test first**:
- `starters.spec.ts`: `it.each(['blank', 'video', 'library'])('%s ignores routes')`: `starterFiles(name, { title: 'Demo Talk', routes: true })` equals `starterFiles(name, { title: 'Demo Talk' })` (whose value the baseline of T002 pins). `describe('chapters with routes')`: only `main.eligian` and `layout.html` differ from the plain starter; each of the two chapter timelines has `on key "space" toggle`; the hub has one `addController("NavigationController", true)` and no `on click`.
- `init.spec.ts`, `describe('the routed chapters starter (spec 061 phase 4)')`, with `runInit(…, { template: 'chapters', routes: true, … })` in a temp directory: check gives 0 errors and 0 warnings; `fmt --check` exits 0; the real entry's `smoke main.eligian --determinism` exits 0; `config.routes` has the names `hub`, `chapter-1`, `chapter-2` in that order, `hub` with `menu: false`; the "click plays" scenario (T007) on `#card-1` ends on `Chapter 1` with 0 problems.

**Implement** (module 8, language half):
- `StarterOptions` (`starters.ts:23`) gets `readonly routes?: boolean` with a doc comment; `starterFiles` calls `chapters(title, options.routes ?? false)`.
- Routed `chapters`: `route "hub" at 0s unlisted`; `route "chapter-1" at 0s label "Chapter 1"`; `route "chapter-2" at 0s label "Chapter 2"`; the card container gets `id="cards"` and the buttons `data-route`; the hub has `with "#cards" { addController("NavigationController", true) }` in `on enter` and one removal in `on leave`, in place of the two listeners and their clean-up; the back buttons and Escape use `navigate to route "hub"`; each chapter gets `on key "space" toggle` with one more `removeControllerFromElement("KeyboardController")` in `on leave`. The hub's comment follows.
- `InitOptions` (`packages/cli/src/init.ts`) gets `readonly routes?: boolean`; `runInit` passes it to `starterFiles`. `eligian init` never sets it.

**Verify**: `pnpm -C packages/language exec vitest run src/starters/__tests__/starters.spec.ts` (baseline green without `-u`); `pnpm -C packages/language build && pnpm -C packages/cli build`; `pnpm -C packages/cli exec vitest run src/__tests__/init.spec.ts`.

### T016 `eligian_init` writes it when the approved brief says so (FR-017; SC-009)

**Files**: `packages/cli/src/mcp/brief/gate.ts`; `packages/cli/src/mcp/tools/init.ts`; `packages/cli/src/__tests__/brief-helpers.ts`; `packages/cli/src/__tests__/brief-gate.spec.ts`; `packages/cli/src/__tests__/mcp-init.spec.ts`.

**Test first**:
- `brief-helpers.ts`: `ApprovedBriefOptions` gets `readonly answers?: Persona['answers']`, laid over the persona's answers.
- `brief-gate.spec.ts`: the `BRIEFS` constants (`:79-94`) and `widened` (`:234`) get `routes: false`; a case in `governance` or `checkPrograms`: an approved brief with I6 `yes` has `routes: true`, with I6 `no` or without I6 `false`.
- `mcp-init.spec.ts`, `describe('routes from the brief (spec 061 phase 4)')`, with the file's helpers (`:79-103`) and the persona `detailed`:
  - approved, I6 yes, `template: 'chapters'`: `main.eligian` and `layout.html` equal `starterFiles('chapters', { title, routes: true })`, and the entry in `.eligian/programs.json` lists `Hub`, `Chapter 1`, `Chapter 2`;
  - approved, I6 no, and approved, I6 no with I3 = `['chapter-menu']`: the files of the plain starter;
  - only confirmed, with I6 yes, and no brief at all: `.eligian/programs.json` already has an entry for `main.eligian` and the call passes `force: true` (the gate refuses a program it does not know); the call succeeds and writes the plain files;
  - `template: 'blank'` under an approved I6 yes brief: the plain `blank` files.

**Implement** (module 8, CLI half): `GoverningBrief` (`gate.ts:77`) gets `readonly routes: boolean`, set in `governanceOf` (`:444`) with `answeredValue(evaluation, 'I6') === true`. In `mcp/tools/init.ts` `handle`, before the files are made: `const approved = gate?.input.brief; const routes = approved?.state === 'approved' && approved.routes;`, and the one `routes` goes to both `starterFiles(params.template, { title, routes })` and `runInit(target, { …, routes })`.

**Verify**: `pnpm -C packages/cli exec vitest run src/__tests__/brief-gate.spec.ts src/__tests__/mcp-init.spec.ts`; `pnpm effect:check:cli` 0 / 0.

---

## Group 5 — The tour

Sequential. Keep these texts of `tour.eligian` as they are, because `mcp-brief-additions.spec.ts` edits a copy of them: `  on leave [\n    hideView("#hub")` and the id `#hub-tagline`.

### T017 The checks of the tour's routes, written before the edits (FR-020 to FR-023; SC-011, SC-012)

**Files**: `packages/cli/src/__tests__/tour-route-map.spec.ts` (new).

This spec is red until T019. Write it, and see each case fail for the missing route, menu or beat, not for a mistake in the test.

**Test**: compile `examples/eligian-tour/tour.eligian` with `compileFile` and parse `layout.html` with JSDOM, against this table written out in the test:

| Route | Timeline | Card | Digit |
| --- | --- | --- | --- |
| `hub` (unlisted, first) | Hub | none | none |
| `timeline-and-time` | Timeline & Time | `card-ch1` | 1 |
| `actions` | Actions | `card-ch2` | 2 |
| `logic` | Logic | `card-ch3` | 3 |
| `power-tools` | Timeline Power Tools | `card-ch4` | 4 |
| `files-and-imports` | Files & Imports | `card-chf` | 5 |
| `engine-reach` | Engine Reach | `card-ch5` | 6 |
| `the-editor` | The Editor | `card-ch6` | 7 |
| `the-command-line` | The Command Line | `card-chc` | 8 |

- `it('nine routes at 0s, the hub first and unlisted')`: `config.routes` in table order, each `position` 0, `hub` with `menu: false`.
- `it('the cards are the menu')`: 8 cards, each `data-route` is the route of its timeline. The Hub timeline's enter operations have exactly one `addController` of `NavigationController`, with `play: true`, its leave operations one removal of it, and it attaches no `DOMEventListenerController`.
- `it('each digit key starts its chapter')`: the 8 key listeners each run an action whose one operation is `navigateToRoute` with the route of the table and `play: true`.
- `it('the back button and Escape run __route__hub')`: in each of the 8 chapters.
- `it('the deep link beat of Engine Reach')`: the effect pane of `#ch5` has exactly one `a[href="#/logic"]`; its code pane has a block whose `textContent` contains `route "logic" at 0s`; in `tour.eligian` the two blocks (`#c5-code-deeplink`, `#c5-fx-deeplink`) are revealed from the same label, the one before the label that reveals `#c5-code-recap`.
- `it('no snippet quotes the old hub code')`: the `textContent` of `layout.html` contains neither `on click "#card-` nor `on key "Escape" navigate "Hub"`.
- `describe('in the engine')` with the real entry and `requireFreshBundle()`: the "click plays" scenario (T007) with the step `{ "key": "1" }` ends on `Timeline & Time` (step names: `packages/cli/src/smoke/scenario.ts`); a scenario that clicks `#card-ch1`, returns with Escape and clicks `#card-ch3` ends on `Logic` with 0 problems.

**Verify**: `pnpm -C packages/cli exec vitest run src/__tests__/tour-route-map.spec.ts` runs and fails only as described; `pnpm typecheck:tests` is clean.

### T018 Routes, the menu, the keys and the way back (FR-020 to FR-022, FR-024; SC-012)

**Files**: `examples/eligian-tour/tour.eligian`; `examples/eligian-tour/layout.html`; `packages/cli/src/__tests__/mcp-brief-adopt.spec.ts`; `packages/language/src/compiler/__tests__/tour-controllers.spec.ts`; `packages/language/src/compiler/__tests__/examples-compile.spec.ts`; `packages/language/src/compiler/__tests__/time-resolver.spec.ts`; `packages/language/src/lsp/__tests__/document-symbols.spec.ts`; `packages/language/src/__tests__/listener-action-names.spec.ts`; `packages/cli/src/__tests__/review.spec.ts`; `packages/cli/src/__tests__/tour-canvas.spec.ts`.

**Test first**: T017, and `mcp-brief-adopt.spec.ts`, which adopts a copy of the live tour (C-15):
- `:119`: `navigation` of the tour is `[]`; the I2 facts have `{ key: '<n>', action: 'navigate to route "<name>" play' }` for the eight digits and an `Escape` row with `navigate to route "hub"`. The test name follows. Rows from `navigate "<timeline>"` stay covered by the `action-nav` case (`:152`).
- `:255`: the expected ids have no `S4`; the `action-nav` facts get an assertion on the canonical shape of S4.
- `:288` and `:654`: `V6:Hub` is `none`; `V6:Logic` contains `on click "#c3-to-hub" navigate to route "hub"`.
- `:692` (C3 `keyboard`): the conflict's ids include `C3` and `V6:Logic`. The test name follows.
- `fixedValue` gets an S4 row from the first to the second view, because S4 is now asked.
The other listed specs should stay unchanged and green; change an expectation in them only where it quotes a line of the hub or a back button.

**Implement** (module 9):
- every timeline body starts with its route at 0s from the table of T017 (`route "hub" at 0s unlisted` first; the chapters with a `label` where the route name is not the readable name).
- Hub (`:177-207`): the eight click lines become `with "#hub-cards" { addController("NavigationController", true) }`; the digit keys become `on key "<n>" navigate to route "<name>" play`. `hubUnwire()` (`:149-170`): one `with "#hub-cards" { removeControllerFromElement("NavigationController") }` in place of the eight `DOMEventListenerController` removals; the eight `KeyboardController` removals stay. Both comments and the title of the marker `@mcp-example hub-navigation` (`:176`) follow; its id stays.
- Chapters: the back button and the Escape line after it (`:226`, `:339`, `:442`, `:559`, `:680`, `:797`, `:946`, `:1152`) use `navigate to route "hub"`.
- `layout.html`: `data-route` on the eight cards (`:43-50`); `#progress-fill` (`:1470`) gets `style="pointer-events: none; width: 0%;"`, the style that `ProgressbarController` writes at 0s (P-5, P-6).

**Verify**: `pnpm -C packages/language build && pnpm -C packages/cli build`; `node packages/cli/bin/cli.js check examples/eligian-tour/tour.eligian` 0 / 0; `node packages/cli/bin/cli.js fmt --check examples/eligian-tour/tour.eligian`; `node packages/cli/bin/cli.js smoke examples/eligian-tour/tour.eligian --determinism` 0 errors, 0 warnings; `pnpm -C packages/cli exec vitest run src/__tests__/tour-route-map.spec.ts src/__tests__/mcp-brief-adopt.spec.ts src/__tests__/review.spec.ts src/__tests__/tour-canvas.spec.ts` (only the beat and the snippet case of `tour-route-map` are still red); `pnpm -C packages/language exec vitest run src/compiler/__tests__/tour-controllers.spec.ts src/compiler/__tests__/examples-compile.spec.ts src/compiler/__tests__/time-resolver.spec.ts src/lsp/__tests__/document-symbols.spec.ts src/__tests__/listener-action-names.spec.ts`.

### T019 The deep link beat of *Engine Reach* and the texts that quote the hub (FR-023; SC-011)

**Files**: `examples/eligian-tour/tour.eligian`; `examples/eligian-tour/layout.html`; `examples/eligian-tour/tour.css`; `packages/cli/src/__tests__/tour-route-map.spec.ts`; `packages/cli/src/__tests__/tour-beat-map.spec.ts`; `packages/cli/src/__tests__/tour-canvas.spec.ts`.

**Test first**: the beat and snippet cases of T017. `tour-beat-map.spec.ts` and `tour-canvas.spec.ts` stay unchanged; the first goes red as soon as `tour.eligian` reveals a block that `tour.css` does not list.

**Implement** (module 9):
- `tour.eligian:788`: a last `sequence` item `for 8s as b11 [ narrate(…) spotlight(…) callout("#c5-cl-deeplink", …) ]` with a "Beat 11" comment: a chapter has an address, and a link to it opens that chapter. The recap becomes `at b11.end.. as b12`, its comment "Beat 12"; the timeline's `duration` is `b12.start + 8s`. Reveals: `at b11.start.. revealBlock("#c5-code-deeplink")`, `at b11.start.. demo("#c5-fx-deeplink")`, and the recap's two from `b12.start`. The recap narration must still contain `canvas` (`tour-canvas.spec.ts`).
- Beat 4's narration: `run` stays an interaction verb; the hub cards are now a route menu, no longer "written that way".
- `layout.html`: the code block `#c5-code-deeplink` (`route "logic" at 0s`, in the *Logic* timeline, with the token span the spotlight uses) and the effect block `<div id="c5-fx-deeplink" class="fx"><a href="#/logic">#/logic</a></div>`, both before the recap's; the callout chip `#c5-cl-deeplink`. The snippets change: `#c5-code-interact` (`:556-560`, both card lines) shows interactions the tour has or could have without a hub card, among them `navigate to route`; `#c5-code-keys` (`:562`) shows `on key "Escape" navigate to route "hub"`; `#c5-code-recap` (`:599-601`) shows the menu line and the new way back, and keeps the span `#c5-tok-recap`. The demos of chapter 07 (`:723`, `:726`, `:952`) use `"#to-logic"` in place of `"#card-ch3"` and keep the plain `navigate`.
- `tour.css`: `#c5-code-deeplink, #c5-fx-deeplink { --beat: 11; }`, the recap's line `--beat: 12` (`:1743-1753`); the anchor pair of the new callout next to the others (`:350-359`, `:423-432`) and its selector in the narrow-screen lists (`:491-589`, where the ten `#c5-cl-*` stand); a visible style for the link.
- No line of the tour may contain `template:`, `.frag` or `shader` (`tour-canvas.spec.ts`).

**Verify**: `pnpm -C packages/cli build`; `pnpm -C packages/cli exec vitest run src/__tests__/tour-route-map.spec.ts src/__tests__/tour-beat-map.spec.ts src/__tests__/tour-canvas.spec.ts`; the three `check`, `fmt --check` and `smoke --determinism` commands of T018.

### T020 The storyboards and `examples/README.md` (FR-023)

**Files**: `examples/eligian-tour/storyboards/chapter-01-timeline-and-time.md`; `examples/eligian-tour/storyboards/chapter-02-actions-and-composition.md`; `examples/eligian-tour/storyboards/chapter-03-logic-and-data.md`; `examples/eligian-tour/storyboards/chapter-04-timeline-power-tools.md`; `examples/eligian-tour/storyboards/chapter-05-files-and-imports.md`; `examples/eligian-tour/storyboards/chapter-06-engine-reach.md`; `examples/eligian-tour/storyboards/chapter-07-the-editor.md`; `examples/eligian-tour/storyboards/chapter-08-the-command-line.md`; `examples/README.md`; `packages/cli/src/__tests__/tour-canvas.spec.ts`.

**Implement** (text only; `tour-canvas.spec.ts` reads the chapter 06 storyboard and stays unchanged):
- all eight storyboards: the back button and Escape lines become `navigate to route "hub"`; the sentences and file lists that say how a hub card or digit opens the chapter follow the menu and `navigate to route "<name>" play`.
- chapter 06: the new beat 11 and the recap as beat 12 (timings, the wiring block, the snippets of beats 4 and 5, the recap snippet, the file list); chapter 07 (`:300-303`): `"#to-logic"`.
- `examples/README.md` (`:6-22`): the tour's chapters have addresses (`#/engine-reach`).

**Verify**: `grep -rnE 'navigate "Hub"|click "#card-ch' examples/eligian-tour/storyboards examples/README.md` exits 1; `pnpm -C packages/cli exec vitest run src/__tests__/tour-canvas.spec.ts`.

### T021 The bundled tour in jsdom (roadmap §1; FR-020 to FR-023, A-1; SC-010)

**Files**: `packages/cli/src/__tests__/bundler/tour-routes.spec.ts` (new); `packages/cli/src/__tests__/bundler/bundle-routes.spec.ts`.

**Test** (it tests T018 and T019 end to end, so it can be green at once; check each case once by breaking its input, for example with `play` off in a copy of the tour). Pattern: `bundle-routes.spec.ts`: one `createBundle` of `examples/eligian-tour/tour.eligian` into a temp directory in `beforeAll`, one JSDOM page per case at the hash under test, closed in `finally`. Before the bundle is evaluated the window gets `stubMissingBrowserApis(window)` and `installCanvasContexts(window)` (`packages/cli/src/smoke/canvas-contexts.ts:156`): without a 2D context `ready` rejects. `ready` resolves and the page reports 0 errors in every case.
- `it.each` the 8 chapter routes, `#/<name>`: that chapter's timeline, within 0.25s of position 0, `playState` `playing`, `location.hash` `#/<name>`; 300 ms later the same timeline with a greater position.
- `it.each` the 8 cards: wait until the hub's `playState` is no longer `playing`, click `#card-…`: the route and the timeline of its chapter, and it plays (the same second reading).
- `it('Back and Forward')`: a card click adds exactly 1 to `history.length`, the click on "back to hub" exactly 1 more; `history.back()` gives the chapter (route, timeline, hash), `history.forward()` the hub. The play state is not asserted.
- `it('the link in Engine Reach')`: open `#/engine-reach`, seek to one second after the start of the deep link beat, click `a[href="#/logic"]`: route `logic`, timeline `Logic`, hash `#/logic`; Back gives `engine-reach`, its timeline and hash.
- `it('2 s of playback in a chapter add no history entry')`.
`bundle-routes.spec.ts` stays unchanged (reg.).

**Verify**: `pnpm -C packages/language build`; `pnpm -C packages/cli exec vitest run src/__tests__/bundler/tour-routes.spec.ts src/__tests__/bundler/bundle-routes.spec.ts`; run it three times, all green.

### T022 The two tour baselines, `--timeline`, and the determinism gate (FR-024, FR-033; SC-011, SC-022)

**Files**: `packages/language/src/compiler/__tests__/__fixtures__/configs-before/examples/eligian-tour/tour.eligian.json`; `packages/cli/src/__tests__/__fixtures__/mcp/brief/tour-baseline/compile.json`; `packages/cli/src/__tests__/routes-cli.spec.ts`; `packages/language/src/compiler/__tests__/origin.spec.ts`; `packages/language/src/compiler/__tests__/config-baseline.spec.ts`; `packages/cli/src/__tests__/mcp-brief-additions.spec.ts`.

Do this after the last edit of `tour.eligian`. A later edit of that file repeats this task.

**Test first**: `routes-cli.spec.ts`, `describe('smoke --timeline on the routed tour (spec 061 phase 4)')`: `smoke examples/eligian-tour/tour.eligian --timeline Hub` exits 1 with a problem that contains `names an unknown route`; the same command with `--timeline` for each of the nine timelines exits 0. `origin.spec.ts` and `mcp-brief-additions.spec.ts` keep their code and are red on the old baselines.

**Implement**: write both files with a throwaway script (`.mts`) in the scratchpad directory, outside the repo, run with `pnpm -C packages/cli exec tsx <script>`, which imports the repo modules by `file://` URL:
1. `tour.eligian.json` = the result of `compileForBaseline('F:/projects/eligius/eligian/examples/eligian-tour/tour.eligian')` (exported, `packages/language/src/compiler/__tests__/config-baseline.ts:37`). Never `config-baseline.ts --write`: it clears the directory and captures the whole corpus.
2. `compile.json` = the `eligian_compile` call of `BASELINE_CALLS` (`['compile', …]`), made as `main` of `packages/cli/scripts/capture-tour-baseline.ts` makes it (a copy of the tour in a real-path temp directory, `generateKnowledge({ outDir })`, `startInMemoryServer({ cwd, docsRoot, smoke: { cliPath: <the stub> } })`), written through its exported `normalizeBaseline` and `baselineText`, then `pnpm exec biome format --write` on that file. The capture script and its commit guard do not change.
3. Read the diff of `compile.json`: only the *Engine Reach* duration and action count, the generated action names (`__route__…` for `__nav__…`), operation counts, `NavigationController`, `chars` and what follows from T018 and T019. Any other change is a defect: STOP. `check.json`, `fmt.json` and `smoke.json` do not change.

**Verify**: `git status --short -- packages/language/src/compiler/__tests__/__fixtures__/configs-before packages/cli/src/__tests__/__fixtures__/mcp/brief/tour-baseline` lists exactly the two files; `pnpm -C packages/language exec vitest run src/compiler/__tests__/origin.spec.ts src/compiler/__tests__/config-baseline.spec.ts`; `pnpm -C packages/language build && pnpm -C packages/cli build`; `pnpm -C packages/cli exec vitest run src/__tests__/mcp-brief-additions.spec.ts src/__tests__/routes-cli.spec.ts`; `pnpm run check:examples`, `pnpm run fmt:examples`, `pnpm run smoke:examples` exit 0; `time pnpm run smoke:examples:determinism` exits 0: report its duration, T029 writes it into AGENTS.md; `git diff --stat 095e9d5 -- packages/cli/src/smoke` is empty.

---

## Group 6 — Texts

Sequential. README, CHANGELOG, AGENTS.md and the curriculum are shared files.

### T023 LANGUAGE_SPEC: "Routes", and the rest of the document (FR-001 to FR-005; SC-001, SC-003)

**Files**: `LANGUAGE_SPEC.md`; `packages/language/src/__tests__/language-spec-routes.spec.ts` (new); `packages/language/src/__tests__/language-spec-canvas.spec.ts`.

**Test first**, in `language-spec-routes.spec.ts`, with the helpers of `language-spec-canvas.spec.ts` copied (`fencesOf`, `sectionOf`, `lineStarting`, `paragraphOf`):
- `describe('Routes')`, on the slice of `#### Routes`: contains `label key`, `unlisted`, `home route`, `#/`, `smoke --determinism`, `__route__`, `history entry`, `play state`, `console warning`, `Back`, `navigate to route "<name>" play`; every code of `DIAGNOSTIC_CODES` that starts with `route-`, plus `navigation-controller-without-routes`, and their number is 11; one sentence with both `Back` and `stopped`; one sentence that names both the preview and smoke; one line that starts with `Wrong:` and one with `Right:`, each followed by an `eligian` block. The verb table of "Interactions" has a row with `navigate to route`.
- `describe('the rest')`: the keyword block of 2.4 has `route`, `to`, `label`, `key`, `unlisted` as whole tokens, and the category bullets name each and mark them contextual; in Appendix A the `Timeline` rule contains `RouteDeclaration`, and the `InteractionStatement` rule contains `navigate`, `to`, `route`, `play`, `pause`, `toggle`, `stop`, `seek`, `run`; 11.2 contains `routes`; the `NavigationController` row of 8.1.1 links to `#routes`; the header says `1.11.0`, "Recent Changes" `v1.11.0`, and the first row of the table of Appendix C starts with `| 1.11.0 |`.
- `language-spec-canvas.spec.ts` stays green; when it pins the version as the newest, make it look for its own version's row instead.

**Implement** (module 10):
- A new `#### Routes` in 6.1 after "Interactions" (`:2238`) and before 6.2 (`:2301`), in this order: the declaration, where it stands, which times it takes (the timeline's own labels, constants, relative times), the name pattern `[A-Za-z0-9][A-Za-z0-9._~-]*`; the options and the compiled `routes` entry (`name`, `timelineUri`, `position`, `label`, `translationKey`, `menu: false`) as a JSON block next to its program; program order and the home route; the eleven codes; the verb, how it differs from `navigate "<timeline>"` (a history entry; it keeps the play state), the suffix `play`, the warning, a "next" button after an ended chapter, which gets no warning; the URL as FR-004 says it; the authoring rule with the two programs of `map-routes` (T012).
- The verb table row `navigate to route "<name>" (play)?`; the "Compiles to" list gets `__route__<name>`.
- 2.4 (`:213-243`), 8.1.1's row (`:2777`), 11.2 (`:3461`), Appendix A (`Timeline`, `~:4163`; a new `InteractionStatement` rule, read from `eligian.langium:540-570`), version 1.11.0 (`:3`, `:7`, `:4237`).

**Verify**: `pnpm -C packages/language exec vitest run src/__tests__/language-spec-routes.spec.ts src/__tests__/language-spec-canvas.spec.ts src/__tests__/language-spec-canvas-blocks.spec.ts`.

### T024 Every example of "Routes" compiles, and the authoring rule holds (FR-001, FR-003; SC-002, SC-021)

**Files**: `packages/language/src/__tests__/language-spec-routes-blocks.spec.ts` (new); `packages/cli/src/__tests__/routes-authoring-rule.spec.ts`; `LANGUAGE_SPEC.md` (only to correct an example that fails).

**Test first**:
- `language-spec-routes-blocks.spec.ts` (a file of its own, because it loads CSS; pattern `language-spec-canvas-blocks.spec.ts`): every `eligian` block of the part, with a floor on their number so an empty slice fails. A fragment (no top-level `timeline`) parses with 0 errors in its wrapper; a complete program checks with 0 errors and 0 warnings in a temp directory with the assets it names; the `json` block of the compiled `routes` equals the `config.routes` of its program (`compileWithMap`).
- `routes-authoring-rule.spec.ts`: add `LANGUAGE_SPEC.md` to its `describe.each` (the slice of `#### Routes`). All cases of T012 hold for it too.

**Verify**: `pnpm -C packages/language exec vitest run src/__tests__/language-spec-routes-blocks.spec.ts`; `pnpm -C packages/cli build`; `pnpm -C packages/cli exec vitest run src/__tests__/routes-authoring-rule.spec.ts`.

### T025 Pointers to `map-routes`, and the false sentences (FR-012, FR-013; SC-004, SC-006)

**Files**: `packages/cli/src/mcp/knowledge/curriculum/runtime-engine-lifecycle.md`; `packages/cli/src/mcp/knowledge/curriculum/map-events-and-interactions.md`; `packages/cli/src/mcp/knowledge/curriculum/map-program-and-config.md`; `packages/cli/src/mcp/knowledge/curriculum/map-controllers.md`; `packages/cli/src/mcp/knowledge/curriculum/decisions.md`; `packages/cli/src/mcp/knowledge/curriculum/presentation-patterns.md`; `packages/cli/src/mcp/knowledge/curriculum/controllers/NavigationController.md`; `packages/cli/src/mcp/knowledge/curriculum/operations/navigateToRoute.md`; `packages/cli/src/mcp/knowledge/curriculum/diagnostics/{navigation-controller-without-routes,route-home-not-at-start,route-menu-unknown-route,route-name-duplicate,route-name-invalid,route-navigation-reruns,route-navigation-stays-stopped,route-position-shared,route-time-out-of-range,route-time-unknown,route-unknown}.md`; `packages/cli/src/__tests__/mcp-knowledge.spec.ts`; `packages/cli/src/__tests__/mcp-docs.spec.ts`; `packages/cli/src/__tests__/mcp-operations.spec.ts`.

**Test first**, in `mcp-knowledge.spec.ts`, `describe('route pages (spec 061 phase 4)')`:
- `it('the chunks, cards and code pages point to map-routes')`: each file above contains `map-routes`. The list of code pages is the eleven codes from `DIAGNOSTIC_CODES`, as in T023.
- `it('the cards say what check now sees')`: `NavigationController.md` contains neither `does not see it` nor `does not check the types`, and names `route-menu-unknown-route` and `unknown_css_class`; `navigateToRoute.md` does not contain `has no such option` and contains a `navigate to route` example that ends with `play`.
The existing budgets (120 words for pages and cards, 1500 for chunks), the cases at `:350`, `:359` and the phase 3 `route pages` stay as they are.

**Implement** (module 11): the pointer goes into the body of the two cards, not into `card:` (107 and 92 of 120 words). `runtime-engine-lifecycle` gets it only under `see:`, because every teaching paragraph of a runtime chunk must cite a probed claim. The eleven pages get `See map-routes.` within 120 words; `route-home-not-at-start` is the tightest, shorten another sentence there. `decisions` and `presentation-patterns` say when to declare routes (views that need an address, Back between views). `mcp-operations.spec.ts` stays unchanged (reg.).

**Verify**: `pnpm -C packages/cli build`; `pnpm -C packages/cli exec vitest run src/__tests__/mcp-knowledge.spec.ts src/__tests__/mcp-docs.spec.ts src/__tests__/mcp-operations.spec.ts`.

### T026 The generated docs and the explain rule (FR-011, FR-012; SC-004, SC-006)

**Files**: `packages/cli/scripts/generate-knowledge.ts`; `packages/cli/src/mcp/origin-rules.ts`; `packages/cli/src/__tests__/mcp-knowledge.spec.ts`; `packages/cli/src/__tests__/mcp-compile.spec.ts`.

**Test first**:
- `mcp-knowledge.spec.ts`: `it('config-shape says what routes holds (spec 061 phase 4)')`: between `## What Eligian fills in` and the next heading of the generated `config-shape` one list item has both `routes` and `routeHistory`. `it('the intent table has navigate to route')`: a table row of the generated `syntax-cheatsheet` contains `navigate to route`. The AGENTS.md block stays at or below 8192 bytes (existing case).
- `mcp-compile.spec.ts`: next to the comparisons with `ROUTE_RULE` (`:684`, `:704`, `:749`), `expect(result.explain!.rules.route!.docs).toBe('map-routes')` as a literal, and that id resolves through `eligian_docs`.

**Implement**: in `configShapeChunk()` (`generate-knowledge.ts:1078`), in the list of "What Eligian fills in": `routes` has one entry per `route` line, in program order (`name`, `timelineUri`, `position`, and `label`, `translationKey` or `menu: false` when given); it is absent without routes; with it, the bundle turns on `routeHistory`, so the URL follows. In the intent table (`:996-1001`) a row "a link or button to a view that has an address of its own, with Back" → `` `route "<name>" at 0s` and `on click "#sel" navigate to route "<name>" play` ``. `origin-rules.ts:88`: `ROUTE_RULE.docs` = `'map-routes'`.

**Verify**: `pnpm -C packages/cli build`; `pnpm -C packages/cli exec vitest run src/__tests__/mcp-knowledge.spec.ts src/__tests__/mcp-compile.spec.ts`; `pnpm effect:check:cli` 0 / 0.

### T027 The snippets (FR-035; SC-018)

**Files**: `packages/extension/snippets/eligian.json`; `packages/language/src/completion/__tests__/timeline-events.spec.ts`; `packages/extension/README.md`.

**Test first**, in `timeline-events.spec.ts` (`:147-165`): 9 → 11 snippets. The expansion case wraps `Route` in a timeline body and `Navigate to route` in the `on enter` block of a timeline, and expects 0 lexer and 0 parser errors as for the others. `it('the route snippets')`: the prefixes are `route` and `navigate to route`; the second one's body ends with `play`.

**Implement** (module 13): `"Route"`: prefix `route`, body `route "${1:chapter-1}" at ${2:0s} label "${3:Chapter 1}"`; `"Navigate to route"`: prefix `navigate to route`, body `on click "${1:#card-1}" navigate to route "${2:chapter-1}" play`; each with a description. The "Snippets" bullet of `packages/extension/README.md` (`:29`) names both.

**Verify**: `pnpm -C packages/language exec vitest run src/completion/__tests__/timeline-events.spec.ts`.

### T028 The READMEs and the CHANGELOG (FR-032 to FR-034; SC-016, SC-017)

**Files**: `README.md`; `packages/extension/README.md`; `packages/cli/README.md`; `CHANGELOG.md`; `packages/cli/src/__tests__/mcp-knowledge.spec.ts`.

**Implement** (no new test; `mcp-knowledge.spec.ts` reads the CLI README's "Determinism" section and stays unchanged):
- `README.md`, "Key Features", and `packages/extension/README.md`, "Features": one bullet each on routes and deep links, with the words "deep link".
- `packages/cli/README.md`: "Standalone Bundle" (`:84`): with routes the bundle follows and writes the URL, `#/<name>`, so a chapter can be linked to ("deep link") and Back works. "Work in the Browser" (`:170`): the same in `eligian dev`, and after a rebuild the saved playhead wins over the hash. The `--timeline` item (`:274`): a layout whose `data-route` elements name routes of a timeline that is left out makes the menu fail; include those timelines.
- `CHANGELOG.md`, `## Unreleased`: a new `### Added` before `### Changed`, in the style of the spec 060 entries: spec 061: `route "<name>" at <time>`, `navigate to route` with `play`, the checks (the eleven codes; the type check and the class check of `addController` arguments, which can report new errors on an existing program), the URL in the bundle and `eligian dev`, the preview lens and timeline view, `smoke --determinism`, the MCP tools, `map-routes`, the brief question, the routed starter, the snippets, the tour. The Eligius 4.5.0 bullet (`:12`) loses "cannot declare routes yet", the sentence that every route name is an error, and `do-not-use`.

**Verify**: `grep -il "deep link" README.md packages/extension/README.md packages/cli/README.md` lists all three; `awk '/^## Unreleased/{f=1;next} /^## /{f=0} f' CHANGELOG.md` contains `### Added`, `route "`, `navigate to route` and `spec 061`, and neither `cannot declare routes yet` nor `do-not-use`; the three CLI README sections contain `#/`, `#/` and `data-route`; `pnpm -C packages/cli build && pnpm -C packages/cli exec vitest run src/__tests__/mcp-knowledge.spec.ts -t "route pages"`.

### T029 AGENTS.md and the roadmap (FR-030, FR-037; SC-016, SC-023)

**Files**: `AGENTS.md`; `specs/061-routes/roadmap.md`.

**Implement**:
- `AGENTS.md`: the `check:examples` line names the lint rules left out because Eligian checks them itself: `W111`, `E320`, `E330`, `W331` (`LINT_RULES_CHECKED_BY_ELIGIAN`, `packages/language/src/compiler/eligius-lint.ts:32`). The `eligian dev` line: it owns the URL hash when the program has routes; a saved playhead wins over it. The `smoke:examples` line: `--determinism` also jumps to each route on a fresh engine, and the duration of `smoke:examples:determinism` is the one T022 measured. The `eligian init` line: `chapters` has a routed variant, which `eligian_init` writes under an approved brief with I6 = yes. "DSL features" gets **Routes** (spec 061): the declaration, `navigate to route "<name>" play`, the codes' home (`validators/route-validator.ts`), `route-times.ts`, the bundle's `routeHistory`, `data-route` menus, `map-routes`. Change no other line.
- `roadmap.md` §7: a bullet for Eligius: an option to start playback when the engine follows the URL (Back, Forward, a typed address), because today a chapter reached that way from an ended hub stays stopped. The roadmap's other lines stay; the build stage marks the phase itself.

**Verify**: `grep -n "W331" AGENTS.md`; `grep -nE "eligian init|eligian dev|--determinism" AGENTS.md | grep -c route` is at least 3; `grep -n "navigate to route" AGENTS.md`; `awk '/^## 7/{f=1} f' specs/061-routes/roadmap.md | grep -i "playback" | grep -i "URL"`.

---

## Group 7 — Evals

Sequential.

### T030 Generated route actions do not count, and `routes.declared` (FR-031, FR-036, A-5; SC-019)

**Files**: `packages/cli/src/mcp/evals/assert.ts`; `packages/cli/src/__tests__/mcp-evals-assert.spec.ts`.

**Test first**, in `mcp-evals-assert.spec.ts` with the file's helpers (`configOf`, `action`, `op`, `listener`, `lifecycle`, `timeline`, `evaluate`, `inputOf`; `:564`):
- `interactions.listener` with `runs: true`: a click listener whose only action is `__route__intro` fails, also when the program declares an action of that name, and so does `__route__intro:play`; a listener with a declared action passes (reg.).
- `routes.declared` `{ names: ['hub', 'one'] }`: passes when `config.routes` has both; fails with a detail that names `one` when it is missing, and when the config has no `routes`. The list of kinds (`:142`) gets it.

**Implement** (module 12): the filter at `assert.ts:955-971` also drops names that start with `ROUTE_ACTION_PREFIX`, imported from `@eligian/language/mcp`. The kind `routes.declared` with `{ names: Strings }` in `ASSERTION_KINDS` (`:52`), `PARAMETERS` (`:116`) and the checks.

**Verify**: `pnpm -C packages/language build`; `pnpm -C packages/cli exec vitest run src/__tests__/mcp-evals-assert.spec.ts`.

### T031 The case `deep-links` and its reference solution, and navigation by route in `storyboard.beatsCovered` (FR-031, FR-036, A-1; SC-019, SC-020)

**State**: rewritten after a ruling. The case, the scenario, the brief, the solution and the spec changes below are already in the tree from the first attempt; keep them. What is missing is the grader change. Do not take the `navigate` rows out of `STORYBOARD.md`.

**Files**: `packages/cli/src/mcp/evals/assert.ts`; `packages/cli/src/__tests__/mcp-evals-assert.spec.ts`; `evals/mcp/cases/deep-links.json` (new); `evals/mcp/cases/deep-links.scenario.json` (new); `evals/mcp/cases/deep-links/brief.md` (new); `packages/cli/src/__tests__/__fixtures__/mcp-solutions/deep-links/main.eligian`, `layout.html`, `styles.css`, `STORYBOARD.md` (new); `packages/cli/src/__tests__/mcp-solutions-harness.ts`; `packages/cli/src/__tests__/eval-cases.spec.ts`; `packages/cli/src/__tests__/mcp-solutions-brief.spec.ts`; `packages/cli/src/__tests__/mcp-solutions-1.spec.ts`; `packages/cli/src/__tests__/mcp-knowledge.spec.ts`; `packages/cli/scripts/diagnostic-code-ranking.json` (only when its test is red).

**Test first**:
- `eval-cases.spec.ts`: `'deep-links'` last in `CASE_IDS` (`:107`) with its comment; a `COVERAGE` row (`:167`) for it: `timelines.count`, `routes.declared`, `controllers.balanced` and `STORYBOARD_ROWS`; "15" → "16" in the comments and test names (`:3`, `:166`, `:488`, `:499`); 13 → 14 briefs (`:655-660` and the header).
- `mcp-solutions-harness.ts:45`: `SOLUTION_PARTS[0]` = `['audio-lyrics', 'canvas-labels', 'deep-links']`.
- `mcp-solutions-brief.spec.ts`: thirteen → fourteen, 13 → 14.

- `mcp-evals-assert.spec.ts`, in `describe('storyboard.beatsCovered')`: the `navigate` rows of SC-019, each accepted form and each rejected one; seen red first.

**Implement** (module 12; model `three-chapters`):
- `assert.ts`: the last part of FR-031, in `interactionProblem` / `actionMatchOf`. Read the layout with the helper the file already uses for the layout HTML, if there is one; `ROUTE_ACTION_PREFIX` comes from `@eligian/language/mcp` (T030). Encoded route names: use the name as `routeActionName` writes it, do not parse it by hand.
- `deep-links.json`: `entry` `main.eligian`, `model` `claude-sonnet-5-5`. The prompt asks for a hub and three chapters, one language, and fixes the timeline names, the element ids and the route names. It says that opening the link of a chapter must show that chapter, that Back must return, and that a chapter opened from the hub plays. It also has the sentence of `three-chapters` on what counts as hidden. It does not name `NavigationController`, `play` or `navigate to route`.
- Assertions: `timelines.count` (min 4), `routes.declared` (the hub and the three chapters), `controllers.balanced`, `storyboard.exists`, `storyboard.beatsCovered`, `beats.min` (`"storyboard"`).
- `deep-links.scenario.json`: the "click plays" steps of T007 on the first chapter (`{ "wait": 300 }` first), back to the hub, then the same for the second chapter. Assert timelines, that the first chapter's position grows, and the views' visibility.
- `brief.md`: complete, in the form of `three-chapters/brief.md`, the idea equal to the prompt, I6 = `yes`, `- tree: 3`.
- The solution: `route` lines for the four views, a `data-route` menu with `play` or keys with the suffix, and beats that hold on a deep link. The gate runs `check`, the assertions, `smoke --determinism` and the scenario.

**Verify**: `pnpm -C packages/cli build`; `pnpm -C packages/cli exec vitest run src/__tests__/eval-cases.spec.ts src/__tests__/mcp-solutions-1.spec.ts src/__tests__/mcp-solutions-brief.spec.ts src/__tests__/mcp-knowledge.spec.ts src/__tests__/mcp-evals-assert.spec.ts src/__tests__/mcp-solutions-2.spec.ts src/__tests__/mcp-solutions-3.spec.ts`; `pnpm effect:check:cli`.

### T032 Two mutants of the solution fail (FR-036; SC-020)

**Files**: `packages/cli/src/__tests__/mcp-solutions-3.spec.ts`.

**Test**, in `describe('negative controls')` (`:33`) with `copySolution`, `replaceOnce` and `gate`:
- `it('deep-links without routes fails routes.declared')`: a copy with no `route` line and `navigate "<timeline>"` everywhere (and no `NavigationController`): the assertion `routes.declared` fails.
- `it('deep-links with a hub that does not ask for playback fails the scenario')`: a copy with the menu's `play` set to `false`: the scenario step fails with a position failure. The warning `route-navigation-stays-stopped` in step 1 is expected; assert the scenario failure itself.

**Verify**: `pnpm -C packages/cli build`; `pnpm -C packages/cli exec vitest run src/__tests__/mcp-solutions-3.spec.ts`.

---

## Group 8 — Integration gates (SC-011, SC-015)

Sequential. A red here is fixed in the file of the task that caused it, then the gate is re-run.

### T033 Build, lint, Effect

**Files**: none.

**Verify**, each exit 0:
1. `pnpm langium:generate`, then `pnpm build`; `pnpm typecheck`; `pnpm typecheck:tests`.
2. `pnpm check` → 0 errors / 0 warnings; then `pnpm run ci`.
3. `pnpm effect:check` → 0 errors / 0 warnings.

### T034 Tests, coverage and the examples gates

**State**: retried after a user ruling (spec, "Build ruling (T034, user)"): `constant-list-validation.spec.ts` now expects the error for `scope`; the spec and the test are already changed.

**Files**: none (when coverage drops, add cases in the spec file of the owning task).

**Verify**, each exit 0:
1. `pnpm test`.
2. `pnpm test:coverage:ci`; the thresholds stay as they are: language 79.8 / 80 / 69.9 / 79, CLI 77.1 / 77.6 / 64.5 / 76.6 (lines / functions / branches / statements). `git diff --stat -- packages/*/vitest.config.ts` is empty.
3. `pnpm run check:examples`, `pnpm run fmt:examples`, `pnpm run smoke:examples`, `pnpm run smoke:examples:determinism`. The tour has 0 errors and 0 warnings in each.

### T035 Invariants and documentation scope

**Files**: none.

**Verify**:
1. FR-024: `git diff --stat 095e9d5 -- packages/cli/src/smoke` is empty.
2. The baselines of T002 and T003 have the content Group 1 recorded (with `CI=1`, so that no snapshot is written): `CI=1 pnpm -C packages/language exec vitest run src/starters/__tests__/starters.spec.ts src/__tests__/navigate-to-route-play.spec.ts` is green, and `grep -c '"play"' packages/language/src/__tests__/__snapshots__/navigate-to-route-play.spec.ts.snap` prints 0.
3. SC-016, SC-017, SC-023: the commands of T028 and T029.
4. SC-006: `grep -rnE "does not see it|does not check the types|has no such option" packages/cli/src/mcp/knowledge/curriculum` exits 1.
5. Stdout purity: `git diff 095e9d5 -- packages/cli/src/mcp packages/language/src | grep -E "^\+.*(console\.(log|info)|process\.stdout)"` exits 1.
6. No new dependency: `git diff --stat 095e9d5 -- package.json packages/*/package.json pnpm-lock.yaml` is empty.
7. No generated file by hand: after `pnpm langium:generate`, `git status --short` is the same as before it.
8. R-6: `pnpm evals:mcp --case deep-links --runs 3` is not run. It is recorded in `compliance.md` as `pending user`.

---

## Coverage of the requirements

| Requirement | Tasks |
| --- | --- |
| FR-001, FR-002, FR-004, FR-005; SC-001, SC-003 | T023 |
| FR-003; SC-002, SC-021 | T012, T023, T024 |
| FR-010; SC-004, SC-005 | T012, T025, T026 |
| FR-011 to FR-013; SC-006 | T025, T026, T035 |
| FR-014, FR-015; SC-007 | T013 |
| FR-016; SC-008 | T002, T015 |
| FR-017; SC-009 | T016 |
| FR-018; SC-024 | T014 |
| FR-020 to FR-022; SC-012 | T017, T018 |
| FR-023 | T017, T019, T020 |
| FR-024; SC-011 | T017 to T019, T022, T034, T035 |
| SC-010 | T021 |
| FR-030; SC-016 | T028, T029 |
| FR-031; SC-019 | T005, T030, T031 |
| FR-032 | T028 |
| FR-033; SC-022 | T012, T022, T028 |
| FR-034; SC-017 | T028 |
| FR-035; SC-018 | T027 |
| FR-036; SC-020 | T030, T031, T032 |
| FR-037; SC-023 | T029 |
| FR-040; SC-013 | T003 to T008 |
| FR-041; SC-014 | T009 |
| FR-042; SC-014 | T010 |
| FR-043; SC-014 | T011 |
| FR-044; SC-014 | T008, T011, T012 |
| FR-045; SC-025 | T008 |
| SC-015 | T033, T034 |

## Defects found
