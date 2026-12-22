# Implementation Plan: routes and deep links, Phase 4: documentation and reach

**Branch**: `chore/eligius-4.5.0` (HEAD `095e9d5`) | **Date**: 2026-12-22 | **Spec**: [spec.md](./spec.md)
**Input**: `specs/061-routes/phase-4-docs-reach/spec.md` (reviewed, clarified 2026-12-22: Q1-Q7), roadmap §1, §3, §4 phase 4, §5 to §7; the artifacts of phases 1 to 3.

Claims about existing code were checked on 2026-12-22 with typegraph or by reading, and are cited as `file:line`. Paths are relative to the repo root. "engine" is `node_modules/eligius/dist/engine-factory-53259a39.mjs` (eligius **4.6.0**). **Probed** means observed while planning by running throwaway scripts or the built CLI on scratch programs outside the repo. No repo test, build or gate was run for this plan.

## Summary

Most of this phase is text, fixtures and the tour. The code changes are small and sit in existing modules. No new package, dependency, command, Effect service or tagged error.

1. **Language**: the suffix `play` (grammar, one token pattern, compiler, IDE), two new warnings, literal checks on `addController` arguments.
2. **Brief and starter**: question I6, `StarterOptions.routes`, `eligian_init` passes it under an approved brief.
3. **Tour**: nine routes, a `NavigationController` menu, one new beat.
4. **Text**: LANGUAGE_SPEC "Routes", chunk `map-routes`, two diagnostics pages, READMEs, CHANGELOG, AGENTS.md, snippets.
5. **Evals**: case `deep-links`, and the `__route__` prefix in `interactions.listener`.

**Two findings change the spec.** The "click plays" scenario passes on the very bug it should catch (A-1, probed), and the "stays stopped" warning is wrong for a looping or a media hub (A-2, probed). Seven spec amendments are needed before tasks.md (A-1 to A-7). None needs a new decision by the user.

## Technical context

**Language/version**: TypeScript 7 (`tsc` is tsgo), ES2020 lib (no `Array#at`), Effect 4, Node ≥ 20, Langium 4.4.
**Dependencies**: all present. None added.
**Storage**: `BRIEF.md` (`- tree: 3` from now on), `.eligian/programs.json` (shape unchanged).
**Testing**: Vitest per package. CLI tests resolve `@eligian/language` through its package exports to `dist/` (`packages/language/package.json:16-31`), so the language package must be built before CLI tests see a change in it. Specs that spawn the bin call `requireFreshBundle()`.
**Platform**: Windows and Linux (CI).
**Effect**: no new Effect function. Files with Effect code that are edited: `ast-transformer.ts`, `operation-transformer.ts`, `mcp/tools/init.ts`, `mcp/tools/brief.ts`. `pnpm effect:check` stays 0/0.
**Constraints**: nothing printed on stdout by the MCP tools; `packages/cli/src/smoke` unchanged; coverage thresholds not lowered (language 79.8 / 80 / 69.9 / 79, CLI 77.1 / 77.6 / 64.5 / 76.6 for lines / functions / branches / statements).

### Where each part runs

| Part | Process | Output discipline |
| --- | --- | --- |
| Token pattern, validators, hover, completion | language server; `eligian check`; the `eligian mcp` process (in `eligian_check` and `eligian_compile`, under the existing compiler lock) | diagnostics only, no direct write |
| `buildRouteAction`, call sites | the compiler, in any of these processes | Effect results, no write |
| `starterFiles` | CLI, extension host, `eligian mcp` | returns strings |
| Brief engine and gate, `eligian_init` | `eligian mcp`. `eligian brief gate` is a child process of the client's hook | MCP: protocol frames only on stdout. `brief gate`: nothing on stdout |
| `generate-knowledge.ts` | build time (`tsx`) | writes `packages/cli/dist/docs` |
| `assert.ts` | the eval harness and vitest | returns results |
| Tour tests | vitest with jsdom in process (bundle), or the spawned real entry (smoke) | test output |

## Constitution check

| Principle | Status |
| --- | --- |
| I Simplicity first | One new source file, the token builder (about 15 lines), because the grammar alone cannot meet FR-040 (C-1). Everything else edits existing modules. |
| II / V / XX / XXV Testing, TDD | Each FR and SC has a failing-first spec (Test plan). The two baselines are recorded first. |
| III / XVII Effect | No throw added to the pipeline; no new Effect function or error. |
| IV Clear errors | Each new message names the fix: the suffix `play`, `play` set to `true`, or the known routes. |
| VI / VII Immutability | Pure functions; the layout scan stays immutable and shared. |
| IX Grammar | One optional keyword. `generated/` only through `pnpm langium:generate`. |
| XI Biome | `pnpm check` after each group. |
| XII No premature docs | This is the documentation phase; every text describes code that exists by then. |
| XIV Windows paths | Tests use `path.join` and `fs.mkdtempSync`. No new path logic. |
| XV Eligius research | Behaviour read from `dist/` and probed. |

No violations.

## Corrections and plan-level readings (found while planning)

- **C-1 The grammar alone breaks `play()` on the next line (probed).** With only `routeName=STRING (play?='play')?`, the suffix parses, but `navigate to route "a"` followed by `play()` on the next line gives a parser error: the suffix takes the name. This happens in a timeline, in an action and inside `if`. With a token pattern for `play` that does not match before `(`, all 36 probed forms parse with 0 errors: suffix, suffix plus next call, `play()` and `play("b", 3)` on the next line, suffix followed by `play()`, `run play()`, the verb `play`, `on play "#x" play`, `playful()`. `play(` then lexes as `ID`, which `ActionName` accepts (`packages/language/src/eligian.langium:511`). See module 1.
- **C-2 The "click plays" scenario cannot fail (probed).** As the spec writes it, the click comes right after the start, before the zero-length hub has ended. The presentation still plays then, so the chapter plays even without `play`: position 0.6 s after 600 ms. With `{ "wait": 300 }` before the first snapshot, the plain verb fails as it should (`position expected {"greaterThan":"hub","position":0}, got 0`), and `navigate "One"` still passes. SC-008, SC-010, SC-012, SC-013 and SC-020 all rely on it. **Amendment A-1.**
- **C-3 A looping hub and a media hub do not stop (probed).** With `using raf loop` or `using video from …` and no timed events, the chapter plays after a click with the plain verb, also after the wait. FR-040 and FR-045 warn "in that case the target is certain to stay stopped", which is false there. The same holds for a listener attached in `on leave`: it is clicked while another timeline runs (reasoned from the code, not probed; `audio` and `custom` were not probed either). **Amendment A-2.**
- **C-4 Two controller arguments already have their own literal check.** `addController("CanvasController", 3)` is `renderer-not-literal` (`packages/language/src/validators/operation-call/renderer-validator.ts:62-72`), and a wrong `PinnedLabelController` anchor is `invalid-pinned-label-anchor` (`frame-parameter-validator.ts:157-192`). FR-041 as written reports both a second time, on the same argument. **Amendment A-3.**
- **C-5 An approved view addition loses its approval when the header becomes 3.** Sections are evaluated with the file's one tree version (`packages/cli/src/mcp/brief/gate.ts:350-371`, `packages/cli/src/mcp/tools/brief.ts:1574`). The next write of a file whose main brief is unconfirmed records version 3 (`brief.ts:1937`), and then I6 is open in a section approved before this phase. FR-018 says it stays approved. Module 7 covers this too; SC-024 does not test it. **Amendment A-4.**
- **C-6 No assertion kind reads routes.** `ASSERTION_KINDS` (`packages/cli/src/mcp/evals/assert.ts:52-94`) has none. `operations.used: navigateToRoute` would reject a correct program that links its chapters with a menu and goes back with `navigate "Hub"`. So the eval needs one small kind, `routes.declared`. **Amendment A-5.**
- **C-7 `unknownRouteMessage` does not list the known routes.** It names only similar ones (`packages/language/src/validators/route-references.ts:133-154`). FR-043 needs the list, so its message is built next to it from the same `findSimilar`.
- **C-8 A program without any route** gets only `navigation-controller-without-routes` (`route-validator.ts:198`), not also `route-menu-unknown-route` for every `data-route`. One finding with the right fix is enough. FR-043 has no such exception today. **Amendment A-6.**
- **C-9 A `null` for `play`** counts as absent: the engine plays only on `play === true` (engine `:11603`), and `null` is how an author skips a positional argument. A constant (`@flag`) counts as not known, like every reference in `inferArgumentType`. FR-045 names only "absent" and `false`. **Amendment A-6.**
- **C-10 A value from a constant list that is not a string** (`scope` of `KeyboardController` given `3`) stays accepted, as for operations (`packages/language/src/compiler/operations/validation/parameter-types.ts:86-90`). FR-041 uses the same rules and does not change them.
- **C-11 `data-route` is compared as written.** The engine reads `getAttribute('data-route') ?? ''` without trimming, so `data-route=" one"` and `data-route=""` are unknown routes there too.
- **C-12 Class name roles reach further than FR-042 asks.** `argumentRole` also feeds action parameters and Go to Definition. After module 5, an action that passes its parameter to `currentClass` gets that parameter checked at its call sites. This is the existing rule of spec 056, not a new feature.
- **C-13 The index budget holds.** The no-argument reply of `eligian_docs` is 11,420 of 12,000 characters (measured). Diagnostics pages are not listed one by one, so only `map-routes` adds an entry. The other `map-*` entries take 136 to 255 characters.
- **C-14 The live tour feeds more tests than its own.** Two committed baselines hold its compiled result, and `mcp-brief-adopt.spec.ts` adopts a copy of it. All of them change with module 9; module 9 and the test plan say how.
- **C-15 Adoption of the routed tour gives fewer facts.** `astFacts` makes a navigation row only for `navigate "<timeline>"` (`adopt.ts`, guard `s.target !== undefined`; phase 2 FR-009), and a `NavigationController` is no interaction. So the routed tour has no S4 fact, S4 is asked, and `V6:Hub` is `none`. Digit keys never appear in V6: key interactions go to I2, only the others to V6. This phase keeps that behaviour, because new MCP tool behaviour is out of scope.
- **C-16 The adopted text of the suffix is in no FR.** `actionOf` (`adopt.ts:131`) writes the interaction into I2 and V6. Without the suffix there, the brief would misquote the code. **Amendment A-7.**

## Spec amendments required before tasks.md (gate)

These are corrections that keep the answers to Q1-Q7. Each goes into the FR / SC row before tasks.md is written.

- **A-1 ("Click plays", used by SC-008, SC-012, SC-013, SC-020; SC-010)**: the scenario starts with `{ "wait": 300 }`, before `{ "snapshot": "hub" }`, "so that the zero-length hub has ended and the presentation is stopped". SC-013 adds the negative control: "the same scenario on the hub of P-1 without `play` fails with a position error". SC-010 adds: "before each card click the test waits until the hub's `playState` is no longer `playing`".
- **A-2 (FR-040, FR-045, SC-013, SC-025)**: "a timeline that has no timed events and no duration" becomes "a `raf` or `custom` timeline with no timed events, no duration and no `loop`", and the call must not stand in `on leave`, whose listeners live on in the next timeline. SC-013 and SC-025 each add: 0 warnings with `loop`, 0 with a `video` hub, 0 in `on leave`.
- **A-3 (FR-041, SC-014)**: "the `renderer` of `CanvasController` and the `anchor` of `PinnedLabelController` keep their own checks and codes, and are not reported a second time". SC-014 adds: `addController("CanvasController", 3)` gives 1 `renderer-not-literal` and 0 `parameter_type`; an anchor `3` gives 1 `invalid-pinned-label-anchor` and 0 `parameter_type`.
- **A-4 (FR-018, SC-024)**: "an addition section approved before this phase stays approved, also after the file's header has become `- tree: 3`". SC-024 tests it: an unconfirmed main brief of an adopted presentation with an approved view section without I6; after an `answer` to the main brief the header says 3 and the section is still approved.
- **A-5 (FR-036, SC-020)**: "the assertion kind `routes.declared` (parameter `names`) checks `config.routes`", with a passing and a failing case in `mcp-evals-assert.spec.ts`.
- **A-6 (FR-043, FR-045, SC-014, SC-025)**: FR-043 adds "a program that declares no route gets only `navigation-controller-without-routes`". SC-014 adds the case: a menu, `data-route` in the layout and no route give 1 `navigation-controller-without-routes` and 0 `route-menu-unknown-route`. FR-045 says "absent, or the literal `false` or `null`", because the engine plays only on `true`. SC-025 adds: `null` gives 1.
- **A-7 (FR-040, SC-013)**: "the text that adoption writes into the brief for an interaction (I2, V6) contains the suffix". SC-013 adds, in `mcp-brief-adopt.spec.ts`: a key and a click interaction with `play` read `navigate to route "intro" play`.

## Project structure

### Documentation (this phase)

```
specs/061-routes/
├── roadmap.md                    # §7 follow-up (FR-037)
└── phase-4-docs-reach/
    ├── spec.md
    ├── plan.md                   # this file
    ├── tasks.md                  # next step of the workflow
    └── compliance.md             # build stage
```

### Source (touched; NEW marked)

```
LANGUAGE_SPEC.md  CHANGELOG.md  AGENTS.md  README.md
packages/{cli,extension}/README.md   examples/README.md
packages/language/src/
├── eligian.langium                              # (play?='play')?
├── eligian-token-builder.ts                     # NEW (C-1)
├── eligian-module.ts                            # parser.TokenBuilder
├── eligian-hover-provider.ts, hover/route-hover.ts
├── eligian-validator.ts                         # registrations
├── mcp.ts                                       # ROUTE_ACTION_PREFIX
├── compiler/ast-transformer.ts, compiler/transformers/{navigate-operations,operation-transformer}.ts
├── compiler/operations/host-operations.ts       # controllerSignature
├── css/{parameter-roles,context-detection}.ts
├── html/layout-elements.ts                      # routeNames
├── validators/{codes,route-validator,route-references}.ts
├── validators/operation-call/{parameter-validator,css-parameter-validator}.ts
└── starters/starters.ts
packages/cli/
├── scripts/generate-knowledge.ts                # configShapeChunk, intent table
└── src/
    ├── init.ts
    ├── mcp/tools/{init,brief}.ts
    ├── mcp/brief/{tree,scoped,gate,adopt}.ts
    ├── mcp/origin-rules.ts
    ├── mcp/evals/assert.ts
    └── mcp/knowledge/curriculum/                # map-routes.md NEW, 2 diagnostics pages NEW, pointers
packages/extension/snippets/eligian.json
examples/eligian-tour/{tour.eligian,layout.html,tour.css,storyboards/}
packages/language/src/compiler/__tests__/__fixtures__/configs-before/examples/eligian-tour/tour.eligian.json
packages/cli/src/__tests__/__fixtures__/mcp/brief/tour-baseline/compile.json
packages/cli/src/__tests__/__fixtures__/mcp/brief/personas/{detailed,vague}.json
packages/cli/src/__tests__/brief-helpers.ts                    # ApprovedBriefOptions.answers
evals/mcp/cases/deep-links{.json,.scenario.json,/brief.md}     # NEW
evals/mcp/cases/<5 cases>/brief.md, evals/mcp/personas/{detailed,vague}.json
packages/cli/src/__tests__/__fixtures__/mcp-solutions/deep-links/   # NEW
```

New spec files: `packages/language/src/__tests__/{language-spec-routes,language-spec-routes-blocks,navigate-to-route-play,controller-argument-types,route-menu}.spec.ts`; `packages/cli/src/__tests__/{bundler/tour-routes,tour-route-map,routes-authoring-rule,brief-tree-version-3}.spec.ts`. The CLI cases for `check` go into the existing `check-routes.spec.ts`, those for `smoke` into `routes-cli.spec.ts` (both spawn the real entry since phases 2 and 3).

## Module design

### 1. The suffix `play`: grammar and lexer (FR-040)

`InteractionStatement` (`packages/language/src/eligian.langium:557`):

```
verb='navigate' 'to' 'route' routeName=STRING (play?='play')?
```

The generated node gets `play: boolean`. NEW `packages/language/src/eligian-token-builder.ts`:

```ts
import { DefaultTokenBuilder, type GrammarAST } from 'langium';

/**
 * `play` directly before `(` is a call of an action named play, not the keyword. Without this,
 * the suffix of `navigate to route "a" play` would take the name of a `play()` on the next line.
 * Each comment has exactly one way to match: a looser pattern backtracks exponentially, and the
 * lexer is synchronous.
 */
const PLAY_KEYWORD =
  /play(?!(?:\s|\/\/[^\n\r]*[\n\r]|\/\*(?:[^*]|\*(?!\/))*\*\/)*\()/;

export class EligianTokenBuilder extends DefaultTokenBuilder {
  protected override buildKeywordPattern(
    keyword: GrammarAST.Keyword,
    caseInsensitive: boolean
  ): ReturnType<DefaultTokenBuilder['buildKeywordPattern']> {
    return keyword.value === 'play'
      ? PLAY_KEYWORD
      : super.buildKeywordPattern(keyword, caseInsensitive);
  }
}
```

- `buildKeywordPattern(keyword: Keyword, caseInsensitive: boolean): TokenPattern` is protected in Langium's `DefaultTokenBuilder` (`token-builder.d.ts:50`). `TokenPattern` is a chevrotain type, and chevrotain is not a dependency of the language package, so the return type is written as above (type-checked in a scratch file, with declarations).
- Registered in `EligianModule.parser` (`eligian-module.ts:91-93`) as `TokenBuilder: () => new EligianTokenBuilder()`. No TokenBuilder exists in the repo today.
- The pattern skips comments, so `play /* c */ ()` also stays a call. A line comment must take its line end (`\n` or `\r`, as in `SL_COMMENT`); one that ends the file cannot be followed by `(`.
- **Why this exact pattern**: the first draft used `\/\/[^\n]*` and `\/\*[\s\S]*?\*\/`. The lookahead must fail in the normal case, and that pattern can split a row of slashes in exponentially many ways, so an 80-character `////…` line after `play` would hang the language server and `eligian mcp`. Checked in the installed chevrotain 13.2 `Lexer`: 0 definition errors; `play()`, `play // c\n ()` (also with `\r\n`) and `play /** c **/ ()` lex as `ID`; `play\nplay()` as `play` then `ID`; 3,000 slashes and 3,000 lines `// a // b` take under 2 ms. The 36 parser cases of C-1 ran with the draft, so the tests of module 1 repeat them with this pattern.
- The grammar comment above the rule describes the suffix. Then `pnpm langium:generate`.

### 2. The suffix `play`: compiler (FR-040, FR-031)

`packages/language/src/compiler/transformers/navigate-operations.ts`; today `routeActionName(routeName: string): string` (`:195`) and `buildRouteAction(routeName: string, sourceLocation: SourceLocation): EndableActionIR` (`:351`):

```ts
/** `__route__<name>`, or `__route__<name>:play`; a route name cannot contain ':' */
export function routeActionName(routeName: string, play = false): string {
  return `${ROUTE_ACTION_PREFIX}${routeName}${play ? ':play' : ''}`;
}
export function buildRouteAction(
  routeName: string,
  sourceLocation: SourceLocation,
  play = false
): EndableActionIR; // operationData: play ? { routeName, play: true } : { routeName }
```

- `:` is outside `ROUTE_NAME_PATTERN` (`validators/route-validator.ts:47`), so no route name can give the same action name. Other generated names already hold spaces and symbols (`__nav__Timeline & Time`).
- Both call sites pass `interaction.play`: `compiler/ast-transformer.ts:223-229`, which removes duplicates by name, and `compiler/transformers/operation-transformer.ts:415-421`.
- `eligian-map.ts:330` tests `startsWith(ROUTE_ACTION_PREFIX)` and keeps working.
- `packages/language/src/mcp.ts` exports `ROUTE_ACTION_PREFIX` (`compiler/constants.ts:37`); the exact list in `mcp-entry.spec.ts` gets the name.
- `packages/cli/src/mcp/brief/adopt.ts:131` (`actionOf`) appends ` play` when the interaction has it (A-7). `interactionText` calls `actionOf` for the route form, so I2 and V6 both get it.

### 3. The suffix `play`: IDE (FR-040)

- **Hover**: in block 2.4c (`eligian-hover-provider.ts:212-219`), when the leaf is `GrammarUtils.findNodeForProperty(node.$cstNode, 'play')` of an `InteractionStatement` with a `routeName`, return a new `buildRoutePlayHover()` from `hover/route-hover.ts`, where the route hover is: plays from the route, whatever the play state is; without it a stopped presentation stays stopped.
- **Completion**: the default Langium completion runs after the closed string. A test pins that it offers `play`. If the keyword filter hides it, allow it there; no other change.
- **Formatter** and **TextMate**: `play` is already a spaced keyword (`lsp/format-rules.ts`) and is already in the verb pattern of `syntaxes/eligian.tmLanguage.json`, which excludes a following `(`. Tests only.

### 4. The warning `route-navigation-stays-stopped` (FR-040, FR-045, A-2)

In `packages/language/src/validators/route-validator.ts`:

```ts
/** The timeline body `node` stands in, when it ends at once and nothing restarts it. */
function stoppedHubOf(node: AstNode): Timeline | undefined;

checkStoppedNavigation(interaction: InteractionStatement, accept: ValidationAcceptor): void;
```

- `stoppedHubOf` finds `AstUtils.getContainerOfType(node, isTimeline)`. It returns the timeline only when `events.length === 0`, `duration` is undefined, `loop` is false, `mapProviderToTimelineType(provider)` is `'animation'` (`config-builder.ts:580`; `scroll` always has a duration), and the call is not in a `TimelineLifecycle` with `kind === 'leave'` (`eligian.langium:655`).
- A verb or call inside an action has no timeline as container, so actions and libraries give nothing, as FR-040 and FR-045 ask. `with`, `if` and `for` are climbed through.
- `checkStoppedNavigation`: `routeName` set, `play` false, the route found in `programRoutes(program: Program): readonly RouteDeclaration[]` (`compiler/transformers/route-times.ts:31`), and that route's timeline has `events.length > 0`. Reported on the statement. An unknown name is left to `route-unknown`.
- FR-045 goes into the existing `checkNavigationController(call: OperationCall, accept): void` (`:198`), after its "no routes" branch: `args[1]` absent, `false` or `null` (C-9, A-6), and some route of the program lies on a timeline with events. Reported on the call.
- Messages:
  - verb: `This timeline ends at once, so '<route>' stays stopped at its start: navigate to route keeps the play state. Add the suffix play: navigate to route "<route>" play`
  - menu: `This timeline ends at once, so a chapter opened from this menu stays stopped at its start. Set play to true: addController("NavigationController", true)`
- Registration: `InteractionStatement: [v.route.checkRouteReference, v.route.checkStoppedNavigation]` (`eligian-validator.ts:301`).

### 5. Literal arguments of `addController` (FR-041, FR-042, A-3)

**Signature adapter**, in `compiler/operations/host-operations.ts` next to `controllerMetadata(name: string, context: AstNode | undefined): ControllerMetadata | undefined` (`:149`):

```ts
/** The parameters of the controller `name` as an operation signature, for the type checks. */
export function controllerSignature(
  name: string,
  context: AstNode | undefined
): OperationSignature | undefined;
```

- An Eligius controller: each parameter's `type` string is split on `|`; a list of `{ value }` is passed on. The type tags in use are array, boolean, className, eventName, htmlContent, labelId, languagecode, number, object, string, url, `array|string` and one value list. All are known to `isTypeSingleCompatible` (`parameter-types.ts:110`).
- A host controller: `hostSignature(declaration: HostOperation | HostController): OperationSignature` (`:80`) of `findHostController(name, context)` (`:106`). Not `controllerMetadata`: it keeps only the first type of an untyped parameter (`:163`).
- An Eligius name wins over a host name, as in `controllerMetadata`.

**Type check**, in `ParameterValidator.checkParameterTypes(operation, accept)` (`validators/operation-call/parameter-validator.ts`), which returns early for `addController` today:

- Take the signature from a literal `args[0]`, then call `validateParameterTypes(signature: OperationSignature, args: any[]): ParameterTypeError[]` (`parameter-types.ts:184`) with `operation.args.slice(1)`.
- Report as today, with `index: error.parameterIndex + 1`.
- Skip the arguments of A-3 through a small constant next to the check: `{ CanvasController: 'renderer', PinnedLabelController: 'anchor' }`.
- An unknown controller or a wrong number of arguments stays with `checkControllerCall` (`label-parameter-validator.ts:55`). Extra arguments are not looked at, because the loop ends at the last parameter.

**Class names**, in `css/parameter-roles.ts`: the private `operationParameterRole(name, index, context)` (`:31`) becomes `operationParameterRole(call: OperationCall, index: number)`. For `addController` with a literal name and `index > 0` it reads `controllerSignature(...).parameters[index - 1]`. Its two callers, `argumentRole` (`:50`) and `parameterRoles`, already have the call.

- `checkClassNameParameter(operation, accept)` (`css-parameter-validator.ts:71`): for `addController` the indices come from `argumentRole(operation, i) === 'className'`. The registration of the CSS imports, the message and `unknown_css_class` do not change.
- `detectCompletionContext(context)` (`css/context-detection.ts`): `addController` takes the same branch as an action call, which asks `argumentRole(call, argumentIndexAt(call, offset))`. A controller name or label id is answered earlier, by `resolveStringLiteralCompletion` (`eligian-completion-provider.ts:166`), so nothing overlaps. `itemTemplate` has no role and gets no classes.

### 6. The warning `route-menu-unknown-route` (FR-043, FR-044)

- `LayoutElements` (`packages/language/src/html/layout-elements.ts:13`) gets `readonly routeNames: ReadonlySet<string>`, filled in `onopentag` from `attributes['data-route']` as written (C-11). `scanLayoutElements(html: string): LayoutElements` (`:21`) keeps its signature. `scan` caches by text (`css/selector-sources.ts:24`), and the set holds only what the text says, so two programs that share a layout cannot share a finding.
- In `checkNavigationController`, only when the program has routes (C-8, A-6): `layoutElementsOf(services, program, documentUri): LayoutElements | undefined` (`selector-sources.ts:38`) reads the HTML registry first, so an edited layout counts. One warning per unknown name, on the call. No layout, or an unreadable one, gives nothing.
- `route-references.ts` gets `unknownMenuRouteMessage(name: string, routes: readonly string[]): string`: `The layout has data-route="tow", which names no route of this program, so the menu fails at runtime. Known routes: 'hub', 'one'.`, plus the did-you-mean of `unknownRouteMessage` when `findSimilar` finds one.
- A library has no program (`getProgram` is undefined), so it gives nothing, as today.
- `validators/codes.ts:170-180` gets both codes as `'validator'`. `diagnostic-code-registry.spec.ts` lists them.

### 7. Brief: question I6 (FR-014, FR-015, FR-018, A-4)

`packages/cli/src/mcp/brief/tree.ts`: `TREE_VERSION = 3` (`:9`), the comment "64" (`:868`) becomes 65, I3's `docs` gain `map-routes`, and after I5:

```ts
{
  id: 'I6',
  title: 'Does each view get a link of its own, a URL that opens the presentation there?',
  shape: YES_NO,
  needs: ['S2'],
  reads: ['S2'],
  appliesWhen: moreThanOneView,
  when: 'more than one view',
  docs: [...EVENTS, 'map-routes'],
  since: 3,
}
```

**Main briefs** need no code. `evaluate(tree, brief, facts)` (`engine.ts:584`) keeps a confirmed brief under its own version, and `recordedTreeVersion(tree, brief, facts, current)` (`:598`) writes 3 for the others.

**View additions**: `scoped.ts` puts `'I6'` in `SCOPE_IDS.view` after I4, `scopedTree` filters it with I4 (`viewsWith(scope.name, context) > 1`), and `overrides` gives it `{ appliesWhen: ALWAYS, when: 'always' }`. The header comment follows.

**Which version a section is evaluated under** (C-5), in `gate.ts`:

```ts
/**
 * The tree version an addition section is evaluated under. A view section without an approval
 * counts under the current tree, so it is asked I6; one approved without I6 stays approved,
 * whatever the file's header says. `facts` are the section's own: its heading, its `views` and
 * the signer. Without a signer no approval verifies.
 */
export function sectionTreeVersion(
  kind: AdditionKind,
  tree: readonly Question[],
  section: BriefState,
  facts: Facts
): number;
```

- Language and host-module: `section.treeVersion`, as today.
- View: when the section has an approval and `evaluate(tree, { ...section, treeVersion: Math.min(section.treeVersion, 2) }, facts).state` is `'approved'`, that version; else `TREE_VERSION`.
- A section approved with an answered I6 has an HMAC over that answer, so it does not verify under 2 and is evaluated in full: still approved.
- `evaluateAddition` (`gate.ts:350`) uses it, which covers its six callers (`gate.ts:455`, `:596`; `tools/brief.ts:1106`, `:1123`, `:1651`, `:1710`). It passes the `scopedFacts` it builds, which carry the caller's signer.
- `additionFrame` (`tools/brief.ts:1546`) must use the same function for `brief.treeVersion`, but today it gets only `plain`, the facts without a signer. With those, `statusOf` (`engine.ts:300-309`) calls every signature invalid, and the tool would ask I6 in a section that the gate calls approved. So it gets the signer that is known at the call (`tools/brief.ts:1794`, in scope at `:1845`):

```ts
function additionFrame(
  scope: AdditionScope,
  brief: BriefState,
  plain: Facts,
  signer: Signer | undefined,
  context: ScopeContext,
  action: BriefParameters['action']
): Frame;
```

  Inside, the closure of `facts` becomes a local `factsOf(signer)` (`withSigner(plain, signer)` plus `section` and `views`). The version is `sectionTreeVersion(scope.addition, tree, state, factsOf(signer))`, and `Frame.facts` stays `factsOf`, for the key that a signing call creates later. Without a key nothing can be approved, and both sides use `TREE_VERSION`.

**Fixtures**: I6 = `no` in the five briefs with more than one view (`audio-lyrics`, `keyboard-deck`, `port-from-json`, `three-chapters`, `video-subtitles`) and in both sets of persona sheets, for `detailed` and `vague`: `evals/mcp/personas/` (with `mode: "states"`) and `packages/cli/src/__tests__/__fixtures__/mcp/brief/personas/`. `evals-interview.spec.ts` requires equal keys and values in the two sets, and the driver throws for an asked id without an entry. `terse` has one view.

**Tables of answers in the tests** that need an I6: `CANONICAL` (`brief-values.spec.ts`), `fixedValue` (`mcp-brief-adopt.spec.ts`), `outroValues` (`mcp-brief-additions.spec.ts`), and the two-view answers of `brief-tool.spec.ts:103`, `brief-signoff.spec.ts:126` and `evals-interview.spec.ts:747`.

### 8. Starter and `eligian_init` (FR-016, FR-017)

- `StarterOptions` (`packages/language/src/starters/starters.ts:23`) gets `readonly routes?: boolean`. `starterFiles(name, options = {}): Record<string, string>` (`:81`) calls `chapters(title, options.routes ?? false)`; the other three ignore it.
- In `chapters`, only `main.eligian` and `layout.html` differ. Routed:
  - `route "hub" at 0s unlisted`, `route "chapter-1" at 0s label "Chapter 1"`, `route "chapter-2" at 0s label "Chapter 2"`;
  - the card container gets `id="cards"`, and the buttons get `data-route`;
  - the hub has `with "#cards" { addController("NavigationController", true) }` and one removal in `on leave`, in place of two listeners and their clean-up;
  - the back buttons and Escape use `navigate to route "hub"`;
  - each chapter gets `on key "space" toggle` and one more `removeControllerFromElement("KeyboardController")`.
- `InitOptions` (`packages/cli/src/init.ts`) gets `readonly routes?: boolean`; `runInit(directory: string, options: InitOptions): Promise<InitOutcome>` (`:55`) passes it on. `eligian init` never sets it.
- `GoverningBrief` (`gate.ts:77`) gets `readonly routes: boolean`, set in `governanceOf` with `answeredValue(evaluation, 'I6') === true`. A yes/no value is a boolean in its canonical form (`values.ts:187-190`).
- In `mcp/tools/init.ts` `handle`, the gate result is read before the files are made:

```ts
const approved = gate?.input.brief;
const routes = approved?.state === 'approved' && approved.routes;
const files = starterFiles(params.template, { title, routes });
// … runInit(target, { …, routes })
```

  One value feeds both calls, so the files and the record entry (`writtenEntry`) cannot differ.

### 9. The tour (FR-020 to FR-024)

| Route | Timeline | Card | Digit |
| --- | --- | --- | --- |
| `hub` (unlisted, first) | Hub | none | none |
| `timeline-and-time` | Timeline & Time | `#card-ch1` | 1 |
| `actions` | Actions | `#card-ch2` | 2 |
| `logic` | Logic | `#card-ch3` | 3 |
| `power-tools` | Timeline Power Tools | `#card-ch4` | 4 |
| `files-and-imports` | Files & Imports | `#card-chf` | 5 |
| `engine-reach` | Engine Reach | `#card-ch5` | 6 |
| `the-editor` | The Editor | `#card-ch6` | 7 |
| `the-command-line` | The Command Line | `#card-chc` | 8 |

- **Hub** (`tour.eligian:177`): the eight click lines become `with "#hub-cards" { addController("NavigationController", true) }`. The digit keys become `on key "<n>" navigate to route "<name>" play`. `hubUnwire()` (`:149`) removes one `NavigationController` in place of eight listeners; the eight `KeyboardController` removals stay. The two comments there and the title of the `mcp-example hub-navigation` marker (`:176`) follow.
- **Chapters**: the back button and Escape (`:226`, `:339`, `:442`, `:559`, `:680`, `:797`, `:946`, `:1152` and the line after each) use `navigate to route "hub"`. Space already toggles in every chapter.
- **New beat** in *Engine Reach* (`:788`): one more `sequence` item before the recap, which reveals the code block `#c5-code-deeplink` (`route "logic" at 0s`) and the effect block `#c5-fx-deeplink` (`<a href="#/logic">#/logic</a>`). It becomes `b11`, the recap `b12`, and the duration `b12.start + 8s`.
- **`layout.html`**: `data-route` on the eight cards (`:43-50`); the snippets at `:556-560`, `:562`, `:599`, `:723-726` and `:952`; `#progress-fill` (`:1470`) gets `style="pointer-events: none; width: 0%;"`. The demos of chapter 07 keep their lesson (completion, rename and "did you mean" on `navigate`) with `"#to-logic"` in place of `"#card-ch3"`.
- **`tour.css`**: the beat map (`:1743-1753`; the recap's `--beat` goes from 11 to 12), the anchors of the new blocks and the callout list for narrow screens.
- **Texts**: beat 4's narration, `storyboards/chapter-06-engine-reach.md`, the chapter 07 storyboard, `examples/README.md`.
- **Two baselines** hold the tour's compiled result and are written again after the last edit of `tour.eligian`. Until then `origin.spec.ts` and `mcp-brief-additions.spec.ts` must pass unchanged: that proves that groups 2 to 4 changed no config. Both are written by a throwaway `tsx` script outside the repo:
  - `configs-before/examples/eligian-tour/tour.eligian.json` gets the result of the exported `compileForBaseline(file: string): Promise<string | undefined>` (`config-baseline.ts`). Not `--write`: that clears the directory and captures the whole corpus, which today adds programs that have no baseline (`examples/canvas-globe`, `origins/`, `routes/` and others).
  - `tour-baseline/compile.json` gets the second call of `BASELINE_CALLS`, made as `main` of `scripts/capture-tour-baseline.ts` makes it (a copy of the tour, `startInMemoryServer`), through its exported `normalizeBaseline` and `baselineText`, then `biome format --write`. The script itself refuses, because `packages/cli/src` differs from `5e47ea9`; it and its guard do not change. `check.json`, `fmt.json` and `smoke.json` must still match.
  - The diff of `compile.json` is read before it is accepted: only the *Engine Reach* duration and action count, the list of generated actions (`__route__…` for `__nav__…`), the operation counts, `NavigationController`, `chars` and what follows from the edits of module 9. `git status` shows no other file under the two baseline directories.

### 10. LANGUAGE_SPEC (FR-001 to FR-005)

- New `#### Routes` in 6.1, after "Interactions" and before 6.2, in this order: declaration, options and compiled `routes` entry, home route, the eleven codes, the verb and `play`, the URL, the authoring rule with the wrong and the right program. The two programs are introduced by the lines "Wrong: …" and "Right: …", which the tests look for.
- The wrong and right programs are those of P-9: a hub, then a timeline whose beat ends before the route's time.
- The verb table in "Interactions" gets the row `navigate to route "<name>" (play)?`. The "Compiles to" list names `__route__<name>`.
- 2.4 gets `route`, `to`, `label`, `key` and `unlisted` in the keyword block, and in the category bullets as contextual.
- Appendix A gets `RouteDeclaration` in `Timeline` (`:4163`) and an `InteractionStatement` rule, which it does not have today.
- 11.2 gets `routes`; the `NavigationController` row of 8.1.1 links to "Routes".
- The version is 1.11.0 in the header, in "Recent Changes" and as the first row of Appendix C.

### 11. `eligian_docs` (FR-010 to FR-013)

- NEW `curriculum/map-routes.md`, written in full in group 3, because I3 and I6 name it in `docs` and `brief-tree.spec.ts` looks every docs id up in a fresh index: 300 to 1500 words, a card of at most 150 characters (C-13), `see: runtime-engine-lifecycle, map-events-and-interactions, map-controllers`. Sections: declare, navigate, menu, URL and history, what a deep link shows (wrong and right), smoke. At least one compiled probe, against `curriculum/probe-assets`.
- Pointers, with the measured size of each chunk (limit 1500 words):

| Chunk | Words today |
| --- | --- |
| `map-controllers` | 491 |
| `map-events-and-interactions` | 624 |
| `runtime-engine-lifecycle` | 881 |
| `map-program-and-config` | 923 |
| `presentation-patterns` | 950 |
| `decisions` | 953 |

- The `NavigationController` card has 107 of 120 words and the `navigateToRoute` card 92, so the pointer goes into the body, not the card. The false sentences of FR-013 are rewritten: `check` now sees the types, the class name and unknown `data-route` names.
- The eleven route code pages get `See map-routes.` within their 120-word budget. `route-home-not-at-start` is the tightest (104 words with front matter).
- `packages/cli/scripts/generate-knowledge.ts`: a line about `routes` and `routeHistory` in `configShapeChunk()` (`:1078`), and a row for `navigate to route` in the intent table (`:982-1001`).
- `ROUTE_RULE.docs` (`packages/cli/src/mcp/origin-rules.ts:88`) becomes `map-routes`.

### 12. Evals (FR-031, FR-036, A-5)

- `interactions.listener` (`packages/cli/src/mcp/evals/assert.ts:955-971`): the filter of generated names also drops `ROUTE_ACTION_PREFIX`, imported from `@eligian/language/mcp`.
- New kind `routes.declared`, parameters `{ names: Strings }`: passes when `config.routes` has every name; the detail lists the missing ones. It is added to `ASSERTION_KINDS` (`:52`), `PARAMETERS` (`:116`) and the checks.
- Case `deep-links`, modelled on `three-chapters`: a hub and three chapters. The prompt fixes the timeline names, the element ids and the route names, and says that opening a chapter's link must show that chapter and that a chapter opened from the hub plays.
  - Assertions: `timelines.count`, `routes.declared`, `controllers.balanced`, `storyboard.exists`, `storyboard.beatsCovered`, `beats.min`.
  - Scenario: "click plays" of A-1 on the first chapter, back to the hub, then the second chapter.
  - `brief.md`: I6 = `yes`, `- tree: 3`.
- The reference solution goes into `SOLUTION_PARTS[0]` (`mcp-solutions-harness.ts:45`), which has two entries. The mutants go next to the other negative controls in `mcp-solutions-3.spec.ts`: one with `navigate "<timeline>"` and no routes (fails `routes.declared`), one with the menu's `play` set to `false` (fails the scenario).
- `eval-cases.spec.ts`: 16 cases, 14 briefs, the coverage row. `mcp-solutions-brief.spec.ts`: 14.

### 13. Snippets, READMEs, CHANGELOG, AGENTS.md, roadmap (FR-030, FR-032 to FR-035, FR-037)

- `packages/extension/snippets/eligian.json`: `Route` (prefix `route`: `route "${1:chapter-1}" at ${2:0s} label "${3:Chapter 1}"`) and `Navigate to route` (prefix `navigate to route`: `on click "${1:#card-1}" navigate to route "${2:chapter-1}" play`). The spec that expands every snippet puts a program snippet next to a timeline (`timeline-events.spec.ts:147-160`), so these two get a wrapper: a timeline body, and `on enter`.
- `packages/cli/README.md`: `#/` in "Standalone Bundle" (`:84`) and "Work in the Browser" (`:170`); the `data-route` limit in the `--timeline` text (`:274`).
- `README.md` and `packages/extension/README.md`: one line each on routes and deep links in the feature lists.
- `CHANGELOG.md` "Unreleased": a new `### Added` with spec 061; the 4.5.0 bullet loses "cannot declare routes yet" and "do-not-use".
- `AGENTS.md`: the `check:examples`, `eligian init`, `eligian dev` and `--determinism` lines, the duration of `smoke:examples:determinism` as the build measures it, and a "Routes" entry in "DSL features".
- `specs/061-routes/roadmap.md` §7: the Eligius follow-up of FR-037.

## Data and generation

| Artifact | Input | Generator | Output | Drift test |
| --- | --- | --- | --- | --- |
| Parser, AST, TextMate output | `eligian.langium` | `pnpm langium:generate` | `packages/language/src/generated/` | `typecheck`; `textmate-grammar.spec.ts` |
| Knowledge docs | `curriculum/`, the grammar, `STARTERS`, `TREE`, tour markers | `pnpm -C packages/cli generate:knowledge`, part of every CLI build | `packages/cli/dist/docs` (not committed) | `mcp-knowledge.spec.ts`: probe count 17, 65 questions, budgets, index size |
| Baseline: tour config | `tour.eligian` | `compileForBaseline`, throwaway script (module 9) | `configs-before/examples/eligian-tour/tour.eligian.json` | `origin.spec.ts` |
| Baseline: tour through MCP | a copy of the tour | the `eligian_compile` call of `BASELINE_CALLS`, throwaway script (module 9) | `tour-baseline/compile.json` | `mcp-brief-additions.spec.ts` |
| Probe snapshots | probes of `map-routes` | vitest | `__snapshots__/probes/map-routes-<n>.json.snap` | the same spec |
| Baseline: starters | `starterFiles(name, { title: 'Demo Talk' })` at `095e9d5` | `starters.spec.ts` | its `__snapshots__/` | the same spec. This phase never updates it |
| Baseline: verb without `play` | a fixed program, compiled at `095e9d5`, through `normaliseIds(value: unknown): Json` (`compiler/__tests__/config-baseline.ts:25`) | `navigate-to-route-play.spec.ts` | its `__snapshots__/` | the same spec. This phase never updates it |

**The baselines of the starters and of the verb are the first task**, before any edit to `starters.ts`, the grammar or the transformer. A later `vitest -u` must not touch them; the compliance check compares `git diff` of both files with the first task's version.

## Test plan

"New" files do not exist yet. Each new assertion is written first and seen to fail, except where marked (reg), which only guards against a regression.

| FR / SC | Spec file | Tests and assertions |
| --- | --- | --- |
| FR-001, 002, 004, 005 / SC-001, 003 | new `language-spec-routes.spec.ts` (language) | `describe('Routes')`: the slice by heading, each required term, every code from `DIAGNOSTIC_CODES` that starts with `route-` plus `navigation-controller-without-routes` (count 11), the two example lines, the table row. `describe('the rest')`: 2.4 tokens, Appendix A rules, 11.2, 8.1.1 link, version. Helpers copied from `language-spec-canvas.spec.ts`. |
| FR-001, 003 / SC-002 | new `language-spec-routes-blocks.spec.ts` | Every `eligian` block: fragments parse, programs check 0/0 in a temp directory. The `routes` JSON equals `compileWithMap(...).config.routes`. |
| FR-003, 010 / SC-021 | new `routes-authoring-rule.spec.ts` (cli) | Real entry on the examples of both documents: `check` 0/0, `smoke` exit 0; `--determinism` exits 0 for the right one, 1 for the wrong one with `position-nondeterministic`, the route's time and `after the route path`. |
| FR-010 to 013 / SC-004 to 006 | `mcp-knowledge.spec.ts`, `mcp-docs.spec.ts`, `mcp-compile.spec.ts` | `map-routes` in `FR_039_CHUNKS`, probes 17, the phrases of SC-004, pointers in each named chunk, `config-shape`, the intent row, the false sentences gone; three searches with `map-routes` in the first 3 hits; index ≤ 12,000 characters. `mcp-compile.spec.ts`: `expect(result.explain!.rules.route.docs).toBe('map-routes')`, as a literal: the existing cases compare `ROUTE_RULE` with itself and would pass with the old value. |
| FR-014, 015 / SC-007 | `brief-tree.spec.ts`, `brief-engine.spec.ts`, `brief-values.spec.ts`, `brief-file.spec.ts`, `mcp-brief-interview.spec.ts`, `evals-interview.spec.ts`, new `brief-tree-version-3.spec.ts` | 65 questions, sizes with I = 6, shape and applies-when rows, `since`. Confirmed briefs of version 1 and 2 stay confirmed. Through `eligian_brief` (in-memory server, tree not mocked): I6 in the round of `status`, then `- tree: 3` after `answer`. A canonical I6. The three personas complete: `detailed` 72 instances (71 today) with I = 5, key counts 72 and 51, and the only rejection is still the planned S3 of `vague`. |
| FR-018 / SC-024, A-4 | `brief-scoped.spec.ts`, `brief-tree-version-3.spec.ts` | I6 present with two views, absent with one, absent for a language and a host module. Sections without I6: unconfirmed and confirmed have it open, approved stays approved, also after the header became 3. The approved section is signed in the test with the engine's `confirm` and `approve` over its tree-2 evaluation and the server's key. For header 2 and header 3 the test asks both sides: `eligian_brief` `status` with `scope: { addition: 'view', name }` replies `state: approved` and an empty round, and the gate (`eligian_check` on a program with that view) lets the call run. |
| FR-016 / SC-008 | `starters.spec.ts`, `init.spec.ts` | Baseline equality (reg) for four starters without the option and three with it. Routed variant: check 0/0, formatted, `--determinism`, `config.routes`, Space toggles, "click plays". |
| FR-017 / SC-009 | `mcp-init.spec.ts` | Approved with I6 yes and no, I6 no with `chapter-menu`, only confirmed, no brief, `blank`. Uses `approvedBrief` (`brief-helpers.ts`), whose `ApprovedBriefOptions` gets `answers?: Persona['answers']`, laid over the persona's answers: no sheet answers I6 with yes. The cases use `detailed` with I6, and where needed I3, replaced. The record entry lists the timelines. |
| FR-020 to 022 / SC-012 | new `tour-route-map.spec.ts` | The table of module 9 written out in the test, against the compiled config and `scanLayoutElements`-style parsing of `layout.html`. Two scenarios with the real entry. |
| FR-023 / SC-011 | `tour-route-map.spec.ts`, `tour-beat-map.spec.ts` | One `a[href="#/logic"]`, both blocks in the same beat, before the recap; no old snippet text. |
| FR-020 to 023 / SC-010 | new `bundler/tour-routes.spec.ts` | One `createBundle` in `beforeAll`, a fresh jsdom page per case, with `stubMissingBrowserApis(window)` and `installCanvasContexts(window)` before the bundle runs. Cases with `it.each`: 8 links, 8 cards (after the hub stopped, A-1), Back and Forward, the link in the beat, 2 s of playback. Pattern: `bundle-routes.spec.ts`. |
| FR-024 / SC-011 | gates | The four example scripts exit 0; `git diff 095e9d5 -- packages/cli/src/smoke` is empty. |
| FR-030, 032 to 034, 037 / SC-016, 017, 023 | no spec file | Checked with `grep` in the compliance stage, quoted verbatim. |
| FR-033 / SC-022 | `routes-cli.spec.ts` | Real entry: `--timeline Hub` exits 1 with `names an unknown route`; all nine names exit 0. |
| FR-031, 036 / SC-019, 020 | `mcp-evals-assert.spec.ts`, `eval-cases.spec.ts`, `mcp-solutions-*.spec.ts` | The generated name does not count, also when an action has it; `routes.declared` passes and fails; 16 cases; the solution passes the gate; both mutants fail. |
| FR-035 / SC-018 | `timeline-events.spec.ts` | 11 snippets, 0 errors in their wrapper. |
| FR-040 / SC-013 | new `navigate-to-route-play.spec.ts`, `textmate-grammar.spec.ts`; `routes-cli.spec.ts` | Baseline equality (reg), `play: true`, 4 distinct names, `play()` on the next line (also with a comment between), formatter, completion, hover. The verb `play` and the suffix, each followed by an 80-character line of slashes and by 50 lines of block comments, parse with 0 errors in under 1 s. `mcp-brief-adopt.spec.ts`: the program of `a route key interaction reads as navigate to route` also with `play` on the key and on the click (A-7). Warning: 1 for P-1, 0 for each excluded case including `loop`, `video` and `on leave`. Scenario passes with `play` and fails without. |
| FR-045 / SC-025 | `navigate-to-route-play.spec.ts` | 1 for absent, `false` and `null`; 0 for `true`, `$globaldata.x`, a timed event, no route on a timeline with events, a call in an action or a library. |
| FR-041 / SC-014 | new `controller-argument-types.spec.ts` (language) | P-2's arguments, `MutationObserverController`, typed and untyped host controllers, A-3's two cases, index of the reported argument. |
| FR-042 / SC-014 | `controller-argument-types.spec.ts` | `unknown_css_class` with suggestions; completion inside `currentClass` and not inside `itemTemplate`. CSS specs stay in a file of their own. |
| FR-043, 044 / SC-014 | new `route-menu.spec.ts` (language), `check-routes.spec.ts` | Known routes in the message, did-you-mean, unlisted, no menu, no layout, no route at all (A-6). Layout: `HTMLRegistry.registerImports(documentUri, layoutUri)`, `updateHTMLFile(layoutUri, { content, errors: [] })` with the wrong name, validate, `updateHTMLFile` with the right one, validate again. `documentUri` is the validator's `program.$document.uri.toString()`. Without `registerImports`, which only the extension's server calls, the check would read the file on disk. One `check --format json` over two programs with one layout, in both orders, 1 warning. |
| SC-015 | gates | See Build integration. |

Existing specs that must change with the code: `mcp-entry.spec.ts`, `diagnostic-code-registry.spec.ts`, `brief-gate.spec.ts` (builds a `GoverningBrief`), `brief-tool.spec.ts`, `brief-signoff.spec.ts`, `mcp-brief-additions.spec.ts`, `mcp-brief-adopt.spec.ts`, `brief-values.spec.ts`, `brief-file.spec.ts` and `mcp-brief-interview.spec.ts` (through the persona fixtures), `evals-interview.spec.ts` and `brief-tool-tree-version.spec.ts` (it mocks `TREE_VERSION`). `origin.spec.ts` and the tour case of `mcp-brief-additions.spec.ts` keep their code and get new baselines (module 9). A changed expectation must follow from I6, a new code, or the tour change of module 9, nothing else.

`mcp-brief-adopt.spec.ts` reads the live tour, so group 5 changes these expectations (C-15):

| Today | With the routed tour |
| --- | --- |
| `:119` navigation rows from the hub to every chapter and back | `navigation` is empty. The I2 facts have `{ key: '<n>', action: 'navigate to route "<name>" play' }` for the eight digits and `Escape` with `navigate to route "hub"`. Rows from `navigate "<timeline>"` stay covered by the `action-nav` case |
| `:255` the fact ids contain S4 | without S4. The `action-nav` facts get the S4 assertion, so its canonical shape stays checked |
| `:288`, `:654` `V6:Hub` contains `on click "#card-ch1" …` | `V6:Hub` is `none`; `V6:Logic` contains `on click "#c3-to-hub" navigate to route "hub"` |
| `:692` C3 `keyboard` conflicts with S4 | conflicts with C3 and `V6:Logic` among its ids, because the clicks on the back buttons are V6 facts; the S4 conflict stays covered by the unit case at `:375` |
| `fixedValue` has no S4 | gets an S4 row from the first to the second view, because S4 is now asked |

## Build integration

- **No change** to `package.json` scripts, `esbuild.mjs`, package exports or `files`. `dist/docs` is already packed. `@eligian/language/mcp` exists as an export; it gains one name.
- **CHANGELOG** and **README** entries: module 13.
- **Order of builds**: `pnpm langium:generate`, then `pnpm -C packages/language build`, then `pnpm -C packages/cli build` before CLI specs.

| Gate | When |
| --- | --- |
| `pnpm typecheck`, `pnpm typecheck:tests`, `pnpm run ci` | after every group |
| `pnpm exec vitest run <files>` in the touched package | after every group |
| `pnpm effect:check` | after groups 2, 4 and at the end |
| `check:examples`, `fmt:examples`, `smoke:examples` | after groups 2, 3 and 5 |
| `smoke:examples:determinism` | after group 5 |
| `pnpm build`, `pnpm test`, `pnpm test:coverage:ci`, all example gates | last group (SC-015, SC-011) |

`pnpm evals:mcp --case deep-links --runs 3` is recorded as `pending user` (R-6).

## Order

1. **Baselines**: both snapshots, on unchanged code.
2. **Suffix**: modules 1 to 3.
3. **Checks and the chunk**: modules 4 to 6 with their two diagnostics pages, so that every code has a page in the same group, and the complete `map-routes.md` with its probe, snapshot, kind entry and probe count. It holds the two example programs of the authoring rule.
4. **Brief and starter**: modules 7 and 8. Module 7 needs the chunk of group 3, because `brief-tree.spec.ts` requires every docs id in the index. Only the `starters.ts` part of module 8 can run in parallel with group 3; the rest needs I6.
5. **Tour**: module 9. It needs group 2 (digit keys with `play`) and group 3 (the new checks must find nothing). `mcp-brief-adopt.spec.ts` is edited here and in group 4, so the two do not overlap. The two tour baselines come last.
6. **Texts**: modules 10, 13 and the rest of 11 (pointers, cards, `config-shape`, intent row, `ROUTE_RULE.docs`). LANGUAGE_SPEC uses the two example programs of `map-routes`.
7. **Evals**: module 12.
8. **Full gates** and compliance.

## Risks and mitigations

| Risk | Mitigation |
| --- | --- |
| The `play` token pattern changes how `play(` lexes everywhere | It becomes `ID`, which every name rule accepts. Existing specs on `play` as a name, plus the cases of C-1 as tests. The completion and formatter work on the grammar, not on the pattern. |
| The `play` pattern backtracks and hangs the synchronous lexer, so the editor, `check`, `fmt` and `eligian mcp` | Each comment has one way to match (module 1), measured on 3,000 comments; a timed test with slash lines and block comments. |
| New errors on existing programs (FR-041, FR-042) | They report only literals the engine or CSS would reject. Examples, starters, solutions and probes are checked in group 3. The CHANGELOG names them under "Added". |
| A wrong "stays stopped" warning | A-2 narrows it to what was probed. Everything unknown at compile time is silent. |
| A "plays" test that cannot fail | A-1 adds the wait and a negative control. |
| Approvals lost through the new tree version | `sectionTreeVersion` is the only place that decides, used by both the gate and the tool, each with the signer in the facts; tests for headers 2 and 3 on both sides. |
| A rewritten tour baseline hides a compiler change | Both baselines pass unchanged through groups 2 to 4; only the tour's two files are written, and the diff of `compile.json` is read against module 9. |
| Langium services shared between calls in one `eligian mcp` process | The validators keep no state. The layout cache is keyed by text and holds only facts of that text. |
| jsdom globals and leftover timers in `tour-routes.spec.ts` | One page per case, closed in `finally`, as `bundle-routes.spec.ts` does. One bundle for all cases keeps the time down. |
| stdout pollution | No new write in any MCP path. The existing stdio specs cover it. |
| Startup time | One more markdown file, read with the others on the first `eligian_docs` call. No new import at the start of `eligian mcp`. |
| Windows paths and CRLF | `path.join`, temp directories, text compared after `\r\n` → `\n`. |
| Knowledge budgets | Sizes measured (C-13, module 11); `mcp-knowledge.spec.ts` fails when one is exceeded. |
| Coverage thresholds | The new code is small and each branch has a test. `test:coverage:ci` runs in the last group. |
| The determinism gate gets slower: one engine more per route | Measured in group 5; the AGENTS.md line gets the new number. |

## Open questions

None. A-1 to A-7 correct the spec within the answers to Q1-Q7.

## Review notes

All issues were applied. Two suggested resolutions were changed, because the code does not work as they assume:

- **`V6:Hub` with a digit-key interaction** (tour expectations, and the case for the adopted suffix): `astFacts` puts key interactions into I2 and only the others into V6, so `V6:Hub` of the routed tour is `none` (C-15). The digit keys are asserted in I2, and the suffix in V6 is asserted on the small program of the existing adoption case (A-7). The same reading showed three more expectations of `mcp-brief-adopt.spec.ts` that change: the navigation rows, the S4 fact and the C3 conflict.
- **`config-baseline.ts --write` with only one changed file**: the command rewrites the whole corpus and would add about 20 programs that have no baseline today. The plan writes the tour's file through the exported `compileForBaseline` instead (module 9).
