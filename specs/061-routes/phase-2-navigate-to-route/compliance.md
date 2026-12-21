# Compliance: Phase 2 — navigating to a route (phase-2-navigate-to-route)

**Overall status: COMPLETE.** Every FR and SC item below is `pass`. There are no fail or partial items.

Caveats, stated up front:
- Task T015 reported `blocked` (see Implementation notes). The blocker was a fixture clash in `check-files.spec.ts`. That fixture now has `on enter [ on click "#a" run go() ]` (line 204), the form the agent proposed. Later gate runs (SC-012) show the language suite green.
- One residual gap is judged in line with the spec: a direct expression argument such as `navigateToRoute("no" + "pe")` is not checked by `eligian check` (FR-011). eligius/lint on the compiled config reports E330 for it. Closing it needs a spec ruling.
- The first `pnpm test` and `test:coverage:ci` runs failed with the stale-bundle guard, because another process rewrote `src/generated/module.ts` during the run. Reruns passed. `mcp-paths.spec.ts` 'roots/list fails' failed once in that run and its cause was not found. It passed in the later runs.

## Compliance table

| ID | Verdict | Evidence (summary of the verbatim record) |
|---|---|---|
| FR-001 | pass | `eligian.langium:559` `verb='navigate' 'to' 'route' routeName=STRING`. navigate-to-route.spec.ts parses the three listener forms. |
| FR-002 | pass | No `at` part in the route form. Parse-error test asserts at least 1 parser error and no newline in any message. |
| FR-003 | pass | `'to'` added to ActionName (:514) and Identifier (:1074). RESERVED_KEYWORDS has no diff. The "to as a name" block passes. |
| FR-004 | pass | `Langium generator finished successfully in 799ms`, no /ambigu/i line, identical sha1sum of `generated/*`. |
| FR-005 | pass | `routeActionName` returns `` `__route__${routeName}` `` (navigate-operations.ts:194-195). |
| FR-006 | pass | operation-transformer.ts:415-421. The 'listeners reference it' test passes. |
| FR-007 | pass | ast-transformer.ts:223-229 dedupes. navigate-operations.ts:350-369 builds one `navigateToRoute` start operation. |
| FR-008 | pass | Branches are guarded by `routeName !== undefined`. configs-before has no diff. `Test Files 2 passed (2), Tests 31 passed (31)`. |
| FR-009 | pass | `getNavigateStatements` removed. adopt.ts renders `navigate to route`. The brief-adopt test passes. |
| FR-010 | pass | `checkRouteReference` reports on `routeName` with a "Did you mean" suggestion or the declaration form. |
| FR-011 | pass | `constantString` uses `evaluateExpression`. CLI: `4:31 error Unknown route 'nope' (the value of @r). route-unknown`. Gates: typecheck, `biome ci` and `pnpm test` exit 0. A direct expression argument is deliberately not checked, per the FR text. |
| FR-012 | pass | Three codes in codes.ts:177-180, three overlays, `missing-overlays.json` is `[]`. |
| FR-013 | pass | `routeNameCompletions` and the `to route "…"` item. navigate-to-route-completion.spec.ts passes. |
| FR-014 | pass | Route hover for the verb and the call, tested in hover-provider.spec.ts. |
| FR-015 | pass | `LINT_RULES_CHECKED_BY_ELIGIAN = ['W111','E320','E330','W331']`. `Test Files 3 passed (3), Tests 87 passed (87)`. Residual: direct concatenation, see caveats. |
| FR-016 | pass | W331 is filtered out of the lint. The repro now gives `route-navigation-reruns`, matching eligius/lint W331. |
| FR-017 | pass | eligius-lint.ts:66 filter. 'E330 and W331 are left to the validator' passes. |
| FR-018 | pass | `navigate "<timeline>"` is unchanged. Test passes and interactions-engine.spec.ts has no diff. |
| FR-019 | pass | Both histories are documented in the grammar comment, the overlay and the map. |
| FR-020 | pass | NavigationController card is `status: recommended`, with a compiling probe. `generate:knowledge` exits 0. |
| FR-021 | pass | map-controllers.md updated. The stale-phrase grep exits 1. |
| FR-022 | pass | config-fragment.ts:95 emits `routes` only when non-empty. The test passes. |
| FR-023 | pass | The controllers chunk is `5096` words, under the 6000 cap. |
| FR-024 | pass | navigateToRoute card rewritten. E330 and W331 overlays deleted. The stale-text grep exits 1. |
| FR-025 | pass | `'to'` in SPACED_KEYWORDS. `All 12 files formatted`. |
| FR-026 | pass | tmLanguage `to` pattern with `(?!\s*\()`. The textmate tests pass. |
| FR-027 | pass | routes-engine.spec.ts: `✓ navigate to route pushes history; seeks and playback replace; Back returns 1209ms`. |
| FR-028 | pass | Expression constants and library routes are checked. `Test Files 4 passed (4), Tests 159 passed (159)`. Minor: forward references are inlined differently by the compiler and the validator. |
| FR-029 | pass | The three earlier repros now warn and agree with eligius/lint W331. |
| FR-030 | pass | `checkNavigationController` folds expressions. Both expression forms are tested. |
| SC-001 | pass | 14 specs, `Test Files 14 passed (14), Tests 524 passed \| 1 skipped (525)`. The ambiguity spy test passes. |
| SC-002 | pass | keyword-identifiers 'to as a name' cases pass. typir-types.ts and validation-constants.ts are unmodified. |
| SC-003 | pass | The route-unknown cases pass. CLI: `8:37 error Unknown route 'intr'. Did you mean: 'intro'? route-unknown`. |
| SC-004 | pass | route-navigation.spec.ts passes. Real CLI output: `[["__route__b",[["navigateToRoute",{"routeName":"b"}]],[]]]`. |
| SC-005 | pass | eligius-lint.spec.ts passes. Real CLI on the route-checks fixtures: no eligius-E330 or eligius-W331 in any output. Extension lint spec `Tests 8 passed (8)`. |
| SC-006 | pass | The engine test passed 3 more times alongside origin.spec.ts, `Tests 27 passed (27)` each. |
| SC-007 | pass | navigate-to-route-completion.spec.ts all green, including isolation. |
| SC-008 | pass | The five route-hover tests pass. |
| SC-009 | pass | Formatter and textmate tests pass. `fmt:examples` rc=0. |
| SC-010 | pass | interactions-engine.spec.ts is unmodified and passes. The history documentation tests pass. |
| SC-011 | pass | Six CLI specs, `Test Files 6 passed (6), Tests 143 passed (143)`. `generate-knowledge: 455 files`. The stale-text grep exits 1. |
| SC-012 | pass | `langium:generate`, `build`, `typecheck`, `typecheck:tests`, `run ci`, `check`, `effect:check` (`0 errors, 0 warnings and 0 messages.`) all rc=0. The examples gates and the determinism smoke pass. Coverage: language `All files \| 92.53 \| 84.88 \| 94.82 \| 93.77`, cli `All files \| 92.74 \| 85.12 \| 94.8 \| 93.56`, both above thresholds. The first run failed from the generated-file race, see caveats. |
| SC-013 | pass | route-navigation-reruns.spec.ts, including the parity block against eligius/lint W331, is green. Real CLI gave three `route-navigation-reruns` warnings and none for the timeline-complete event action. |
| SC-014 | pass | navigation-controller-routes.spec.ts is green. CLI: `warning NavigationController renders a menu of the program's routes ... navigation-controller-without-routes`. |
| Cross: typecheck | pass | `tsc -b tsconfig.build.json` EXIT 0, also with `--force`. `typecheck:tests` EXIT 0. |
| Cross: `pnpm run ci` | pass | `Checked 1045 files in 443ms. No fixes applied.` EXIT 0. No ignore directives were added. |
| Cross: `effect:check` | pass | 280 and 364 files, `0 errors, 0 warnings and 0 messages.` for both. |
| Cross: tests with coverage | pass | Second run after a fresh build. language `Tests 4322 passed \| 23 skipped (4345)`, cli `Tests 3341 passed \| 36 skipped (3377)`, extension `Tests 828 passed (828)`. EXIT 0. |
| Cross: coverage thresholds | pass | No vitest, tsconfig, biome or package.json change, so no threshold was lowered. |
| No imports from `../eligius/src` or `f:/projects/typir` | pass | grep over the 4245-line phase diff and over all import specifiers in packages/ found no match. |
| No hand edits under generated/ | pass | Hashes before and after `langium:generate` are identical. No generated path in the changed files. |
| MCP stdout is protocol frames only | pass | stdio.ts and server.ts are unchanged. Live sessions gave `non-frames 0`. |
| New deps in cli "dependencies" | pass | The phase adds no dependency. package-bin.spec.ts `Tests 20 passed (20)`. |
| Generated artifacts in cli "files" | pass | `dist/docs/**` is covered. `npm pack --dry-run` lists the new overlays, `total files: 460`. |

## Implementation notes (deviations reported by task agents)

- **T001**: Step 8 (citation drift) was not applied because the stated line numbers were wrong. The correct citations (:213, :271, :315) were already in spec.md. FR-029 and SC-013 still carry the shorthand `broadcastEvent("<name>")`. A-6 says `<files>` is relative to the library's directory.
- **T002**: The `program()` helper always includes a second timeline, `Hub`. The grammar comment has one extra sentence about the route form taking no `at`.
- **T003**: All 7 cases passed on the first run, because T002 had already changed the grammar.
- **T004**: Added an assertion with a line break between `to` and `route`. Side effect: after an open range, a call to an action named `to` no longer gets its space normalized.
- **T005**: Edited `packages/language/syntaxes/eligian.tmLanguage.json`. The extension's syntaxes copy is gitignored and stays stale until `build:prepare`.
- **T006**: Updated a comment in operation-transformer.ts that the task did not mention.
- **T007**: The test also uses a click interaction to assert the resulting `reactions` text.
- **T008**: Setup calls `engine.seek(0)` after `init()`. A marker class makes the test wait for listeners. `location.hash` checks use `vi.waitFor`. The repeated click waits for `seekComplete`. A Node `TimeoutNegativeWarning` appears and its origin was not traced.
- **T009, T014**: Only register the code. Nothing emitted it at that point.
- **T010**: `RouteReference.constant` holds the bare name and the message adds `@`.
- **T011**: Added two extra library tests and two private helpers. The claim that `eligian compile` is unaffected was read from the code and not run.
- **T012**: Plan claim C-4 holds only for libraries with no built-in operation call. The tests use a library with only the interaction verb. Known limitation: if a build is cancelled after the program is validated, a library whose import was just added keeps its old diagnostics until the next rebuild.
- **T013**: The library check compares URI strings. `validateFiles` returns `{ programs, libraries }`. A library-only result's `file` has a lower-case drive letter on Windows.
- **T015 (reported blocked)**: The code and spec were finished. The three T013 tests in `check-files.spec.ts` failed because their fixture called the library's `go()` from a timeline event, which FR-029 now warns on. Proposed fix: run `go` from a click. The fixture now has `on enter [ on click "#a" run go() ]`. Later full runs passed. Other points: `timeline-pause` is used as the engine event for the negative fixture. A literal `requestAction` in a library resolves from the program. The library message adds "(this library is imported by <files>)". Extra parity fixtures were added.
- **T016**: Two test cases go beyond the task's list.
- **T017**: The line is `config.routes && config.routes.length > 0 ? { routes: withoutIds(config.routes) } : {}`, because the literal form fails TS2322.
- **T018**: render.ts is unchanged. The new test's section ends at the next controller heading.
- **T019, T020**: The CLI specs import from packages/language `dist`, so a gate must build packages/language first. The E330 and W331 overlays were deleted, not written.
- **T021**: The language server's findings carry the bare rule code, so the test asserts the bare codes. To prove the test can fail, the git-ignored `dist/eligius-lint/index.cjs` was temporarily edited and then restored byte-identical.
- **T022**: No product code changed. The new cases failed first only because the fixtures were missing.
- **T023**: `to route "…"` is offered only before an opening quote. `navigateToRoute(@<|>)` keeps the default list. `stringTokenRange` is now an exported helper.
- **T024**: The skip in hover-provider.spec.ts is the older `it.skip` for operation-call hover.
- **T025**: The `interaction` origin rule is now 299 of 300 characters.
- **T027**: Edited T008's `routes-engine.spec.ts`, which is not in its file list. It stubs `requestAnimationFrame` to share the `performance.now()` clock, because jsdom's frame clock differed by 4015 ms under suite load. No assertion or timeout changed.
- **T026, T028, T029**: Check-only tasks. No files changed and no deviations.

## Remaining steps for the human loop

1. Review the diff on `chore/eligius-4.5.0`.
2. Commit. The workflow never commits.
3. Decide whether to rule on the FR-011 residual (a direct expression argument is unchecked by `eligian check`).

## After compliance (2026-12-22)

- FR-011 / FR-015 residual closed: a computed argument (`navigateToRoute("no" + "pe")`) is checked too (`route-references.ts`, four cases in `navigate-to-route.spec.ts`).
- The one `mcp-paths.spec.ts` "roots/list fails" failure is explained and reproduced: `generate:knowledge`, run by another verifier, deleted `dist/docs` while the spawned server read it. The verifiers now run one at a time.
