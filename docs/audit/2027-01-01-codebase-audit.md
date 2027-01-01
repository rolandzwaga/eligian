# Eligian codebase audit — 2027-01-01

## Summary

Audited: Eligian 69ba43f, Eligius b40455e.
Confirmed 160 (high: 11, medium: 61, low: 88; bug: 111, duplication: 24, dead-code: 9, docs: 7, performance: 5, security: 2, architecture: 2). Not proven 1. Refuted 2. Not checked 0: the 51 that the run left open were checked afterwards. Agents: 40.

The five findings that matter most:

- F054: `eligian --bundle --force` can delete or overwrite the program's own source files.
- F087: *Eligian: Compile* and the command line's default output can overwrite the program's own locales or data file without asking.
- F043: errors in an imported library are not reported by compile, smoke or check, and the wrong values go into the config.
- F060: smoke can pass a presentation with "0 errors" although it throws an uncaught exception.
- F066: `eligian present` cannot work from the npm package, because one of its page scripts is not published.

## Fix plan

160 findings: 50 ordinary batches in Eligian, 6 in Eligius (one release), 4 findings that break something and need a decision, and one that needs a choice (D1). Done so far: batches 1 to 38, 44, 45, 47 and 49, and D1 (of F025 the selectors and class names in library actions are left: they need B3). Sizes: S is under 200 changed lines, M under 800, L more; they are estimates from the code involved, not measurements.

**Before CLI 1.18.0 and extension 1.14.0 are published.** The version is already in the repository, and on 2027-01-01 npm still had 1.17.0. Batches 1 and 2 should go in before it: 1 because `eligian present` cannot pass on a message from the package, 2 because the analysis that crashes `eligian check` is new in 1.18.0. Batches 11 and 12 and the `"end:x"` part of batch 8 repair false warnings of checks that are new in this release, one of which advises to delete files that are in use; they are worth having in it too. Batch 9 repairs *Render Video* for video and audio timelines, but that fault is older.

**Not in this plan:** F090 (security: the preview in an untrusted workspace reads JSON files outside it) is not proven in VS Code yet, so it is not among the confirmed findings. Try it there in Restricted Mode first; the repair is small.

**Order.** Batches 1 to 9 have the high findings that break nothing, with what belongs to the same code. Batch 10 makes the tests of the command line trustworthy before the refactors. Dead code (13, 14) goes before the refactors of the same files. Only these dependencies are real:

| Batch | Needs first | Why |
| --- | --- | --- |
| 15 | 13 | 13 removes most of `errors/formatters.ts` and `compiler-errors.ts`, where the shared function goes |
| 16 | 3, 15 | all three change `withProgramChecks` and `compileFile`; 15 decides what `compileFile` gives back for an error |
| 18 | 14 | both change `eligian-type-system.ts` |
| 20 | 6, 19 | builds on the kept arguments of 6, and on the one place where a call becomes operation data |
| 21 | 19 | the same functions in `operation-transformer.ts` |
| 22 | 9 | both change `render-options.ts`; 9 is the small one |
| 23 | 22 | `mcp/evals/assert.ts` gets the shared walker in 22 |
| 24 | 8 | uses the one walk over the actions that a program reaches |
| 27 | 26 | uses `stripBom` from its new place |
| 40 | 5, 39 | `determinism.ts` gets the whole config in 5; 39 changes the agent code of DevTools |
| 41, 42 | 10 | the helpers go next to the path of the CLI that 10 makes |
| 47 | 29, 31 | the session of render and the files of present change there first |
| 50 | 10 | test helpers, as 41 and 42 |
| B1 | 15, 16 | the error of a library needs its place, and validating libraries is cheap once a program is parsed once |
| B3 | 17 | one class check and one set of names first |

Everything else can be done in any order, also next to each other. The Eligius batches wait for nothing and can start at once.

**For every batch.** The checks of AGENTS.md: `pnpm build`, `pnpm typecheck:tests`, `pnpm check`, `pnpm test`, and `pnpm effect:check` for the compiler and the bundler. "Examples" below means `pnpm run check:examples`, `smoke:examples` and `smoke:examples:determinism`. Each finding names a reproduction in `.audit/2027-01-01/repro/`; turn it into a spec that fails before the fix.

### Batch 1: The npm package has every page script

- **F066** `eligian present` cannot work from the npm package: dist/present-page.js is not in `files`

- **Changes:** `dist/present-page.js` in `files` of `packages/cli/package.json`. `package-bin.spec.ts` compares the packed files with the page scripts that `esbuild.mjs` makes, instead of with a list of its own.
- **Must keep working:** the packed CLI. `package-bin.spec.ts`, and once by hand `repro/cli-render/present.sh` on the packed files.
- **Risk:** low. **Size:** S. Before the release of 1.18.0.

### Batch 2: Half-typed programs crash nothing

- **F077** `eligian check`, eligian_check and eligian_verify crash on a program with a bare `@` or a call without a name
- **F078** eligian_project fails with an opaque server error for a program with an unfinished timeline, host declaration or parameter, and then for its whole directory
- **F017** One action or host operation without a name removes every operation from completion in the whole file
- **F002** A half-typed condition or concatenation (`b > 1 &&`, `1 +`) still makes the type system throw

- **Changes:** the readers of `$refText` in `packages/language/src/analysis/` skip a reference or call without a name. `eligian_project` leaves out nameless declarations and a missing container or provider, and a reply that cannot be encoded becomes a declared internal failure for every tool (`mcp/errors.ts`). The completion lists leave out declarations without a name. `inferExpressionType` accepts a missing operand.
- **Must keep working:** the same findings for programs without a syntax error. `half-typed-programs.spec.ts`, `partial-ast-scope.spec.ts`, `mcp-project.spec.ts`, `mcp-errors.spec.ts`. New: one spec that takes one token at a time out of a program that uses most of the language, and runs the validators, `analyze`, completion and the project overview on each result. That covers all four, and the next one.
- **Risk:** low. **Size:** S to M, most of it the spec. Before the release of 1.18.0.

Added after the check of the remaining findings:

- **F080** eligian_operations with a path fails with an opaque server error while a host operation or controller has no name yet

- **Changes:** the functions that list host declarations leave out those without a name, for `eligian_operations` and `eligian_project` alike.

### Batch 3: A stylesheet with an error hides nothing else

- **F019** A CSS value or media query that css-tree cannot parse throws: check reports 'does not compile' without a place, and the editor loses all extra findings
- **F020** One missing ')' in a stylesheet makes every class after it unknown

- **Changes:** `css-check.ts` catches what css-tree throws for a value or a media query, reports it at its place when it is certainly wrong, and stays silent for newer syntax and the old IE filters. Each check in `program-checks.ts` is run on its own, so that one that fails loses only its own findings, on the command line and in the language server. `scanRulesLeniently` sets the depth of parentheses back at `{` and `}`.
- **Must keep working:** the `css-*` findings of today. `css-check.spec.ts`, `css-parser-recovery.spec.ts`, `analysis.spec.ts` of the extension, check on the examples.
- **Decide in review:** what a check that failed shows. It should not be silent: a warning that names the check, without the exit code of an error.
- **Risk:** low. **Size:** S.

### Batch 4: No command destroys the files of the user

- **F054** `--bundle --force` deletes or overwrites the program's own source files
- **F087** 'Eligian: Compile' and the CLI's default output overwrite the program's own locales or data file without asking
- **F057** `eligian agents setup` deletes the user's text in AGENTS.md when the end marker is missing

- **Changes:** one function in the language package that says which file of the program an output path would overwrite, from the files that the program really reads: its imports, `@import`s, libraries, `$ref` locales, host module and `configFiles`. Used by the CLI for the default output, `-o` and the files beside it, by *Eligian: Compile*, and by the bundler, which checks everything that it will write or remove before it touches anything, also with `--force`. `mergeMarkedBlock` in `agents.ts` refuses a file with an unpaired marker.
- **Mind:** `programFiles` alone is too broad for a refusal: by its own comment it counts every quoted path, also in a comment, so a program that mentions its own output would no longer compile.
- **Must keep working:** compiling again over the last output; `--bundle --force` over an earlier bundle; `-o .` when nothing of the program is hit. `compile-output-path.spec.ts`, `bundle-outside-project.spec.ts`, `agents.spec.ts`; new specs from the cases a, b and k of F054, on copies.
- **Risk:** medium: a refusal too many stops a build. **Size:** M.

### Batch 5: Smoke reports what goes wrong, and only that

- **F060** Smoke does not collect uncaught exceptions: one in a timer kills the run without a report, one in a DOM listener or animation frame passes as "0 errors"
- **F061** `smoke --timeline` reports false errors for a program with a route menu, because the routes of the other timelines are removed
- **F062** Smoke skips the end of a video or audio timeline when a later, shorter timeline uses the same file, and says ok
- **F063** A scenario step that waits longer than 10 seconds fails as a step timeout and ends the run

- **Changes:** `captureRuntime` also collects `uncaughtException` and the errors that jsdom catches, with a code for them in `codes`. `--timeline` gives the engine the whole config and walks the chosen timelines only. The media clock takes the longest duration per file. The time of a `wait` step does not count for its limit.
- **Must keep working:** canvas "not implemented" messages stay silent; the handlers are removed after each file, also when one fails. `smoke.spec.ts`, `smoke-media.spec.ts` (one expectation there is the bug itself), `smoke-clean-page.spec.ts`, `smoke-determinism.spec.ts`, `canvas-contexts.spec.ts`, examples; new: `smoke --timeline Hub` on the tour.
- **Risk:** medium: programs whose host module throws pass today and will fail, which is the purpose; say so in the changelog. **Size:** M.

Added after the check of the remaining findings:

- **F065** A scenario cannot press a shortcut with a modifier: `{ "key": "ctrl+b" }` does nothing, without a message

- **Changes:** the step `key` of a scenario splits the modifiers off with the key names of the language package and sets the flags of the event; a name that is no key is refused.

### Batch 6: Event actions keep their parameters

- **F049** An event action loses its parameters at the first broadcastEvent, and cannot broadcast a parameter at all

- **Changes:** `keepParameters` in `erased-parameters.ts` no longer returns at once for event actions. When an operation takes `eventArgs` away and a parameter is read by it or after it, the arguments are kept under a private key and the parameters read from there.
- **Must keep working:** the output of event actions that do not need it stays the same. `erased-parameters.spec.ts`, `config-baseline.spec.ts`, `transformer-golden.spec.ts`, `messages-engine.spec.ts`, examples. New engine tests from `t1`, `t9` and `t16`, next to `erased-parameters-engine.spec.ts`.
- **Risk:** medium: compiler output. **Size:** S.

### Batch 7: Values in an array loop, and message text that goes through operation data

- **F037** A loop over an array literal with parameters in it runs over the texts `$operationdata.first`, not over their values
- **F038** `message-as-html` misses message text that goes through operation data, so a sender can run a script in the page

- **Changes:** `forEach.collection` counts as resolving itself only when it is one string; an array with chains in it goes through `setOperationData` first. `message-text.ts` follows text through the operation data of one operation list: `setOperationData`, the outputs of the text operations, and loop items. What is still not followed stands in the module comment and in `map-messages.md`.
- **Why together:** the repaired loop is a new way for the text of a message into HTML, which the check has to know from the same moment.
- **Must keep working:** loops over literals, over `$operationdata` and over `loadJson` data compile as before. `config-baseline.spec.ts`, `parameter-names-engine.spec.ts`, `messages-engine.spec.ts`, examples; new: the loop on the engine, and the two stage programs of F038.
- **Mind:** `message-as-html` is an error, so programs that are open to this today stop compiling. That is the purpose; put it under security in the changelog.
- **Risk:** medium. **Size:** M.

### Batch 8: One answer to which actions a call starts

- **F135** Which actions a listener list starts is read in many places with different rules: a library helper that is only named there is not compiled, or an action of the program runs instead; `"end:x"` does not count as a use

- **Changes:** one function in `packages/language/src/utils/`: from a call and the callable actions of its document to the actions it starts, being the callee and the names of a listener list with their phase (`end:` taken off). Used by `resolveActionScopes`, `reachedActions`, `libraryActions`, the listener validator, the dataflow analysis, the unused rule, and the project graph. The compiler emits listed library actions and writes their emitted name, prefix kept, into the list. The accessibility walk works on the config and shares only the reading of the prefix.
- **Must keep working:** a program without listener lists compiles to the same config. `listener-action-names.spec.ts`, `library-action-scoping.spec.ts` (both), `operation-dataflow.spec.ts`, `unused.spec.ts`, `config-baseline.spec.ts`, examples; new: the cases a to e of F135.
- **Mind:** a program whose own action ran by accident in place of the library's now runs the library's.
- **Risk:** medium. **Size:** M.

### Batch 9: Timelines are found by the name in the source

- **F142** render, look and a11y find a timeline only by its uri, so a video or audio timeline cannot be chosen by its name, and VS Code's Render Video fails for it

- **Changes:** one function that finds a timeline by its source name, or else by its uri, from the config and `map.timelineNames`. Used by smoke, render, look, a11y and the MCP tools; messages show the name. *Render Video* compares the playhead of the preview through the same table.
- **Must keep working:** `--timeline` with a uri; two timelines on one media file, which share their uri and so need the index. `render-options.spec.ts`, `look.spec.ts`, `a11y-page.spec.ts`, `smoke-media.spec.ts`, `mcp-render.spec.ts`, and `render-video.spec.ts` of the extension.
- **Risk:** low. **Size:** M.

### Batch 10: Specs run against the current build, and all of them run

- **F163** Fifteen specs run the built CLI without checking that the build is fresh, and others skip without a word
- **F164** The createBundle suite is skipped as a whole, with the only bundle test of captions inside it

- **Changes:** the path of the CLI comes from one helper that also calls `requireFreshBundle`; every spec that starts the CLI takes it from there, and the `skipIf(!built)` cases go. The captions test moves out of the skipped block of `bundler-index.spec.ts`; the others get a program that compiles or are dropped when `bundle-runs.spec.ts` has them, and the skip goes.
- **Must keep working:** CI, which builds first. To show: the captions test fails when the rule in `asset-collector.ts` is taken out, and `cli.spec.ts` stops on an old build.
- **Risk:** low. **Size:** M, tests only.

### Batch 11: Files that a page uses are found in every form

- **F136** Two readers of the addresses in HTML disagree: pictures in srcset or in an unquoted src are bundled, but reported as files that no program uses
- **F022** Pictures in `image-set("a.png" 1x)` are not found: the bundle leaves them out without a word

- **Changes:** `cssAddresses` also gives the strings in `image-set(` and `-webkit-image-set(`, with a range that keeps the quotes. `programFiles` also takes what `rewriteHtmlAddresses` and `cssAddresses` find; its search for quoted texts stays for source code.
- **Must keep working:** everything that `programFiles` finds today, also while the program does not parse. `css-addresses.spec.ts`, `css-url-parsing.spec.ts`, `css-service-url-rewrite.spec.ts`, `check-unused.spec.ts`, `project.spec.ts`, `dev-server.spec.ts`.
- **Risk:** low. **Size:** S to M. Worth having in 1.18.0.

### Batch 12: Findings about the folder are true, and all of them show

- **F088** An open Git diff of a program counts as a second program in the analysis, so its actions are reported as duplicates of themselves
- **F091** Of several findings with one code at the same place, the editor shows only the first
- **F024** `css-unused-class` is false for a class that only a program in another folder uses, even when that program is checked in the same run

- **Changes:** the analysis in the language server looks at `file:` documents only. The key of `FindingStore` gets the message. `css-unused-class` also looks in the other programs of the run or workspace that import the stylesheet, and the sentence in the README of the CLI changes with it.
- **Must keep working:** one finding, not two, when two programs report the same about one library. `analysis.spec.ts` and `analysis-diagnostics.spec.ts` of the extension, `structure.spec.ts`, `css-check.spec.ts`.
- **Decide in review:** an untitled document on its own: analyse it or not.
- **Risk:** low. **Size:** S. Worth having in 1.18.0.

### Batch 13: Dead code of the compiler and its errors

- **F036** About 600 lines of error type guards, constructors and the VS Code formatter are only used by tests
- **F048** The Effect services of the compiler, the old call resolver and the old IR types have no user

- **Changes:** only removals: the type guards, constructors and VS Code formatter of `errors/`, `extractLocaleMetadata`, `compiler/effects/`, the old call resolver (`findActionByName` stays), `validateHTMLSize` and the old IR types, with the specs that only test them. The few constructors that other specs need go to a test helper. `errors/index.ts` exports by name, `compiler/index.ts` the real `CompileOptions`. Both AGENTS.md files and the README of the language package follow.
- **Must keep working:** the extension and the CLI build. `pnpm typecheck:tests`, `pnpm run check:unused`, `error-type-checking.spec.ts`, and the three specs of the extension about errors.
- **Risk:** low. **Size:** L in lines (1,400 of them specs in `errors/__tests__`), small to review.

Added after the check of the remaining findings:

- **F053** buildNavigateOperations is only used by its own test

- **Changes:** `buildNavigateOperations` goes; its tests use `buildInteractionOperations`.

### Batch 14: Dead code of the type system and the registries

- **F035** The Typir types for languages, events and timelines are only inferred by tests, and the README says that hovers show them
- **F018** Unused functions in the HTML registry and the label entry generator

- **Changes:** only removals: the types for languages, events and timelines with their inference rules and registration (the import type stays), the unused functions of the HTML registry, `generateLocaleEntry` and `mergeLocaleEntry`. The README of the type system no longer promises their hovers. The specs of the label keys test `mergeLocaleEntryWithSkipped`.
- **Must keep working:** the diagnostics of the type system. `typir-event-validation.spec.ts`, `typir-import-validation.spec.ts`, `import-inference.spec.ts`, `selector-not-in-layout.spec.ts`, `check:unused`.
- **Risk:** low. **Size:** L in lines, small to review.

### Batch 15: A compile error has one place and one text

- **F159** Each command turns a compile error into a place and a text by itself, so an error in a library gets a wrong place or none
- **F089** The preview puts a compile error of a library in the program, at the library's line number
- **F046** A missing or circular library import is reported at line 1 of the main program instead of at the import
- **F047** The caret line of an error that spans several lines runs far past the end of the source line

- **Changes:** one function in the language package that turns a compile error into a located diagnostic: file, range, code, text and hint. `compileFile` gives it next to the text; `check`, smoke, dev and the preview use it and only decide how to print it. The preview sets diagnostics per file and clears all of them on the next compile and on close. `loadLibraryRecursive` gets the import node, so a missing or circular library has its place. The carets stop at the end of the line.
- **Must keep working:** the texts of today for errors in the program itself, since CI annotations and the MCP tools read them. `library-errors.spec.ts`, `error-reporter.spec.ts`, `document-errors.spec.ts`, `cli-library-errors.spec.ts`, `dev-server.spec.ts`, `compilation-error-consistency.spec.ts`, and the specs of `PreviewPanel`.
- **Risk:** medium: many readers. **Size:** L. **After:** 13.

### Batch 16: A program is parsed and validated once

- **F045** eligian check parses, links and validates every clean program four times

- **Changes:** `checkFiles` compiles each clean program from the document that is already linked (`compileProgramWithMap`) and gives that result to the program checks, which take a file name now. `compileFile` takes program, warnings and config from one parse.
- **Must keep working:** the same findings in the same order, and the release of the documents afterwards (the soak test of the MCP server). `with-loaded-documents.spec.ts`, `compile-file-release.spec.ts`, `check-files.spec.ts`, `check:examples`, `pnpm -C packages/cli run test:soak`. New: a count of the validations, as in `repro/F045/whole.ts`.
- **Mind:** `withLoadedDocuments` forbids compiling inside its callback. That rule has to change for the linked document, without a second lock.
- **Risk:** medium. **Size:** M. **After:** 3 and 15.

### Batch 17: Names for the selector and class checks are collected once

- **F003** check reads the layout file from disk again for every selector: 3469 reads and about a fifth of the run time for the tour
- **F030** Every selector argument collects all CSS names of the document again, and outside the editor also reads the layout file again
- **F029** `addClass`, `removeClass` and `toggleClass` with several classes in one string are refused as one unknown class

- **Changes:** the layout is read once per validation, and the sets of classes and ids are kept per document until its stylesheets, imports or layout change. Both copies of the class check use one function, which splits the string on white space and reports each unknown name; Go to Definition splits in the same way.
- **Must keep working:** hot reload of a stylesheet or layout in the editor, and two checks in a row by the MCP server with a changed layout between them. `css-registry-update.spec.ts`, `css-state-isolation.spec.ts`, `unknown-classname.spec.ts`, `css-navigation.spec.ts`. New: a count of the reads of the layout during one validation.
- **Risk:** medium: a stale set gives stale errors. **Size:** M. F003 and F030 are two measurements of one cause; measure both again afterwards.

Added after the check of the remaining findings:

- **F139** The check whether a scroll container scrolls asks every name in the selector, not the element it ends at, so it stays silent for a container that cannot scroll

- **Changes:** 'the element a selector ends at' is one function in `css/selector-parser.ts`, for the stylesheet reader, the scroll container and the accessibility check.

### Batch 18: The arguments of action calls are checked in one place

- **F031** Two files with an action of the same name and parameter types: every edit leaks the old version of the file, and a type error can get lost
- **F033** A wrong argument type in an inline block of a stagger or a sequence is an error and stops the compile; the same block in an `at` event gives the documented warning

- **Changes:** no function type of Typir per action any more. The parameter validator, which already finds the callee and compares the types, checks every action call, and says which calls give an error: the action of a timed event (also in its `for` / `if`) and the call of a sequence item. All others give a warning, and `stagger … with` stays as it is.
- **Must keep working:** the severities that LANGUAGE_SPEC promises. `action-call-argument-inference.spec.ts`, `action-call-cross-document.spec.ts`, `imported-action-parameter-validation.spec.ts`, `typir-control-flow.spec.ts`. New: the memory script of F031 as a small spec that counts what is kept after some edits.
- **Mind:** the text and code of these errors change (`type-mismatch` becomes `parameter_type`). The docs of the MCP server have an entry for the old code (`curriculum/diagnostics/type-mismatch.md`), and so has `validators/codes.ts`.
- **Risk:** medium. **Size:** M. **After:** 14.

### Batch 19: One way from a call to operation data

- **F052** Turning the arguments of an action call into operation data is written five times

- **Changes:** one function in `compiler/transformers/` from a call, its definition, the scope and optional leading values (the stagger item) to the operation data or a located error, and one that makes the start and end operations of a call for the three timeline forms. Leaving out forwarded parameters stays an option of the statement form.
- **Must keep working:** identical output. `config-baseline.spec.ts` and `transformer-golden.spec.ts` without a changed snapshot, examples.
- **Risk:** medium. **Size:** M. A refactor only: no change of behaviour in this pull request.

### Batch 20: An input that is left out stays empty

- **F051** An optional input that is left out of an operation silently takes the value of an action parameter with that name

- **Changes:** for an operation that the author wrote, a parameter of the action with the name of an optional input that was left out is taken out of its way, by the rule that `withOwnOptions` has for generated operations. For parameters of the caller, a call passes on only what the contract of the called action requires.
- **Must keep working:** a called action may rely on the data of its caller for what it requires (LANGUAGE_SPEC 4.7). `parameter-names-engine.spec.ts`, `erased-parameters-engine.spec.ts`, `config-baseline.spec.ts`, examples; new engine tests from `t6` and `F051/one`.
- **Decide in review:** a program can rely on this by accident. If the examples or the evals do, report it as a warning for one release before the output changes.
- **Risk:** high: it touches the data of many programs. **Size:** M. **After:** 6 and 19.

### Batch 21: A constant in an inner block leaves the outer one alone

- **F050** A local const that is shadowed in an inner block has the wrong value, or none, after that block
- **F027** A named HTML import silently wins over a constant of the same name, also over a local one

- **Changes:** the body of `with` gets its own copy of the constants. A constant with a runtime value that has the name of an outer one gets a variable of its own, read through the declaration that the reference links to. In the scope provider local constants come before named imports, and a constant of the program with the name of an import is a duplicate.
- **Must keep working:** the variable names of today when nothing is shadowed. `action-scoped-constants.spec.ts`, `constant-folding.spec.ts`, `config-baseline.spec.ts`, examples; new engine tests from `t2`, `t3` and `t12`, and the programs of F027.
- **Risk:** medium. **Size:** M. **After:** 19.

### Batch 22: One walker over the compiled operations

- **F160** Several commands walk the compiled configuration with their own weaker walker: eligian render leaves a progress bar in the video
- **F044** The walker of element effects does not know setElementText: a false accessibility warning, and a missing state-not-restored

- **Changes:** the walker moves out of `controller-balance.ts` to a module of its own in the language package. It also gives every selection and every plain operation, with their data filled in, and exports the name of the lifecycle action. The renderer, smoke's `touched-selectors.ts`, `a11y-features.ts` and the evals filter its events. `setElementText` becomes a `text-set` event.
- **Must keep working:** `controller-balance.spec.ts`, `tour-controllers.spec.ts`, `a11y-check.spec.ts`, `render-controls.spec.ts`, `smoke-determinism.spec.ts`, the specs of the evals, examples. New: a list of the operations that change an element, each with an event or a reason why not.
- **Mind:** `state-not-restored` appears for texts set with `setElementText`, also in programs of users. It is a warning, but `--max-warnings 0` fails on it.
- **Risk:** medium. **Size:** L. **After:** 9.

Added after the check of the remaining findings:

- **F149** Which operations need GSAP is listed five times, and two of the lists differ

- **Changes:** one list of the operations that need GSAP and one `usesGsap(config)`, in a module without Node imports, on the shared walker.

### Batch 23: The gate of the fix cases sees what was deleted

- **F081** The gate of the two fix cases passes an agent that deletes the behaviour instead of fixing it

- **Changes:** the assertions of `fix-dataflow` and `fix-selectors` compare with the start state: the declared actions exist and are called, and each event keeps its calls and selectors. `fix-selectors` also asks for the `ProgressbarController` and a listener on `#next`.
- **Must keep working:** the reference solutions pass (`mcp-solutions-*.spec.ts`). New: the two programs of F081 fail.
- **Mind:** earlier results of these two cases cannot be compared with later ones.
- **Risk:** low. **Size:** S to M. **After:** 22.

### Batch 24: Checks that look into libraries and message handlers

- **F025** Navigate targets, selectors and class names in library actions are checked nowhere
- **F026** `customFunction` in a library always gets a warning that its author cannot fix, and a program that does not declare the function gets none
- **F150** Eligian's own copy of the analysis of automatic lists misses navigation from a message handler, and the Eligius rule that finds it is filtered out

- **Changes:** `navigate` targets of the library actions that a program reaches are checked from the program, as the names of routes are. `customFunction` is not checked in a library, and `reportLibraryHostNames` gets the kind `function`. In `automatic-lists.ts` a message handler listens to the event `message` with its name as topic.
- **Left for later:** selectors and class names in library actions, the second half of F025. They need the one check of B3; until then the finding stays partly open. Eligian's own copy of the analysis of automatic lists stays too: taking W331 from the lint would hide the warning from `compile`, and libraries need the walk anyway.
- **Must keep working:** a library that several programs use gets no finding that only one of them causes. `host-operations-library.spec.ts`, `host-controllers-library.spec.ts`, and the specs of the routes.
- **Risk:** low. **Size:** M. **After:** 8.

### Batch 25: Calls that always fail are reported

- **F032** An action that clears selectedElement and then needs it passes the check and always fails when it plays
- **F039** A literal that is no text is accepted for a parameter that only takes a fixed list of texts
- **F040** A host operation with an optional parameter before a required one passes validation and then does not compile
- **F041** A mistyped host operation gets no suggestion in the program that declares it

- **Changes:** the tracker of operation data remembers in an action body that a property, or everything, was erased, through clone and merge, until it is set again. A number, boolean, object or array literal is refused for a list of allowed texts. A required parameter after an optional one is reported in the `extensions` block. The suggestions for an unknown operation include the host operations.
- **Must keep working:** runtime values and `null` stay accepted. `operation-dataflow.spec.ts`, `constant-list-validation.spec.ts`, `host-modules.spec.ts`, check on the examples and on the reference solutions of the evals.
- **Mind:** the order of parameters in `extensions` can stop a program that compiles today, when every call gives all arguments. Make that one a warning.
- **Risk:** medium for F032, low for the others. **Size:** M.

### Batch 26: Locales files as people write them

- **F014** A locale name with a dot counts as a nested translation key, so check and smoke are clean and the page shows an empty text
- **F021** A locales file with a byte order mark is refused as invalid JSON
- **F034** A locales file without keys is reported as 'no locales imported', with the advice to add the import that is there

- **Changes:** one function that parses the text of a locales file and takes one byte order mark off, for all readers; `stripBom` moves from `shader-imports.ts` to a place that the bundler can use too. A name with a dot is no key any more, and is reported in the locales file with the hint to nest it. A file without keys gives `unknown_label_id`, so *Create label entry* is offered.
- **Must keep working:** `translation-key-extractor.spec.ts`, `locales-file.spec.ts`, `labels-parser.spec.ts`, `locale-import-validator.spec.ts`, `check-locales.spec.ts`, and `shader-templates.spec.ts` (a file with two marks).
- **Mind:** a program with flat keys becomes an error. Its page has empty labels today.
- **Risk:** low. **Size:** S to M.

### Batch 27: Stylesheets arrive whole in the bundle

- **F055** A stylesheet with a byte order mark loses its first rule in the bundle
- **F056** CSS that contains `</style>` breaks the page of a bundle

- **Changes:** `inlineCssImports` takes the byte order mark off every file it reads, and `generateHTML` writes `</style` in CSS as `<\/style`.
- **Must keep working:** `css-imports.spec.ts`, `css-processor.spec.ts`, `bundle-runs.spec.ts`. New: both stylesheets in a bundle, looked at after parsing.
- **Risk:** low. **Size:** S. **After:** 26, for `stripBom` only.

### Batch 28: Host modules resolve in the same way everywhere

- **F143** Smoke and the preview resolve the imports of a host module differently from --bundle, so a module that imports jquery or eligius bundles but fails there

- **Changes:** one set of esbuild options for host modules in the CLI (node paths, the rule for GSAP, target), used by the runtime bundler and `loadHostModule`. The preview falls back to the copies of `eligius` and `jquery` that the extension ships.
- **Must keep working:** the project's own copy wins over the fallback, GSAP comes from the project only, and a module shares one instance of Eligius and jQuery with the engine. `host-module.spec.ts`, `host-bundler.spec.ts`, `gsap-example.spec.ts`, `build-output.spec.ts` (the size and the allow-list of the `.vsix`).
- **Risk:** medium: a second copy of jQuery or Eligius works differently without an error. **Size:** M.

Added after the check of the remaining findings:

- **F146** The list of what a host module can register, and the code that picks it from the exports, is written out in five places

- **Changes:** one function in shared-utils picks what a host module registers and reports what is missing; smoke, the preview and the playground use it, and the bundle takes the kinds from its list.

### Batch 29: The page of render, look and a11y

- **F067** `eligian a11y` reports controls that Tab reaches as `a11y-control-not-reached`, because its walk stops too early
- **F068** `eligian render` leaves out the captions of an audio timeline
- **F069** Animations that a script controls go wrong in render and look: a paused one jumps to its start, `reverse()` runs forwards, `finish()` throws
- **F070** A smooth scroll by `scrollTop` with CSS `scroll-behavior: smooth` still runs in real time in a render (F066 came back for this case)

- **Changes:** in `packages/cli/src/render/page/`: a medium without a picture follows the position when it has text tracks; `playbackRate`, `updatePlaybackRate`, `reverse` and `finish` work on the speed that the clock keeps, and a paused animation keeps its position; the setters of `scrollTop` and `scrollLeft` go through the clock's scroll. In `a11y.ts` the walk with Tab ends when the focus leaves, comes back or stays, and a walk that was cut short says nothing about controls that were not reached.
- **Must keep working:** two renders of one program give the same frames. `render-clock.spec.ts`, `render-media.spec.ts`, `render-scroll.spec.ts`, `a11y-page.spec.ts`, `pnpm run a11y:examples`; new: the programs of the four findings.
- **Risk:** medium: these replace functions of the browser. **Size:** M.

Added after the check of the remaining findings:

- **F071** `eligian render` does not wait for background images, so the first frames are without them and differ per run
- **F145** render, look and a11y each set up the same browser session by hand

- **Changes:** images that only a stylesheet names are loaded before the first frame. Render, look and a11y get their session (bundle, server, browser, clean-up) from one function; that refactor comes last in the batch.

### Batch 30: eligian dev keeps the build that a page runs

- **F064** After 20 stylesheet edits an open page of `eligian dev` loses its build: its errors are dropped silently and DevTools finds no sources

- **Changes:** only builds that no connected page runs are removed, and the last reload build never. The event stream already sends the build of the page.
- **Must keep working:** the list stays limited when pages come and go. `dev-server.spec.ts`, with the 20 edits of F064.
- **Risk:** low. **Size:** S.

### Batch 31: eligian present gives phones only their own files

- **F106** `eligian present` gives a phone the files it means to hide, through an encoded slash

- **Changes:** the address is resolved first, and the allow-list is tested on the path below the directory of the bundle.
- **Must keep working:** file names with encoded letters and spaces. `present-server.spec.ts`, with `assets/..%2Fspeaker.html`, the variant with a backslash, and a double encoding.
- **Risk:** low. **Size:** S. Small and about security, so it can go early.

### Batch 32: The playground always answers

- **F105** Playground: the compile never answers when an address names a directory, so the presentation silently stays on the old version

- **Changes:** `addressFor` asks for a file, not for anything that exists, and `compile` in `playground-port.ts` turns every failure into an error answer.
- **Must keep working:** the tests of the playground in the website part of CI; new: an address of a directory.
- **Risk:** low. **Size:** S.

Added after the check of the remaining findings:

- **F108** Playground: a host module that only mentions require("…") in a comment or a text is refused
- **F109** Playground: a change of the program is lost when a stylesheet is edited while its compile still runs

- **Changes:** imports of a host module are looked for outside comments and texts. An answer that was overtaken with more than CSS in it makes the next one show the whole program.

### Batch 33: The brief accepts what the program says

- **F072** Adoption records facts that the rules of the brief reject, and only a change of a correct program closes the brief
- **F073** A storyboard cannot be approved when an asset address holds a comma, such as a Google Fonts URL
- **F074** Adoption leaves `navigate to route` out of the navigation fact, and the user cannot complete it
- **F075** An approved addition loses its approval when the program is adopted later, without a changed answer

- **Changes:** adoption records the only language as the default and `-` for an unused source, resolves the route of `navigate to route` to its timeline, and checks every fact by the rule of its question: one that does not pass is not recorded, so the question is asked. The line of assets in a storyboard is matched with the known addresses first, longest first. A signed addition is judged by what applied when it was signed.
- **Must keep working:** a changed answer still closes the approval, and existing `BRIEF.md` files keep their signature. `mcp-brief-adopt.spec.ts`, `brief-signature.spec.ts`, `brief-signoff.spec.ts`, `mcp-brief-gate.spec.ts`, `mcp-brief-additions.spec.ts`.
- **Risk:** medium for F075, which touches the signature: make it a commit of its own. **Size:** M.

Added after the check of the remaining findings:

- **F076** The plugin's hook lets an agent create a new program with Edit before the brief is approved
- **F079** eligian_verify reports an alt text as missing when the source writes it with an entity or escape outside a short list

- **Changes:** the gate treats an Edit that creates a file as a new program, in the prefilter too. The alt texts of the brief are compared with decoded values.

### Batch 34: Quick fixes and rename leave a program that compiles

- **F007** 'Insert selectElement' breaks the program for a call in a sequence, in `stagger … with` and after `on click … run`
- **F008** Renaming an action that is imported with `as` also replaces the alias at its calls, so the program no longer compiles
- **F009** 'Move to init' deletes the emptied event, which shifts later events or leaves references to a label that is gone
- **F010** 'Move to init' removes the comments in an existing `init` block whose `]` is not on a line of its own

- **Changes:** *Insert selectElement* only in a list of operations. Rename leaves references through an alias alone, and renames only the alias when the cursor is on one. *Move to init* keeps an event that something depends on, with an empty block, and always inserts before the closing bracket. FR-025 step 5 of spec 060 phase 2 changes with it.
- **Must keep working:** the fixes where they are right today. `select-element-fix.spec.ts` and the specs of the other two. New, for all three: parse and check the program after each fix.
- **Risk:** low. **Size:** M.

### Batch 35: Completion knows where the cursor is

- **F013** After a closed action, lifecycle block, loop or call, completion still thinks the cursor is inside it
- **F015** `@@` completion lacks the item and index of a stagger and the item of an outer loop; its table of scope names disagrees with the validator
- **F129** README, LANGUAGE_SPEC and the completion say @@loopLength is the number of iterations; in a for loop it is one less
- **F016** createElement completion is wrong when an argument is not a quoted string
- **F005** Completion offers `key` wherever a name is expected, with the text about key presses

- **Changes:** `detectContext` leaves every node that is closed before the cursor, before it computes its flags. One module gives the scope names at a node (loops, stagger, and the engine's own with their description), used by completion and by `checkScopeName`. README, LANGUAGE_SPEC and that description say that `@@loopLength` in a `for` is the index of the last item, and the number of items in a `stagger`. `createElement` completion finds its property by offsets and adds to the default list. The special case for `key` is for an interaction only.
- **Must keep working:** completion in half-typed code. `completion.spec.ts`, `completion-in-strings.spec.ts`, `html-completion-boundaries.spec.ts`, `whitespace-attribute-completion.spec.ts`, `controller-completion.spec.ts`. New: the cursor on the line after each construct.
- **Risk:** low. **Size:** M.

Added after the check of the remaining findings:

- **F107** Completion and the agent docs do not know the HTML attributes `form` and `list`

- **Changes:** `form` and `list` come in the generated table as attributes of the elements that have them.

### Batch 36: Escapes in strings, and toggle as an event

- **F004** `\u00e9` and `\x41` in a string silently lose only their backslash, so the page shows `cafu00e9`
- **F006** `on toggle "#details" …` is a syntax error, although toggle is a DOM event

- **Changes:** a value converter for `\uXXXX`, `\u{…}` and `\xXX`. `toggle` in `DomEventName` and `DOM_EVENTS`, then `pnpm langium:generate`. LANGUAGE_SPEC lists the escapes, and its grammar rule gets `toggle`, `message`, `channel`, `send` and `kept`.
- **Must keep working:** every other escape keeps its value, and `toggle` stays an interaction verb. `parser-error-messages.spec.ts`, `config-baseline.spec.ts`, `fmt:examples`, and completion in strings with an escape before the cursor.
- **Risk:** low. **Size:** S without the generated files.

### Batch 37: Hover, timeline view and doc comments

- **F011** The hover on an operation shows the internal prefix `ParameterType:` under Requires and Provides
- **F012** Timeline view: open ranges that start at the end of the timeline lie on top of each other, so only one can be clicked
- **F042** In a library, a doc comment above a message or an import gets the template of a later action

- **Changes:** the hover translates the types under Requires and Provides. `pack`, and `overlap` in `timeline-view-drag.ts`, count a bar of length 0 as taking up room. `findActionAtOrAfterOffset` looks at the imports, messages and actions of a library in source order.
- **Must keep working:** rows and scale of the timeline view while dragging. `hover-provider.spec.ts`, `timeline-gantt.spec.ts`, `formatter-jsdoc-on-type.spec.ts`.
- **Risk:** low. **Size:** S.

### Batch 38: The webviews keep text and stay fast

- **F093** Locale editor: editing a translation that contains a line break silently removes the break
- **F094** The preview's event viewer keeps every eventbus event without a limit and draws the whole list again for each new one

- **Changes:** a translation is edited in a textarea that grows with its text. The event viewer keeps the last few hundred events and draws at most once per animation frame.
- **Must keep working:** the keyboard and the accessibility of the locale editor. `locale-editor.spec.ts`, `accessibility.spec.ts`, `webview-rendering.spec.ts`; new: editing a text of two lines, and the length of the list after many events.
- **Decide in review:** whether events are recorded while the panel is closed.
- **Risk:** low. **Size:** S to M.

Added after the check of the remaining findings:

- **F092** The preview blocks web fonts and fonts in a data URI, which the bundle shows
- **F095** Locale editor reads a locales file with its own rules: a null gives an empty editor without a message, and strings and arrays become keys 0, 1, …
- **F096** Locale editor: Ctrl+S within 100 ms of the last keystroke saves the file without the last typed text
- **F098** Changing one translation writes the whole locales file again with 2 spaces and without the newline at the end

- **Changes:** the preview allows fonts as it allows pictures (decide together with F090). Ctrl+S sends the waiting text first. One function writes a locales file with its own indentation and final newline, also for the quick fix. Strings, lists and null in a locales file are read by the rules of the compiler, with a message for what is not right.

### Batch 39: The element history names the right operation

- **F099** The element history and the seek check name the wrong operation when an older operation that still runs makes the last change
- **F100** An operation that is running when the recording stops stays 'running' for good and later gets changes it did not make

- **Changes:** every change has the number of its last write; `lastWriters` and the sidebar go by it. When a recording stops, operations that still run get a status of their own, and no later change is credited to them.
- **Must keep working:** `element-history.spec.ts`, `seek-check.spec.tsx`. The CLI uses this code for the trace of smoke and for `eligian_inspect`, so also its specs of those. The public types of the agent get one status more.
- **Risk:** low. **Size:** S to M.

Added after the check of the remaining findings:

- **F102** The seek check blames an older operation for a text that a later operation changed in an inner element without an id

- **Changes:** for a text, the last change of the elements inside counts too; it uses the number per write of this batch.

### Batch 40: One seek check for smoke and DevTools

- **F152** `smoke --determinism` and the seek check of DevTools are two versions of the same check with different rules for when the page has settled

- **Changes:** the rule for when a page has settled, with the elements that never rest, and the list of boundaries go to `packages/devtools/src/agent/`, which the CLI imports already. Smoke passes its own reader and its step for GSAP, and says which elements it did not compare. DevTools still imports no other package.
- **Must keep working:** the errors that smoke finds today; an element that never rests must not hide a real difference in its neighbours. `smoke-determinism.spec.ts`, `seek-check.spec.tsx`, `smoke:examples:determinism`, with its time before and after.
- **Risk:** medium: the time of that CI step, and a difference that is no longer compared. **Size:** M. **After:** 5 and 39.

### Batch 41: One way to open a bundle in jsdom

- **F162** Fifteen copies of "open a bundle in jsdom" wait for the page in different ways, and one test starts two engines

- **Changes:** one test helper that opens a built page or bundle, waits for `readyState` 'complete', and returns the window, the errors and a close function. Used in the dev server, bundle and GSAP specs.
- **Must keep working:** all those specs, with one engine per window (`repro/tests/engines.config.mts` counts them).
- **Risk:** low. **Size:** M, tests only. **After:** 10.

### Batch 42: One harness for the brief and MCP tool specs

- **F165** Brief and MCP tool specs each define the same server harness and failure check, and one copy checks less

- **Changes:** `acceptDialog`, `expectFailure` (the strict one) and `serveProject`, with its own clean-up, next to `mcp-test-client.ts`, used by all these specs.
- **Must keep working:** the same number of tests. `mcp-paths.spec.ts` gets the stricter check, which may find something. The soak test uses `mcp-test-client.ts`: put the new helpers in a file of their own.
- **Risk:** low. **Size:** M, tests only. **After:** 10.

### Batch 43: One vscode mock with the real Uri

- **F166** About twenty extension specs build their own vscode mock, and their Uri behaves differently from each other and from VS Code

- **Changes:** the shared mock gets the `URI` that langium exports or `vscode-uri` itself, and Position, Range, WorkspaceEdit, EventEmitter and watchers. Specs add only what they observe; the locale editor specs share their setup.
- **Must keep working:** the specs of the extension. A spec that fails with the real Uri is a finding of its own.
- **Risk:** low. **Size:** L, tests only. Last, and it can be done file by file: no fault in the extension is known from it.

### Batch 44: Dead code of the bundler and the evals

- **F059** The bundler computes statistics and manifest fields that nobody reads, and SecurityError is never created
- **F086** The promotion evidence answers a question that is settled: about 500 lines and a script that decide nothing any more

- **Changes:** the statistics and manifest fields that nobody reads go, with `inline-overhead.ts`, `extractCSSUrls`, `html-src` and `SecurityError`. The promotion evidence goes, with its script and tests; the roadmap of spec 058 says that spec 069 settled it.
- **Must keep working:** bundles stay the same, byte for byte, on the examples.
- **Risk:** low. **Size:** M, nearly all of it removal.

### Batch 45: The evals measure what they say

- **F082** channelChars misses half of the CLI commands, so arm A0 passes a budget that it broke
- **F083** On Windows with a claude.cmd the judges start but the agent does not (F087 was fixed only for the calls without tools)
- **F084** The rubric of the judge describes an older storyboard: no `keyboard` provider and no `open` end
- **F085** Two questions that start with the same six words get the same label, and the simulated user's first answer is replaced by the second

- **Changes:** every command of the CLI and docs read through Bash count as the teaching channel. All calls of `claude` go through `claudeInvocation`. The judge gets the template of `storyboard.md` itself. Labels of questions are unique within a reply.
- **Must keep working:** `mcp-eval-*.spec.ts`. Old budgets of arm A0 can be too low afterwards.
- **Risk:** low. F083 was read, not run on Windows. **Size:** M.

### Batch 46: The panel of DevTools after a change of engine

- **F101** Choosing another engine and back before the next poll leaves the panel without timelines for good
- **F103** The action details stay open with the action of another engine after the engine is changed
- **F104** Times just below a full minute are shown as 1:60.00 and 60s, and the preview's own formatter has the same fault

- **Changes:** the description is asked for again whenever the timelines are emptied. The chosen action is kept as an id and looked up. Times are rounded first and split afterwards, in the preview too.
- **Must keep working:** the specs of the panel; new: the two tests of `repro/devtools/repro.spec.tsx`. Not before the version of DevTools that is waiting for the Chrome Web Store is accepted.
- **Risk:** low. **Size:** S.

### Batch 47: One way to start the CLI, and one way to find a file to serve

- **F147** eligian_smoke and eligian_look each have their own code to run the CLI as a child process
- **F148** dev, present and render each resolve a request to a file below their directory in their own way

- **Changes:** one `runCli` for `eligian_smoke`, `eligian_look` and `eligian_verify`. One `fileBelow` beside `serveFile` for dev, render and present; dev then answers 400 and not 500 for an address that cannot be decoded.
- **Must keep working:** no process left after an interrupted call, and nothing outside the directory is served. `mcp-smoke.spec.ts`, `mcp-look.spec.ts`, `present-server.spec.ts`, `dev-server.spec.ts`.
- **Risk:** low. **Size:** S to M. **After:** 29 and 31.

### Batch 48: The documentation says what the code does

- **F130** The event action rules in LANGUAGE_SPEC and one curriculum page do not match the validator
- **F131** The docs promise inference of parameter types and a type `unknown`; neither works
- **F132** LANGUAGE_SPEC has examples that do not parse and lists controllers that do not exist
- **F133** Curriculum pages for agents contradict the tools on smoke, selectors and libraries
- **F134** AGENTS.md, README, the package READMEs and LANGUAGE_SPEC name moved files, old versions and incomplete lists

- **Changes:** the sections, pages and lists named in the findings. Every complete program in LANGUAGE_SPEC is parsed by a spec, and the number of events comes from the generated list.
- **Must keep working:** `mcp-knowledge.spec.ts`, and the limit of 1500 words per curriculum page.
- **Risk:** low. **Size:** M. The curriculum pages (F133) first: agents follow them.

### Batch 49: One setup of pnpm and Node in the workflows

- **F110** The setup steps of CI are copied beside the shared action, and Dependabot only updates the copies

- **Changes:** the publish and Pages workflows use the shared action, and Dependabot also reads `/.github/actions/setup`. The names of the publish workflows stay.
- **Must keep working:** the jobs with the login to npm and the stores still install nothing; a run of *Deploy website* and a dry run of *Publish DevTools*.
- **Risk:** low. **Size:** S.

### Batch 50: Tests that can fail, with shared helpers

- **F167** Several tests cannot fail for what their names say
- **F168** Language specs define their own parse, validate and codeOf helpers next to the shared ones
- **F169** Four LANGUAGE_SPEC specs each have their own Markdown reader, with two rules for where a section ends
- **F141** The compiler and the editor each walk a timeline to compute its times

- **Changes:** the tests of F167 assert what their names say. `parseOrThrow`, `parseAndValidate` and `codeOf` come from the shared helpers, and the four specs of LANGUAGE_SPEC share one reader. For F141 no refactor: the two walks agree on everything that was tried, and share the evaluator. One spec compares their times on all examples, so that they cannot drift apart unseen.
- **Must keep working:** the same number of tests, without the empty ones.
- **Risk:** low. **Size:** M, tests only. **After:** 10.

### Eligius first

Six pull requests in Eligius and one release, 4.15.0. They do not depend on each other. Eligian has the fixes only after the upgrade (the exact version stands in the package.json files of the root, cli, devtools and playground).

#### Batch E1: Stop, seek and navigation while a timeline is being left

- **F111** A seek or navigation during a stop or timeline switch loses an action that should be on screen
- **F112** A second navigation while the first one leaves its timeline stops playback
- **F113** stop() during a timeline switch: the next start() plays without the actions of the start position

- **Changes:** in `eligius-engine.ts`: the loop that ends actions stops when a newer command has reconciled the timeline. A switch that will resume playback counts as playing when `navigate()` takes the play state, unless a pause or stop came after it. The queued part of `stop()` also resets the source that is active when it runs, and forgets the last position.
- **Must keep working:** the order of end operations, which is why the other solution of F111 (end all at once) is not chosen. `eligius-engine-navigate.spec.ts`, `eligius-engine-navigate-play.spec.ts`, `eligius-engine-transport.spec.ts`, `eligius-engine-jump.spec.ts`. New: the five cases of `repro/eligius-engine/engine.mts`. In Eligian afterwards: `smoke:examples:determinism`.
- **Risk:** high: the order of commands in the engine. **Size:** M.

Added after the check of the remaining findings:

- **F115** A navigation that fails drops starts that were waiting, so the action never appears

- **Changes:** waiting starts are cancelled when the navigation begins to move the position, not at the call. New: case 4 of `repro/eligius-engine/engine.mts`.

#### Batch E2: Controllers and media tell the truth

- **F114** The engine keeps saying 'playing' when the browser itself pauses the video or the media fails
- **F117** ProgressbarController keeps the old progress after stop() and after a switch to another timeline
- **F118** LottieController with only `freeze` in the url never plays the rest of the animation on detach
- **F144** Only smoke knows that a canvas detached during its renderer's setup is no error: render and look stop, dev reports a runtime error

- **Changes:** the video source listens to `pause` while it is active and to `error` after loading, and the engine pauses and reports. `ProgressbarController` follows the events of `PositionTextController` and uses `readPlayback`. `LottieController` remembers the natural end before the freeze segment plays. The engine no longer reports a canvas that it detached itself during the renderer's setup as an error; the rest of that operation list still does not run.
- **Must keep working:** a pause by the source itself, at the natural end, and while seeking gives no second event; a renderer whose setup really fails is still reported. `video-position-source.spec.ts`, `ProgressbarController.spec.ts`, `LottieController.spec.ts`, `CanvasController.spec.ts` (one test expects the rejection).
- **In Eligian after the upgrade:** remove `smoke/teardown.ts` and its use; render, look, dev, preview and playground need no change. Check the program of F144 with `render`, `look` and `dev`. If the release has to wait long, use `isTeardownReport` in render and dev until then.
- **Risk:** medium. **Size:** M.

#### Batch E3: Operations with a wrong result

- **F119** getElementDimensions cuts the decimals off the amount in its modifier, so `*0.5` gives a size of 0
- **F120** setFormValue with a text on radio buttons overwrites the value of every button instead of choosing one
- **F122** createElement leaves the element empty when its text is the number 0

- **Changes:** the amount of a dimension modifier is a decimal number. `setFormValue` with a text checks the radio buttons and checkboxes with that value and leaves their values alone. `createElement` writes every text but undefined and null.
- **Must keep working:** a boolean for a checkbox, and text fields. The unit specs of the three operations; new: decimals for every operator, a radio group, the text 0. The documentation of `setFormValue` follows.
- **Risk:** low. **Size:** S.

#### Batch E4: The lint knows what the engine refuses

- **F123** The linter judges a host operation that replaces a built-in one by the built-in's rules
- **F151** `setData` on the run context throws in the engine, but check only warns: Eligius keeps the list of protected scope fields twice, and the lint does not tell the read-only ones apart

- **Changes:** one list of read-only scope fields for `set-data.ts` and the lint, which reports them as an error and keeps W160 for the others. No metadata of a built-in operation for a name in `customOperations`, in the checks and in the data flow. Also, as the other half of F037 (batch 7): `resolving-fields.ts` says that `forEach.collection` resolves itself only as one string.
- **Must keep working:** `lint-configuration.spec.ts`; in Eligian afterwards `check:examples`, and the docs of the codes get the new one. Eligian needs no list of its own.
- **Risk:** low. **Size:** S.

Added after the check of the remaining findings:

- **F124** E001 gets a cut-off JSON path when a key has a hyphen
- **F126** A null entry in a list of the configuration gives a raw TypeError without a path

- **Changes:** the resolver gives its errors the path itself, written by the function of the lint rules, and checks that the entries of a list are objects.

#### Batch E5: Small repairs, and a generator instead of two

- **F116** The route history writes the wrong address on a page with a <base> element
- **F125** ConfigurationFactory.getConfiguration(callback) returns the state from before the change, and throws when the callback returns nothing
- **F127** The metadata generators for operations and controllers are two copies of one generator
- **F128** htmlTagNames is used nowhere, and the list is wrong

- **Changes:** the route history builds its address from `location.href`, as LanguagePreference does. `getConfiguration(callback)` gives the state after the change and accepts a callback that returns nothing. The shared half of the metadata generators goes to `shared.ts`. `html-tag-names.ts` goes.
- **Must keep working:** the generated metadata stay the same. New: a page with a `<base>` element.
- **Risk:** low. **Size:** M.

#### Batch E6: Eligian takes the rules of the engine from the engine

- **F154** Did-you-mean suggestions follow one rule in Eligius and several in Eligian, which give unrelated names for short typos and none for long ones
- **F155** The table of operation fields in which the engine resolves property chains is copied by hand, and no test compares the copies
- **F156** The key names and the shortcut parser of KeyboardController are written again in Eligian
- **F157** Whether a text is a runtime property chain is tested in five places in Eligian with two rules, and three differ from the engine on upper case

- **Changes:** Eligius exports, without the DOM, `findClosestNames`, the table of fields that resolve themselves, the key names with `findInvalidKeyName`, and the test for a property chain. After the upgrade Eligian uses them and its copies go.
- **Must keep working:** the findings of `check:examples`, apart from better suggestions. In short names fewer edits are allowed than now.
- **Risk:** low. **Size:** S in Eligius, M in Eligian.

### Breaking changes (your decision)

None of these waits in an ordinary batch. Each but the last is a pull request of its own.

#### B1: Errors in a library stop the program that imports it

- **F043** Errors in an imported library are not reported by compile, smoke or check, and the wrong values go into the config

- **Changes:** the compile pipeline validates the libraries that it loads and fails on the first error, with the library's file and place. `check` shows the errors, not the warnings, of imported libraries outside the checked files.
- **Breaks:** programs that compile today with a library that has an error: `compile`, `--bundle`, `check`, smoke and CI then fail. Their config is wrong already, so they have a fault that nobody was told about.
- **Worth:** high, and the only open high finding outside the ordinary batches. Advice: do it, with a line at the top of the changelog. `check-files.spec.ts` changes with it. Show that the libraries of the examples are clean first.
- **Risk:** medium. **Size:** M. **After:** 15 and 16.

#### B2: A file that is not there is an error

- **F058** A file or pattern that matches nothing is ignored when another one matches, so check and smoke pass

- **Changes:** `expandPatterns` also gives the patterns without a match, and check, smoke, fmt, a11y and the MCP tools end with the usage error (exit 2) that they have for an empty result. `projectOf` counts only directories and real globs as a project.
- **Breaks:** scripts and CI steps that name files that do not exist, or a glob that may be empty next to others.
- **Worth:** a CI step that silently checks nothing is the worse fault. Advice: do it. A milder form: an error for a plain name, a warning for a glob.
- **Risk:** low. **Size:** S.

#### B3: One selector check for every place

- **F138** The selector check is set up again in five validators; the scroll container has its own version without suggestions, and an interaction is marked as a whole

- **Changes:** one check over `cssStringsOf` of a node that reports on the token of each string, with the same suggestions, code and setting everywhere. The rules for an empty selector and for overflow stay apart. The second half of F025 (selectors and classes in library actions, as a warning) can then use it.
- **Breaks:** the diagnostic code of an unknown scroll container changes, so a script that looks for `unknown_scroll_container` no longer finds it. Programs with `selectorNotInLayout` on get more warnings, which fails `--max-warnings 0`.
- **Worth:** moderate: suggestions, a quick fix and a better place, and no copy for the next selector in the grammar. Nothing wrong is accepted today. Advice: do it with another release that changes codes. The smallest repair breaks less: pass `'selector'` in `checkNavigateSelector` and use `reportSelectorIssues` for the scroll container; its code still changes.
- **Risk:** low. **Size:** M. **After:** 17.

#### B4: An empty optional field is valid (Eligius)

- **F121** validateForm makes a form invalid for an empty optional field and for a disabled field

- **Changes:** in `validate-form.ts` every rule but `required` skips an empty value, and fields that the browser does not validate are skipped.
- **Breaks:** a form with `minLength`, `pattern` or `email` and without `required` refuses an empty field today and accepts it afterwards; whoever relied on that has to add `required: true`.
- **Worth:** without it an optional email field cannot be made. It is what HTML does. Advice: do it, in the same release as E1 to E4, with the change named in the changelogs of Eligius and Eligian. Without a decision by then, the release goes without it.
- **Risk:** low. **Size:** S.

#### D1: Deleting and renaming a key in the locale editor

- **F097** Deleting and renaming a key cannot be reached in the locale editor; about 600 lines there are used by nothing or only by tests

- **The choice:** finish it (two controls on the selected key; the code behind them is there) or remove it. Breaks nothing either way: nobody can reach it today.
- **Advice:** finish deleting and renaming, and remove only the modules that nothing would use even then.
- **Risk:** low. **Size:** M.

### Not worth it

None. The findings with the least to gain are in the last batches or go along with others in the same code; 43 (F166) is the one to leave out when time is short.

## Confirmed findings

### A CSS value or media query that css-tree cannot parse throws: check reports 'does not compile' without a place, and the editor loses all extra findings

- **Status:** Open
- **Id:** F019
- **Location:** [packages/language/src/css/css-check.ts:153](../../packages/language/src/css/css-check.ts#L153), [packages/language/src/css/css-check.ts:198](../../packages/language/src/css/css-check.ts#L198), [packages/language/src/css/css-check.ts:302](../../packages/language/src/css/css-check.ts#L302), [packages/language/src/compiler/pipeline/check.ts:213](../../packages/language/src/compiler/pipeline/check.ts#L213), [packages/extension/src/language/analysis.ts:100](../../packages/extension/src/language/analysis.ts#L100)
- **Category:** bug, high
- **Description:** `checkCss` passes `onParseError` to css-tree and expects that it never throws. For a value and for the query of `@media`, css-tree throws a SyntaxError, and nothing in `checkCss` catches it. `withProgramChecks` turns it into the error 'checks clean but does not compile' at 1:1 of the program, without the stylesheet or the line. The language server catches it around all checks of the program together and only logs it, so the lint, review, CSS and accessibility findings of that program disappear.
- **Failure scenario:** A stylesheet with an old IE filter, or with the new `if()` behind a fallback, makes `eligian check` fail (exit 1, so CI too) on a program that compiles and works. Nobody can see from the message that it is about CSS.
- **Proof:** `node packages/cli/bin/cli.js check .audit/2027-01-01/repro/css/p1/main.eligian` (`filter: progid:…`): `1:1 error checks clean but does not compile: Unexpected input compile-failed`, exit 1. The same for `p4` (`width: if(media(width > 700px): 50%; else: 100%)`) and `p5` (`@media screen and {`, which is really wrong, but deserves its own place). Compiling p1 and p4 with `-o` succeeds. `F019/main.eligian` is p1 without the filter: then the warning about `widht` in the same file does appear. In Chromium (`node .audit/2027-01-01/repro/F019/browser.cjs`) the stylesheet with `if()` keeps the declaration and the rules after it. Also thrown, with `checkCss` alone (`.audit/2027-01-01/repro/css/t2.ts`): `color: $red`, `filter: alpha(opacity=50)`, `background: url(my image.png)`, `color: red)`. The effect in the editor was read in the code, not run.
- **Direction:** Catch the exception around both parse calls. Report it at its place when the text is certainly wrong, and stay silent for newer syntax such as `if()` and for the old IE filters. One failing check must never end the others, in `withProgramChecks` and in the language server.

### A loop over an array literal with parameters in it runs over the texts `$operationdata.first`, not over their values

- **Status:** Open
- **Id:** F037
- **Location:** [packages/language/src/compiler/transformers/runtime-values.ts:106](../../packages/language/src/compiler/transformers/runtime-values.ts#L106), [packages/language/src/compiler/transformers/runtime-values.ts:119](../../packages/language/src/compiler/transformers/runtime-values.ts#L119), [packages/language/src/compiler/transformers/runtime-values.ts:235](../../packages/language/src/compiler/transformers/runtime-values.ts#L235), Eligius `src/operation/for-each.ts:94`, Eligius `src/lint/resolving-fields.ts:16`
- **Category:** bug, high
- **Description:** The compiler has a table of operation fields that resolve property chains themselves, and `forEach.collection` is in it. Eligius only resolves `collection` when it is one string; the items of an array stay as they are. So for `for (x in [first, second])` the compiler leaves out the `setOperationData` that would fill in the values, and every item stays the text of its chain. The lint table of Eligius names the whole field too, so the lint is silent.
- **Failure scenario:** `action show(first: string, second: string) [ for (x in [first, second]) { selectElement(@@x) setStyle({color: "red"}) } ]`, called with `show("#a", "#b")`, fails while it plays. When the item is used as text, nothing fails and the page shows `$operationdata.first`.
- **Proof:** `eligian check .audit/2027-01-01/repro/lu/arr2.eligian`: 0 errors. `eligian smoke` on it: "Syntax error, unrecognized expression: $operationdata.first". `eligian smoke .audit/2027-01-01/repro/lu/arr.eligian --scenario .audit/2027-01-01/repro/lu/arr.json`: the text of `#b` is "$operationdata.first$operationdata.second". The compiled `collection` is `["$operationdata.first", "$operationdata.second"]` (.audit/2027-01-01/repro/val-lu/f37a.json). The same loop with the array first put in the operation data by `setOperationData({list: [first, second]})` works (.audit/2027-01-01/repro/val-lu/work.eligian).
- **Direction:** Treat `forEach.collection` as self-resolved only when it is a single string, and otherwise let the compiler fill in the chains with `setOperationData`, which resolves them inside an array (see the working program). Add a test that runs the loop on the engine. Mind F038: with this fixed, a loop is one more way for the text of a message into HTML.

### Errors in an imported library are not reported by compile, smoke or check, and the wrong values go into the config

- **Status:** Open
- **Id:** F043
- **Location:** [packages/language/src/compiler/pipeline/library-loader.ts:119](../../packages/language/src/compiler/pipeline/library-loader.ts#L119), [packages/language/src/compiler/pipeline/library-loader.ts:143](../../packages/language/src/compiler/pipeline/library-loader.ts#L143), [packages/language/src/compiler/pipeline/parser.ts:288](../../packages/language/src/compiler/pipeline/parser.ts#L288), [packages/language/src/compiler/pipeline/check.ts:464](../../packages/language/src/compiler/pipeline/check.ts#L464)
- **Category:** bug, high
- **Description:** The compiler builds library documents with validation off. The comment there says that the validation happens later, but only the main document is ever validated, so `extractDocumentErrors` can find only syntax errors in a library. `eligian check <program>` does validate the imported libraries, but keeps only the codes that depend on the importer and drops all other errors without a word. In `check` that is on purpose (its comment: they are reported when the library itself is checked; a test in check-files.spec.ts), but nothing tells the user that the library was not checked, and the compiler has no such reason.
- **Failure scenario:** A library action has `setStyle("nonsense")` and `wait("long")`. The program that uses it checks clean, compiles, and passes smoke, with a broken config. The same mistake in the program itself is an error.
- **Proof:** In `.audit/2027-01-01/repro/compiler-core`, with the built CLI: `check libuse.eligian` 0 errors (one warning about a class); `libuse.eligian -o -` succeeds and has `"properties": "nonsense"` and `"milliseconds": "long"`; `smoke libuse.eligian` 0 errors. `check lib.eligian` gives 2 errors `parameter_type`, at 4:12 and 7:8.
- **Direction:** Validate the loaded libraries in the compile pipeline too, and fail on their first error with the library's file in the location. In `check`, report at least the errors (not the warnings) of imported libraries that are not in the checked set; the test in check-files.spec.ts changes with it. Programs that compile today with such a library will then fail, so announce it in the changelog.

### An event action loses its parameters at the first broadcastEvent, and cannot broadcast a parameter at all

- **Status:** Open
- **Id:** F049
- **Location:** [packages/language/src/compiler/transformers/erased-parameters.ts:221](../../packages/language/src/compiler/transformers/erased-parameters.ts#L221), [packages/language/src/compiler/transformers/expression-transformer.ts:185](../../packages/language/src/compiler/transformers/expression-transformer.ts#L185), [packages/language/src/compiler/transformers/runtime-values.ts:103](../../packages/language/src/compiler/transformers/runtime-values.ts#L103), [packages/language/src/compiler/transformers/action-transformer.ts:167](../../packages/language/src/compiler/transformers/action-transformer.ts#L167), eligius:src/operation/broadcast-event.ts:37
- **Category:** bug, high
- **Description:** The parameters of an event action compile to `$operationData.eventArgs.<n>`. `broadcastEvent` has an input with the same name: its configured value is merged over the arguments of the event, and the operation deletes the property before it resolves its own arguments. `keepParameters` protects the parameters of ordinary actions against this, but returns at once for event actions. Every use of a parameter in or after a `broadcastEvent`, or after a bare `clearOperationData()`, fails. `check` reports nothing, and LANGUAGE_SPEC 4.7 says that parameters are not erased.
- **Failure scenario:** `on event "ping" action fwd(msg: string) [ broadcastEvent([msg], "pong") ]`: the handler of "pong" never runs.
- **Proof:** In `.audit/2027-01-01/repro/ct/`, `bash run.sh t9`: check has 0 errors and 0 warnings, smoke says "broadcastEvent: property chain 'eventArgs.0' cannot be resolved: 'eventArgs' is undefined", and #c is unchanged. `t1` (parameter used after a broadcast) and `t16` (after `clearOperationData()`) fail in the same way, in `setOperationData`. Controls in `repro/F049/`: the same operations in an ordinary action (`normal`), and an event action that calls an ordinary action which broadcasts (`helper`), both work.
- **Direction:** In `keepParameters`, also handle event actions: when an operation takes `eventArgs` away and a parameter is read by it or after it, keep the arguments under a private key and read the parameters from there. Put an engine test next to erased-parameters-engine.spec.ts.

### `--bundle --force` deletes or overwrites the program's own source files

- **Status:** Open
- **Id:** F054
- **Location:** [packages/cli/src/bundler/index.ts:81](../../packages/cli/src/bundler/index.ts#L81), [packages/cli/src/bundler/index.ts:299](../../packages/cli/src/bundler/index.ts#L299), [packages/cli/src/bundler/index.ts:313](../../packages/cli/src/bundler/index.ts#L313), [packages/cli/src/bundler/index.ts:352](../../packages/cli/src/bundler/index.ts#L352), [packages/cli/src/bundler/index.ts:401](../../packages/cli/src/bundler/index.ts#L401), [packages/cli/README.md:102](../../packages/cli/README.md#L102)
- **Category:** bug, high
- **Description:** The check that protects sources gets only the input file, the top stylesheets and the collected assets. It does not know stylesheets that are imported with `@import`, the layout, locales, libraries or the host module. When only one of those is in `<output>/assets`, the whole directory is removed without a warning. When the check does see a danger, it only skips the removal: index.html, bundle.js and assets/* are still written over files of the user, also over files that the program reads. A warning says so, but the build goes on.
- **Failure scenario:** A program in `src` has its layout in `public/assets`. `eligian src/main.eligian --bundle -o public --force` deletes the layout, an imported stylesheet and an unrelated file. With `layout "./index.html"`, `-o . --force` replaces the layout by the generated page. Work that is not in version control is lost.
- **Proof:** In .audit/2027-01-01/repro/F054, with the CLI of the repository, all exit 0. `b`: public/assets/layout.html, base.css and other.txt are gone, without a warning. `a`: index.html is the generated page. `k` (a layout with ./img/logo.png and ./assets/logo.png): assets/logo.png has the checksum of img/logo.png afterwards, and so has the copy that the bundle made for the second picture, so the bundle shows one picture twice. The runs destroy their input; a repeat needs the files again.
- **Direction:** Collect every file that the build read (programFiles, cssSourcePaths, host module, assets). Refuse the build, also with `--force`, when it would write or delete one of them, before anything is removed or written. For other files in `assets/`, remove only what an earlier bundle wrote, or say in the README that the directory is emptied.

### Smoke does not collect uncaught exceptions: one in a timer kills the run without a report, one in a DOM listener or animation frame passes as "0 errors"

- **Status:** Open
- **Id:** F060
- **Location:** [packages/cli/src/smoke/smoke-runner.ts:599](../../packages/cli/src/smoke/smoke-runner.ts#L599), [packages/cli/src/smoke/smoke-runner.ts:650](../../packages/cli/src/smoke/smoke-runner.ts#L650), [packages/cli/src/smoke/dom-environment.ts:21](../../packages/cli/src/smoke/dom-environment.ts#L21), [packages/cli/src/smoke/dom-environment.ts:27](../../packages/cli/src/smoke/dom-environment.ts#L27)
- **Category:** bug, high
- **Description:** captureRuntime listens to console output and unhandledRejection only. An exception in a timer of a host module is an uncaughtException of Node, which ends the process before a result is printed. An exception in a DOM event listener or a requestAnimationFrame callback is caught by jsdom and goes into the array `jsdomMessages`, which only canvas-contexts.spec.ts reads. `eligian dev` does report such errors (`page error: …` in the CLI README).
- **Failure scenario:** A host module with a click listener that throws passes smoke in CI. One that throws in a timer hides the results of every file of the run.
- **Proof:** In `.audit/2027-01-01/repro/F060/`: `smoke timer.eligian after.eligian` prints only Node's stack trace, exit 1; no report for either file. `smoke listen.eligian --scenario click.json` (the click listener throws) and `smoke frame.eligian` (throws in requestAnimationFrame) print `1 timeline played, 0 errors`, exit 0.
- **Direction:** In captureRuntime also listen for uncaughtException, and for jsdom errors of an uncaught exception (or the `error` event of the window), and report both as a problem with a code. Keep jsdom's "not implemented" messages silent. canvas-contexts.spec.ts reads the array: give it another way to look.

### `eligian present` cannot work from the npm package: dist/present-page.js is not in `files`

- **Status:** Open
- **Id:** F066
- **Location:** [packages/cli/package.json:31](../../packages/cli/package.json#L31), [packages/cli/esbuild.mjs:177](../../packages/cli/esbuild.mjs#L177), [packages/cli/src/present/present-server.ts:233](../../packages/cli/src/present/present-server.ts#L233), [packages/cli/src/present/present-server.ts:418](../../packages/cli/src/present/present-server.ts#L418), [packages/cli/src/__tests__/package-bin.spec.ts:361](../../packages/cli/src/__tests__/package-bin.spec.ts#L361)
- **Category:** bug, high
- **Description:** The build writes dist/present-page.js, the script that connects every page of `eligian present` to its relay. The `files` list of package.json names the other page scripts but not this one, so it is not published. The server reads it only at the first request, so the command starts normally and shows its QR code. The spec for the packed files repeats the incomplete list and stays green. The command is new in 1.18.0. On 2027-01-01 npm had versions up to 1.17.0, so this can still be fixed before the release.
- **Failure scenario:** Somebody installs `eligian` 1.18.0 and gives a talk with `eligian present dist/stage --audience dist/phone`. Phones can open the page, but no message reaches another page.
- **Proof:** `npm pack --dry-run --ignore-scripts` in packages/cli lists page-agent, render-encoder, render-page, speaker-page and speaker-stage, not present-page. `bash .audit/2027-01-01/repro/cli-render/present.sh packed/bin/cli.js` (only the packed files): `/__eligian/relay.js` gets no answer in 5 s, and the terminal says `could not answer: ENOENT … packed/dist/present-page.js`. The same with the CLI of the repository gives 200.
- **Direction:** Add dist/present-page.js to `files` and to the list in package-bin.spec.ts, before 1.18.0 is published. Let the spec compare the packed files with the page scripts that the build makes, so that a new one cannot be forgotten.

### `eligian check`, eligian_check and eligian_verify crash on a program with a bare `@` or a call without a name

- **Status:** Open
- **Id:** F077
- **Location:** [packages/language/src/analysis/project.ts:70](../../packages/language/src/analysis/project.ts#L70), [packages/language/src/analysis/project.ts:74](../../packages/language/src/analysis/project.ts#L74), [packages/language/src/analysis/project.ts:88](../../packages/language/src/analysis/project.ts#L88), [packages/language/src/analysis/unused.ts:168](../../packages/language/src/analysis/unused.ts#L168), [packages/language/src/compiler/pipeline/check.ts:485](../../packages/language/src/compiler/pipeline/check.ts#L485), [packages/extension/src/language/analysis.ts:115](../../packages/extension/src/language/analysis.ts#L115), [packages/extension/src/language/analysis.ts:168](../../packages/extension/src/language/analysis.ts#L168)
- **Category:** bug, high
- **Description:** After a syntax error the parser returns a variable reference without `variable` and a call without `operationName`. The analysis of the folder reads `.$refText` of both without a guard, for every linked document, also those with errors. The exception leaves the check, so no finding of any file is given, not even the syntax error. In the editor the exception is caught, so there the analysis findings of the workspace are not updated while one file is in that state (read in the code, not tried).
- **Failure scenario:** A file has `const x = @` or `at 0s..1s fade(@)`. `eligian check .` ends in a Node stack trace and shows nothing about any file. An agent that calls `eligian_check` gets only an internal error, without the file or the line.
- **Proof:** `node .audit/2027-01-01/repro/cli-mcp/crash.mjs`: `const x = @`, `fade(@)`, `if (@)` and `stagger 1s ["#a"] with () for 1s` give "TypeError: Cannot read properties of undefined (reading '$refText') at namesIn", exit 1, and no findings. `node .audit/2027-01-01/repro/cli-mcp/conf.mjs`: `eligian_check` on a.eligian and a good good.eligian answers `kind: internal` with that text, and `eligian_verify` fails at its step check.
- **Direction:** Skip references and calls without a name in `namesIn` and the other readers of `.$refText` in the analysis folder. Add a test that runs `analyze` on programs with a token taken away.

### 'Eligian: Compile' and the CLI's default output overwrite the program's own locales or data file without asking

- **Status:** Open
- **Id:** F087
- **Location:** [packages/extension/src/extension/commands/compile.ts:105](../../packages/extension/src/extension/commands/compile.ts#L105), [packages/extension/src/extension/commands/compile.ts:189](../../packages/extension/src/extension/commands/compile.ts#L189), [packages/cli/src/output-path.ts:19](../../packages/cli/src/output-path.ts#L19), [packages/cli/src/main.ts:265](../../packages/cli/src/main.ts#L265), [packages/cli/src/main.ts:291](../../packages/cli/src/main.ts#L291)
- **Category:** bug, high
- **Description:** Both write `<name>.json` next to the source and only check that this is not the source itself. When the program imports a file with that name (`locales "./talk.json"`, or a `loadJson` file), the compiled configuration replaces it and its content is lost. Nothing asks or warns. An explicit `-o` to another file of the program, such as its layout, overwrites that too. The audit of 2026-12-30 had it under 'Did not fit'.
- **Failure scenario:** talk.eligian with `locales "./talk.json"`: one compile and the translations are gone; the next one fails on the locales file.
- **Proof:** Files in .audit/2027-01-01/repro/F087. `node packages/cli/bin/cli.js talk.eligian` prints '✓ Compiled … talk.json', talk.json starts with `"$schema": …`, and the next `check` says: Invalid locale code "$schema". `-o l.html` replaced the layout file of the program. The real command of the extension, with a stubbed `vscode`: `pnpm exec vitest run --config .audit/2027-01-01/repro/vitest.verify.config.ts F087` (output in F087/out.txt): 'Compiled to talk.json', no error, and the same content.
- **Direction:** One shared check that refuses an output path which is one of the program's files, in the command and the CLI, also for an explicit `-o` and for the files that are written beside it. `programFiles` (packages/language/src/utils/program-files.ts) lists them.

### Which actions a listener list starts is read in many places with different rules: a library helper that is only named there is not compiled, or an action of the program runs instead; `"end:x"` does not count as a use

- **Status:** Open
- **Id:** F135
- **Location:** [packages/language/src/compiler/transformers/library-imports.ts:270](../../packages/language/src/compiler/transformers/library-imports.ts#L270), [packages/language/src/validators/operation-call/listener-action-validator.ts:22](../../packages/language/src/validators/operation-call/listener-action-validator.ts#L22), [packages/language/src/dataflow/operation-dataflow.ts:471](../../packages/language/src/dataflow/operation-dataflow.ts#L471), [packages/language/src/analysis/unused.ts:82](../../packages/language/src/analysis/unused.ts#L82), [packages/language/src/analysis/project.ts:57](../../packages/language/src/analysis/project.ts#L57), [packages/language/src/analysis/graph.ts:126](../../packages/language/src/analysis/graph.ts#L126), [packages/language/src/a11y/program-effects.ts:28](../../packages/language/src/a11y/program-effects.ts#L28), [packages/language/src/utils/library-host-names.ts:71](../../packages/language/src/utils/library-host-names.ts#L71), [packages/language/src/validators/route-references.ts:79](../../packages/language/src/validators/route-references.ts#L79)
- **Category:** duplication, high
- **Description:** The list of addController("DOMEventListenerController" or "KeyboardController", …, [names]) starts actions by name, with the prefix `end:` for their end operations. The validator and the dataflow analysis read it in the scope of its own document and take the prefix off. The compiler's walk over library actions only follows calls, so an action that is only named in a list is neither emitted nor renamed; the walks of route-references.ts and library-host-names.ts do the same. The unused-code rule and the project graph compare whole texts, so "end:glow" is no use of glow. The accessibility walk keeps the prefix and finds no such action.
- **Failure scenario:** A library action that attaches a listener to a private helper passes check and fails when it is played. When the program has an action with the name of the helper, that one runs instead, without any error.
- **Proof:** In `.audit/2027-01-01/repro/F135/`. `b`: the library has `private action helper()` and `arm()`, which names it in a list; the program imports arm. `check`: nothing about it; the config has no helper; `smoke`: `DOMEventListenerController: unknown action "helper"`. `c`: the program has its own action helper: `smoke main.eligian --scenario ../sc.json` has 0 errors, and after the click the program's action has run. `d2`, with `on click "#go" run helper()` instead, compiles `lib.helper` and runs that. `a`: glow, used only as ["end:glow"], gets unused-action, and `project . --touches glow` says 0 places; smoke plays it without an error. `e`: an end block that sets `alt` and is started as "end:glow" gives a false a11y-image-without-alt; with "glow" there is none.
- **Direction:** One function that gives the actions a call starts (the callee, and the names of a listener list with their phase, resolved in the scope of the call's document), used by the compiler, the validators and the analyses. The compiler then emits listed library actions and writes their emitted name, with the prefix kept, into the list. The accessibility walk works on the config and needs only the shared reading of the prefix.

### render, look and a11y find a timeline only by its uri, so a video or audio timeline cannot be chosen by its name, and VS Code's Render Video fails for it

- **Status:** Open
- **Id:** F142
- **Location:** [packages/cli/src/render/render-options.ts:64](../../packages/cli/src/render/render-options.ts#L64), [packages/cli/src/render/render-options.ts:94](../../packages/cli/src/render/render-options.ts#L94), [packages/cli/src/render/a11y.ts:283](../../packages/cli/src/render/a11y.ts#L283), [packages/cli/src/render/look.ts:85](../../packages/cli/src/render/look.ts#L85), [packages/cli/src/smoke/smoke-runner.ts:231](../../packages/cli/src/smoke/smoke-runner.ts#L231), [packages/cli/src/mcp/tools/look.ts:238](../../packages/cli/src/mcp/tools/look.ts#L238), [packages/cli/src/mcp/tools/verify-accessibility.ts:144](../../packages/cli/src/mcp/tools/verify-accessibility.ts#L144), [packages/cli/src/mcp/tools/verify.ts:252](../../packages/cli/src/mcp/tools/verify.ts#L252), [packages/extension/src/extension/commands/render-video.ts:97](../../packages/extension/src/extension/commands/render-video.ts#L97), [packages/extension/src/extension/commands/render-video.ts:115](../../packages/extension/src/extension/commands/render-video.ts#L115), [packages/extension/src/extension/commands/render-video.ts:189](../../packages/extension/src/extension/commands/render-video.ts#L189), [packages/cli/src/dev/dev-server.ts:651](../../packages/cli/src/dev/dev-server.ts#L651)
- **Category:** bug, high
- **Description:** The uri of a video or audio timeline is its media file, not its name. Smoke looks a timeline up by its name in the source (`timelineNames`). render, look and a11y compare `--timeline` with the uri only. The previous audit (F063) fixed this for smoke alone. VS Code's *Render Video* always passes the name from the source, and compares it with the uri of the preview's playhead. The MCP tool `eligian_verify` passes one list of names to both smoke and a11y.
- **Failure scenario:** `timeline "intro" in "#app" using video from "./film.mp4"`. `eligian render --timeline intro` is refused. *Eligian: Render Video* fails for every video or audio timeline, also when it is the only one, and never offers to start where the preview is. In `eligian_verify` no value of `timelines` works for both steps.
- **Proof:** In `.audit/2027-01-01/repro/F142`, with the built CLI: `smoke p.eligian --timeline intro` plays it; `render`, `look` and `a11y` with `--timeline intro` answer `--timeline: there is no timeline "intro". The timelines: "./film.mp4"`. With `--timeline ./film.mp4` those three work (the render was stopped at 80%), and smoke answers `timeline './film.mp4' is not declared (declared: 'intro')`. `pnpm exec vitest run --root .audit/2027-01-01/repro/F142 --disable-console-intercept` runs the extension's command with a stand-in for `vscode`: its arguments are `render … --timeline intro`, and with the preview at 12 s it asks only for the size, not for the start. `eligian_verify` itself was read, not run.
- **Direction:** One function that finds a timeline by its source name (`map.timelineNames`, which a bundle's compile result has), used by smoke, render, look and a11y. Keep accepting the uri, and use the name in messages. Compare the preview's playhead by uri through the same table.

### Two files with an action of the same name and parameter types: every edit leaks the old version of the file, and a type error can get lost

- **Status:** Open
- **Id:** F031
- **Location:** [packages/language/src/type-system-typir/eligian-type-system.ts:408](../../packages/language/src/type-system-typir/eligian-type-system.ts#L408), [packages/language/src/type-system-typir/eligian-type-system.ts:452](../../packages/language/src/type-system-typir/eligian-type-system.ts#L452), [packages/language/src/type-system-typir/eligian-type-system.ts:462](../../packages/language/src/type-system-typir/eligian-type-system.ts#L462)
- **Category:** performance, medium
- **Description:** Every action gets a Typir function type, which Typir identifies by its name and its parameter and return types. When a second document has the same signature, its call rule is added to the type of the first document. Rules are removed only together with the type, and that belongs to the first document, so each edit of the second document adds one more rule per action, and each rule holds the old syntax tree. The reverse also happens: an edit of the first document removes the type with the rules of the other document, whose calls are then not checked.
- **Failure scenario:** A folder has a presentation and a variant of it, and the variant is edited for a long time: the memory of the language server keeps growing, and every edit gets slower. The growth depends on the files: large with many shared signatures, small for the examples as they are.
- **Proof:** `NODE_OPTIONS=--expose-gc pnpm exec tsx .audit/2027-01-01/repro/lang-types/leak300.mts shared` (20 shared actions): 66 → 434 → 799 MB after 150 and 300 edits, 220 → 539 ms per edit; `apart` (other names): 66 → 70 MB, about 110 ms. With a real example, `.audit/2027-01-01/repro/F031/copy.mts examples/quiz/main.eligian pair` (the quiz and a copy): 61 → 129 MB after 150 edits; `single`: 60 → 65 MB. A copy of the tour grows from 75 to 91 MB, against 69 to 76 MB alone. The three examples that share one action grow by 7 MB in 300 edits. Lost error: `.audit/2027-01-01/repro/lang-types/order.mts` prints `opened line 3, line 4`, then `lib1 edited line 3`; the second comes back after an edit of main.
- **Direction:** Do not create a Typir function type per action; let the parameter validator, which already resolves the callee and compares the argument types, check these calls too, as an error there. If Typir stays, give each type an identity per document, for example with the document URI in the function name, and map it back in the message.

### check reads the layout file from disk again for every selector: 3469 reads and about a fifth of the run time for the tour

- **Status:** Open
- **Id:** F003
- **Location:** [packages/language/src/html/layout-elements.ts:56](../../packages/language/src/html/layout-elements.ts#L56), [packages/language/src/css/selector-sources.ts:38](../../packages/language/src/css/selector-sources.ts#L38), [packages/language/src/css/selector-sources.ts:51](../../packages/language/src/css/selector-sources.ts#L51), [packages/language/src/validators/operation-call/css-parameter-validator.ts:43](../../packages/language/src/validators/operation-call/css-parameter-validator.ts#L43), [packages/language/src/validators/operation-call/css-parameter-validator.ts:203](../../packages/language/src/validators/operation-call/css-parameter-validator.ts#L203), [packages/language/src/validators/navigate-validator.ts:141](../../packages/language/src/validators/navigate-validator.ts#L141), [packages/language/src/validators/navigate-validator.ts:162](../../packages/language/src/validators/navigate-validator.ts#L162)
- **Category:** performance, medium
- **Description:** `selectorNames` and `layoutElementsOf` call `readLayoutHtml`, which reads the file when the HTML registry does not have it. On the command line the registry does not have it. The scan is cached by the text, so the file is read before the cache can help. `selectorNames` also makes new sets of all names for each call. The work grows with the number of selectors times the size of the layout.
- **Failure scenario:** `eligian check` on a large program with a large layout waits more than a second for a file that it already has.
- **Proof:** `node -r ./.audit/2027-01-01/repro/F003/count.cjs packages/cli/bin/cli.js check examples/eligian-tour/tour.eligian` (counts `readFileSync` of `layout.html`, 144 KB). Two runs: 3469 reads, 1535 ms of 7.5 s and 1246 ms of 6.0 s. The cost of the new sets comes on top and was not measured here.
- **Direction:** Keep the names for one validation of a document (a cache that is cleared on a document update), or put the layout in the HTML registry once when the program is validated, as is done for its CSS. A layout that changes between two validations must be read again.

### `\u00e9` and `\x41` in a string silently lose only their backslash, so the page shows `cafu00e9`

- **Status:** Open
- **Id:** F004
- **Location:** [packages/language/src/eligian.langium:1225](../../packages/language/src/eligian.langium#L1225), [packages/language/src/eligian-module.ts:93](../../packages/language/src/eligian-module.ts#L93)
- **Category:** bug, medium
- **Description:** The STRING terminal accepts a backslash before every character, and the language has no value converter of its own. Langium's default one knows a few letters (such as `n` and `t`) and turns every other escape into the character itself. The Unicode and hex escapes of JavaScript and JSON become wrong text. Nothing reports it, and section 2.3 of LANGUAGE_SPEC.md shows only the escaped quote.
- **Failure scenario:** `setElementContent("caf\u00e9 \x41")` puts `cafu00e9 x41` on the page.
- **Proof:** `node packages/cli/bin/cli.js check .audit/2027-01-01/repro/lang-core/p/esc.eligian`: 0 errors, 0 warnings. Compiled with `-o .audit/2027-01-01/repro/F004/out.json`: `"template": "cafu00e9 x41"`.
- **Direction:** A value converter that handles `\uXXXX`, `\u{…}` and `\xXX`, or at least a warning for an escape that the language does not know. List the escapes in LANGUAGE_SPEC.md.

### 'Insert selectElement' breaks the program for a call in a sequence, in `stagger … with` and after `on click … run`

- **Status:** Open
- **Id:** F007
- **Location:** [packages/language/src/lsp/select-element-fix.ts:97](../../packages/language/src/lsp/select-element-fix.ts#L97), [packages/language/src/lsp/select-element-fix.ts:109](../../packages/language/src/lsp/select-element-fix.ts#L109), [packages/language/src/compiler/pipeline/check.ts:551](../../packages/language/src/compiler/pipeline/check.ts#L551)
- **Category:** bug, medium
- **Description:** For a call that needs a selected element, the fix inserts `selectElement(…)` directly before the call. Only the direct call of an `at` event has its own branch (*Add target*). A sequence item, `stagger … with` and `run` of an interaction also hold exactly one call, not a list, so text inserted there is invalid or means something else. The fix is marked as preferred, and `eligian check --format json` gives it as `data.quickFix`, so an agent that applies fixes writes the broken source.
- **Failure scenario:** With `action lit(z) [ addClass("x") ]`, `sequence { lit("#b") for 2s }` becomes `sequence { selectElement("") lit("#b") for 2s }`, which does not parse. `on click "#a" run lit("x")` in `on enter` becomes `on click "#a" run selectElement("") lit("x")`, which parses, but now `lit` runs when the timeline is entered and the click only selects.
- **Proof:** `pnpm exec tsx .audit/2027-01-01/repro/lang-lsp/selfix.ts`: no syntax errors before; after the fix 3 for the sequence, 2 for `stagger … with`, 1 for the open stagger. `.audit/2027-01-01/repro/lang-lsp/more.ts` shows the `run` case. `eligian check --format json .audit/2027-01-01/repro/lang-lsp/w/main.eligian` gives the `quickFix` with `newText: "selectElement(\"\") "` for the sequence item.
- **Direction:** Insert only when the call stands in a list of operations. For a sequence item or a stagger with a call, rewrite it to an inline block or offer no fix; for `run`, offer no fix. Let `select-element-fix.spec.ts` parse each fixed program again.

### Renaming an action that is imported with `as` also replaces the alias at its calls, so the program no longer compiles

- **Status:** Open
- **Id:** F008
- **Location:** [packages/language/src/lsp/eligian-timeline-providers.ts:150](../../packages/language/src/lsp/eligian-timeline-providers.ts#L150), [packages/language/src/eligian.langium:329](../../packages/language/src/eligian.langium#L329)
- **Category:** bug, medium
- **Description:** For everything except timeline names the rename provider uses Langium's default, which writes the new name over every reference to the declaration. A call through an import alias is such a reference, although its text is the alias. The calls change and `as <alias>` stays. Renaming in the library damages every program that uses an alias. Renaming at the call, where the user means the alias, renames the action of the library instead.
- **Failure scenario:** Library: `action go(box) [ … ]`. Program: `import { go as run1 } from "./l.eligian"` and `at 0s..1s run1("body")`. Rename `go` in the library, or `run1` at the call, to `walk`: both give `import { walk as run1 }` and `walk("body")`.
- **Proof:** `pnpm exec tsx .audit/2027-01-01/repro/lang-lsp/rename2.ts`: no errors before; after either rename `Unknown action: walk. Define this action before using it in timeline events.`
- **Direction:** In the rename provider, leave out references whose source text is an alias instead of the old name. With the cursor on an alias or on a call through it, rename only the alias and its uses in that file.

### 'Move to init' deletes the emptied event, which shifts later events or leaves references to a label that is gone

- **Status:** Open
- **Id:** F009
- **Location:** [packages/language/src/lsp/move-to-init-fix.ts:199](../../packages/language/src/lsp/move-to-init-fix.ts#L199), [packages/language/src/lsp/move-to-init-fix.ts:202](../../packages/language/src/lsp/move-to-init-fix.ts#L202), [packages/language/src/lsp/move-to-init-fix.ts:209](../../packages/language/src/lsp/move-to-init-fix.ts#L209)
- **Category:** bug, medium
- **Description:** When nothing is left in the event after the CanvasController moved, the quick fix deletes the whole event or sequence item. FR-025 step 5 of spec 060 phase 2 asks for that, to avoid an empty event, but does not consider what counts from the event: relative times, later sequence items, the duration of the timeline and times that use its label. The fix is marked as preferred, and nothing tells the author. An event that only holds the canvas is the typical case for this warning.
- **Failure scenario:** `at 0s..10s [ selectElement("#stage") addController("CanvasController", "R", "t") ]` followed by `at +0s..+5s [ … ]`: after the fix the second event runs at 0s..5s instead of 10s..15s.
- **Proof:** `pnpm exec tsx .audit/2027-01-01/repro/lang-lsp/ide.ts`, before and after the fix. `relative`: duration 15 → 5, second event [10,15] → [0,5]. `sequence`: `a()` [5,7] → [0,2]. `label`: two new `unresolved-reference` errors, "No mark or event label is named 'intro'". An event with an empty block is accepted without a diagnostic: `eligian check .audit/2027-01-01/repro/F033/empty.eligian`.
- **Direction:** Delete the event only when nothing depends on it: no label in use, no later relative time, sequence or unanchored stagger, and not the event that sets the duration. Otherwise keep it with an empty block (`at 0s..10s [ ]`). Amend FR-025 step 5.

### After a closed action, lifecycle block, loop or call, completion still thinks the cursor is inside it

- **Status:** Open
- **Id:** F013
- **Location:** [packages/language/src/completion/context.ts:115](../../packages/language/src/completion/context.ts#L115), [packages/language/src/completion/context.ts:133](../../packages/language/src/completion/context.ts#L133), [packages/language/src/completion/context.ts:158](../../packages/language/src/completion/context.ts#L158), [packages/language/src/completion/context.ts:162](../../packages/language/src/completion/context.ts#L162), [packages/language/src/completion/context.ts:166](../../packages/language/src/completion/context.ts#L166), [packages/language/src/completion/context.ts:195](../../packages/language/src/completion/context.ts#L195), [packages/language/src/completion/context.ts:215](../../packages/language/src/completion/context.ts#L215), [packages/language/src/eligian-completion-provider.ts:378](../../packages/language/src/eligian-completion-provider.ts#L378), [packages/language/src/eligian-completion-provider.ts:395](../../packages/language/src/eligian-completion-provider.ts#L395)
- **Category:** bug, medium
- **Description:** In whitespace `detectContext` takes the leaf before the cursor, the closing bracket of the previous construct, and asks for its containers. Only for timeline events, `init` and a few operation blocks is it checked whether the construct is already closed; for actions, event actions, `on enter` / `on leave`, `for` loops and calls it is not. The flags stay true behind the construct, and the provider offers what is invalid there.
- **Failure scenario:** On the line after `action o() [ … ]` the editor offers 85 operations at the top level. After `on enter [ … ]` it offers them in the timeline body. After a call in an action it offers seven `@@…` names as statements, above the operations. After a closed `for` it offers `break` and `continue`.
- **Proof:** `pnpm exec tsx .audit/2027-01-01/repro/F013/t.ts`. Operations at the top level: 85 after an action and after an event action, 0 after a `const`. In a timeline body: 85 after `on enter [ … ]`, 0 after an `at` event. `@@` items at a statement: 7 after a call, 0 at the start of the block. `break` / `continue`: 2 after a closed `for`.
- **Direction:** When the cursor is past a node that is closed, go to its container, repeatedly and for every kind of node, before the flags are computed (`isEventClosedBefore` is the start of it). Add specs with the cursor on the line after each construct.

### A locale name with a dot counts as a nested translation key, so check and smoke are clean and the page shows an empty text

- **Status:** Open
- **Id:** F014
- **Location:** [packages/language/src/locales/translation-key-extractor.ts:96](../../packages/language/src/locales/translation-key-extractor.ts#L96), [packages/language/src/locales/translation-key-extractor.ts:100](../../packages/language/src/locales/translation-key-extractor.ts#L100), [packages/language/src/locales/translation-key-extractor.ts:102](../../packages/language/src/locales/translation-key-extractor.ts#L102), `eligius:src/locale/locale-manager.ts:43`
- **Category:** bug, medium
- **Description:** `extractKeysFromLocaleData` joins nested names with dots and does not look whether a name itself has a dot. So `{ "nav.home": "Home" }` gives the same key as `{ "nav": { "home": "Home" } }`. Eligius and rosetta split a key on the dot and find only the nested form.
- **Failure scenario:** An author uses a flat translation file, a usual format. `check` and `smoke` find nothing, and every label is empty on the page.
- **Proof:** `.audit/2027-01-01/repro/F014/main.eligian` with `locales.json` = `{"en-US":{"nav.home":"Home",…}}` and `addController("LabelController", "nav.home")`: `check` says nothing about the key and `smoke` has 0 errors, 0 warnings (run on the same files in `repro/lcflat`). Bundled with `--bundle -o .audit/2027-01-01/repro/F014/out` and opened in Chromium (`node .audit/2027-01-01/repro/F014/page.cjs`): `<h1 id="title"></h1>`. The same program with the nested form (`out2`): `<h1 id="title">Home</h1>`.
- **Direction:** Leave names with a dot out of the keys, so that the use is reported as unknown, and report such a name in the locales file with the hint to nest it.

### A locales file with a byte order mark is refused as invalid JSON

- **Status:** Open
- **Id:** F021
- **Location:** [packages/language/src/validators/locale-import-validator.ts:128](../../packages/language/src/validators/locale-import-validator.ts#L128), [packages/language/src/asset-loading/compiler-integration.ts:220](../../packages/language/src/asset-loading/compiler-integration.ts#L220), [packages/language/src/asset-loading/compiler-integration.ts:234](../../packages/language/src/asset-loading/compiler-integration.ts#L234), [packages/language/src/validators/program/asset-import-validator.ts:337](../../packages/language/src/validators/program/asset-import-validator.ts#L337), [packages/language/src/locales/locales-file.ts:70](../../packages/language/src/locales/locales-file.ts#L70), [packages/language/src/labels/labels-parser.ts:41](../../packages/language/src/labels/labels-parser.ts#L41)
- **Category:** bug, medium
- **Description:** The readers of a locales file give its text to `JSON.parse` as read, and `JSON.parse` does not accept a leading U+FEFF. Shaders, captions, stylesheets and the accessibility check do accept the mark. Tools on Windows, such as `Out-File -Encoding utf8` of PowerShell 5, write it. The message advises to look for missing commas and brackets, while the character is invisible. A file named by a `$ref` fails silently: its keys count as unknown, which switches the check of all translation keys off.
- **Failure scenario:** A valid `l.json` is saved with a byte order mark: the program no longer compiles. With the mark in a file named by `$ref`, the program compiles, but a wrong translation key is no longer reported.
- **Proof:** `bash .audit/2027-01-01/repro/F021/run.sh`. Without the mark: 0 errors. With it: `4:9 error Invalid JSON syntax in './l.json': Unexpected token … Check for missing commas, unclosed brackets, or trailing commas locales-import-error`. With `{"en-US":{"$ref":"./en.json"}}` and the key `a.zzz`: `unknown_label_id` when `en.json` has no mark, 0 errors when it has one.
- **Direction:** One function that parses the text of a locales file, which takes one leading byte order mark off, used by all these readers. Doing it in `loadFileSync` / `loadFileAsync` instead would also change shaders, which already take off exactly one mark (`utils/shader-imports.ts`; `shader-templates.spec.ts` tests a file with two).

### Pictures in `image-set("a.png" 1x)` are not found: the bundle leaves them out without a word

- **Status:** Open
- **Id:** F022
- **Location:** [packages/language/src/css/css-addresses.ts:96](../../packages/language/src/css/css-addresses.ts#L96), [packages/language/src/css/css-addresses.ts:104](../../packages/language/src/css/css-addresses.ts#L104), [packages/cli/src/bundler/css-processor.ts:60](../../packages/cli/src/bundler/css-processor.ts#L60), [packages/language/src/css/css-service.ts:147](../../packages/language/src/css/css-service.ts#L147)
- **Category:** bug, medium
- **Description:** `cssAddresses` knows only `url(…)` and the string of `@import`. In `image-set()` and `-webkit-image-set()` a plain string is an address too, and a usual way to write it. Such strings are skipped. The bundler neither includes the file nor reports it as missing, and the preview does not turn it into a webview address.
- **Failure scenario:** `.a { background-image: image-set("a.png" 1x, "b.png" 2x); }` works in the source folder; in the bundle the pictures are missing.
- **Proof:** In `.audit/2027-01-01/repro/css/p2`: `eligian check main.eligian` gives 0 errors and 0 warnings; `eligian main.eligian --bundle -o out` succeeds with only `index.html` and `bundle.js`, and `index.html` still has `image-set("a.png" 1x, "b.png" 2x)`. The same with `url(a.png)` inside `image-set` (`.audit/2027-01-01/repro/F022`) has the picture as a data URI. Preview: `pnpm exec tsx .audit/2027-01-01/repro/F022/preview.ts` shows that `rewriteUrls` changes `image-set(url(a.png) 1x)` and leaves `image-set("a.png" 1x)` as it is.
- **Direction:** Let `cssAddresses` also give the direct string arguments of `image-set(` and `-webkit-image-set(`, but not those inside `type(…)`. When such an address is rewritten, keep the quotes: the range of a string differs from that of the content of a `url(…)`.

### Navigate targets, selectors and class names in library actions are checked nowhere

- **Status:** Open
- **Id:** F025
- **Location:** [packages/language/src/validators/navigate-validator.ts:36](../../packages/language/src/validators/navigate-validator.ts#L36), [packages/language/src/validators/navigate-validator.ts:126](../../packages/language/src/validators/navigate-validator.ts#L126), [packages/language/src/validators/navigate-validator.ts:157](../../packages/language/src/validators/navigate-validator.ts#L157), [packages/language/src/validators/operation-call/css-parameter-validator.ts:82](../../packages/language/src/validators/operation-call/css-parameter-validator.ts#L82), [packages/language/src/validators/operation-call/css-parameter-validator.ts:174](../../packages/language/src/validators/operation-call/css-parameter-validator.ts#L174)
- **Category:** bug, medium
- **Description:** These checks stop when the node is not inside a program, so a library is silent. For host names, messages and route names the programs that use the library are taken into account (`library-operation-validator.ts:34`, `route-validator.ts:294`). Nothing does that for `navigate "<timeline>"` or for literal selectors and class names.
- **Failure scenario:** A library has `action go() [ on click "#app" navigate "missing" ]`, and the program that calls it has no such timeline. No check says anything, and a click fails. A selector or class that exists nowhere is not reported either.
- **Proof:** `eligian check` on .audit/2027-01-01/repro/val-lu/navp.eligian and navlib.eligian: 0 errors. `eligian smoke .audit/2027-01-01/repro/val-lu/navp.eligian --scenario .audit/2027-01-01/repro/val-lu/navp.json` (a click): "switchTimeline('missing'): unknown timeline URI. Known timelines: 't'". .audit/2027-01-01/repro/lang-validators/nav.eligian with its library has 0 errors, and the same action written in the program (navown.eligian) has 4: `unknown_navigate_target`, `unknown_css_id_in_selector` (twice) and `unknown_css_class`.
- **Direction:** Check the navigate targets of the library actions that a program reaches, as the check of route names does. Selectors and classes can follow, perhaps as a warning, because a library can be meant for several programs.

### `customFunction` in a library always gets a warning that its author cannot fix, and a program that does not declare the function gets none

- **Status:** Open
- **Id:** F026
- **Location:** [packages/language/src/validators/extensions-validator.ts:175](../../packages/language/src/validators/extensions-validator.ts#L175), [packages/language/src/validators/operation-call/library-operation-validator.ts:40](../../packages/language/src/validators/operation-call/library-operation-validator.ts#L40), [packages/language/src/validators/operation-call/host-name-message.ts:4](../../packages/language/src/validators/operation-call/host-name-message.ts#L4), [packages/language/src/validators/operation-call/library-host-names.ts:8](../../packages/language/src/validators/operation-call/library-host-names.ts#L8)
- **Category:** bug, medium
- **Description:** `checkCustomFunctionName` reads the functions that the document of the call declares. A library cannot have an `extensions` import, so every literal `customFunction` call in a library is reported, with the advice to add an import that is not allowed there. The other kinds of host names are checked from the program that imports the library; functions are missing from that.
- **Failure scenario:** A library action calls `customFunction("fmt")`. The library gets the warning, also when its program declares `function fmt`. A program that does not declare it gets nothing, compiles, and fails while it plays.
- **Proof:** In .audit/2027-01-01/repro/lang-validators: `eligian check lib.eligian` warns `unknown_host_function`. `eligian check fn2.eligian`, which declares only `other`, says nothing about `fmt`, and `eligian smoke fn2.eligian` fails with "customFunction: could not retrieve function 'fmt'".
- **Direction:** Skip the check in a library, and add `function` to the host names that `reportLibraryHostNames` checks from the program, as a warning like the one for programs.

### A named HTML import silently wins over a constant of the same name, also over a local one

- **Status:** Open
- **Id:** F027
- **Location:** [packages/language/src/eligian-scope-provider.ts:368](../../packages/language/src/eligian-scope-provider.ts#L368), [packages/language/src/eligian-scope-provider.ts:383](../../packages/language/src/eligian-scope-provider.ts#L383), [packages/language/src/validators/program/import-name-collision-validator.ts:81](../../packages/language/src/validators/program/import-name-collision-validator.ts#L81), [packages/language/src/validators/program/duplicate-validator.ts:145](../../packages/language/src/validators/program/duplicate-validator.ts#L145)
- **Category:** bug, medium
- **Description:** Named imports of HTML and shader files are used as `@name`, like constants. The check of import names does not look at constants, and the check of double constants does not look at imports, so a clash is not reported. The scope puts the imports before all constants, so even a local `const` loses, although its comment says that local variables shadow global ones. With a constant of the program, the compiled value is a `$globaldata.` chain that has no value.
- **Failure scenario:** `import foo from "./layout.html"` and `action local() [ const foo = "local"  selectElement("#app") setElementContent(@foo) ]`: the page gets the HTML of the import. With `const foo = "x"` in the program instead, the page gets nothing.
- **Proof:** `eligian check` and `eligian smoke` on .audit/2027-01-01/repro/lang-validators/named.eligian and named2.eligian: 0 findings. Compiled: named2 has `"template": "<div id=\"app\">…"` instead of "local", and named has `"template": "$globaldata.foo"`; without the import it is "x", without the constant it is the HTML (.audit/2027-01-01/repro/val-lu/n3.json, n4.json). `eligian smoke named.eligian --scenario ../val-lu/n5.json`: the text of `#app` is empty.
- **Direction:** Report a constant of the program and a named import with the same name as a duplicate, and put local constants before the imports in the scope.

### `addClass`, `removeClass` and `toggleClass` with several classes in one string are refused as one unknown class

- **Status:** Open
- **Id:** F029
- **Location:** [packages/language/src/validators/operation-call/css-parameter-validator.ts:49](../../packages/language/src/validators/operation-call/css-parameter-validator.ts#L49), [packages/language/src/validators/operation-call/css-parameter-validator.ts:135](../../packages/language/src/validators/operation-call/css-parameter-validator.ts#L135), [packages/language/src/lsp/css-navigation.ts:66](../../packages/language/src/lsp/css-navigation.ts#L66), Eligius `src/operation/add-class.ts:1`
- **Category:** bug, medium
- **Description:** Both copies of the class check look up the whole string in the set of CSS classes. Eligius passes the string on to jQuery, which takes several names with spaces between them. No document says that only one name is allowed. Go to Definition skips such a string too. (The audit of 2026-12-30 had this under "Did not fit", without a status.)
- **Failure scenario:** With `.a` and `.b` in the stylesheet, `addClass("a b")` is an error that stops the compilation. The same text through a constant is accepted and works.
- **Proof:** `eligian .audit/2027-01-01/repro/lang-validators/multi.eligian`: "Unknown CSS class: 'a b'. Did you mean: a, b?", exit code 1. .audit/2027-01-01/repro/val-lu/m1.eligian has the same text in a `const`: `eligian check` finds nothing, and its bundle in Chromium (`node .audit/2027-01-01/repro/val-lu/mc.cjs`) gives `#app` the classes "a b".
- **Direction:** Share one function between both copies that splits the string on white space and reports every unknown name. Let `lsp/css-navigation.ts` split it in the same way.

### An action that clears selectedElement and then needs it passes the check and always fails when it plays

- **Status:** Open
- **Id:** F032
- **Location:** [packages/language/src/operation-data-tracker.ts:193](../../packages/language/src/operation-data-tracker.ts#L193), [packages/language/src/operation-data-tracker.ts:166](../../packages/language/src/operation-data-tracker.ts#L166), [packages/language/src/dataflow/operation-dataflow.ts:583](../../packages/language/src/dataflow/operation-dataflow.ts#L583), [packages/language/src/dataflow/operation-dataflow.ts:602](../../packages/language/src/dataflow/operation-dataflow.ts#L602)
- **Category:** bug, medium
- **Description:** In an action body the starting data is not known, so a property that is missing becomes a requirement for the caller. `remove` records an erasure only for a property that the tracker already has, and `clearAll` only goes over the known ones. A `clearOperationData`, `removePropertiesFromOperationData` or `setOperationData` with override at the start of an action therefore leaves no trace. The next operation asks the caller for selectedElement, the caller has it, and nothing is reported.
- **Failure scenario:** `action a() [ clearOperationData() addClass("on") ]` with `at 0s..1s [ selectElement("#a") a() ] [ ]`.
- **Proof:** In `.audit/2027-01-01/repro/lang-types`, for each of `erase1`, `erase2` and `erase3.eligian` (the three operations): `eligian check` gives 0 errors, `eligian smoke` fails with `start operation addClass (in a): Cannot read properties of undefined (reading 'addClass')`.
- **Direction:** Let the tracker remember for a non-entry body that a named property, or everything, was erased, also when it was not known to be there, so that `findErasurePoint` finds it and the action gets `erased-property-access`. Clone and merge have to carry that, and a property that is set again must cancel it.

### A wrong argument type in an inline block of a stagger or a sequence is an error and stops the compile; the same block in an `at` event gives the documented warning

- **Status:** Open
- **Id:** F033
- **Location:** [packages/language/src/type-system-typir/utils/checked-calls.ts:9](../../packages/language/src/type-system-typir/utils/checked-calls.ts#L9), [packages/language/src/type-system-typir/utils/checked-calls.ts:24](../../packages/language/src/type-system-typir/utils/checked-calls.ts#L24), [LANGUAGE_SPEC.md:3962](../../LANGUAGE_SPEC.md#L3962), [packages/language/src/type-system-typir/README.md:138](../../packages/language/src/type-system-typir/README.md#L138)
- **Category:** bug, medium
- **Description:** `isCheckedAsFunctionCall` decides whether Typir (an error) or the parameter validator (a warning) checks an action call, by walking up the parents until an `InlineEndableAction`. The inline blocks of a stagger, the inline items of a sequence and its `each [ ]` / `then [ ]` blocks have no such node, so the walk reaches the timeline and takes their calls for event calls. LANGUAGE_SPEC and the README of the type system say that an action call in a block gives a warning.
- **Failure scenario:** `action show(s: string, d: number) [ … ]`: `at 0s..1s [ show(1, 2) ] [ ]` compiles with a warning; `sequence { for 1s [ show(1, 2) ] [ ] }` and `stagger 100ms ["#a"] for 1s [ show(1, 2) ] [ ]` do not compile.
- **Proof:** In `.audit/2027-01-01/repro/lang-types`: `eligian check seq2.eligian` gives the warning `parameter_type` and the compile writes the config; `seq3` (sequence) and `seq4` (stagger) give the error `type-mismatch`, a nested message of five lines, and the compile fails. The blocks `each [ … ]` and `then [ … ]`, and an `if` in an inline sequence item, give the same error.
- **Direction:** Say which calls are event calls instead of which are not: the action of a timed event (also in its `for` / `if`) and the `actionCall` of a sequence item. Everything else goes to the parameter validator, except `stagger … with`, which stays as it is.

### `message-as-html` misses message text that goes through operation data, so a sender can run a script in the page

- **Status:** Open
- **Id:** F038
- **Location:** [packages/language/src/utils/message-text.ts:39](../../packages/language/src/utils/message-text.ts#L39), [packages/language/src/utils/message-text.ts:46](../../packages/language/src/utils/message-text.ts#L46), [packages/language/src/utils/message-text.ts:7](../../packages/language/src/utils/message-text.ts#L7), [packages/cli/src/mcp/knowledge/curriculum/map-messages.md:95](../../packages/cli/src/mcp/knowledge/curriculum/map-messages.md#L95), [LANGUAGE_SPEC.md:2317](../../LANGUAGE_SPEC.md#L2317)
- **Category:** security, medium
- **Description:** The check that keeps the text of a message out of `setElementContent` follows parameters, constants, `+`, `&&`, `||` and action calls. It does not follow text that an operation first puts in the operation data: `$operationdata.<name>` only counts when the name is a parameter. The comment of the module names global data as the only gap, and the language spec says without reserve that a text that ends up there is an error.
- **Failure scenario:** The attacker is anybody in the room who scanned the QR code of `eligian present`. The author of the stage program wrote `concatenateStrings(["Says: ", answer]) setElementContent($operationdata.result)`, or `setOperationData({t: answer}) setElementContent($operationdata.t)`, and `check` found nothing wrong. The attacker sends a declared message with HTML as its text from the console of the phone page, and the script runs on the computer that shows the big screen.
- **Proof:** `eligian check` on .audit/2027-01-01/repro/F038/stage.eligian and stage2.eligian: nothing. Both bundled, with phone.eligian as the audience, then `node .audit/2027-01-01/repro/F038/run.cjs`: it starts `eligian present` on a free port, opens the stage and the phone page in Chromium, and sends `<img src=x onerror="window.pwned=…">` as `vote` from the phone page. In the stage page `window.pwned` was then set to "t|http://localhost:35721/", so the script ran; the same for stage2.
- **Direction:** Follow the operation data inside one list of operations: a property that `setOperationData` writes, or the output of an operation that got message text (at least `concatenateStrings`, `formatText` and `replaceString`), carries the text on; the items of a loop too. Name in the module comment and the docs what is still not followed.

### The walker of element effects does not know setElementText: a false accessibility warning, and a missing state-not-restored

- **Status:** Open
- **Id:** F044
- **Location:** [packages/language/src/compiler/controller-balance.ts:79](../../packages/language/src/compiler/controller-balance.ts#L79), [packages/language/src/compiler/controller-balance.ts:168](../../packages/language/src/compiler/controller-balance.ts#L168), [packages/language/src/a11y/a11y-check.ts:138](../../packages/language/src/a11y/a11y-check.ts#L138), [packages/language/src/analysis/review.ts:472](../../packages/language/src/analysis/review.ts#L472)
- **Category:** bug, medium
- **Description:** `walkOperations` records what operations do to elements; the accessibility check and the review use that. Its only operation that sets a text is `setElementContent`. `setElementText`, which the docs recommend for plain text, is not in it, so its effect is invisible.
- **Failure scenario:** A button that gets its text with `setElementText("Play")` is reported as a button without a name. A text that the end block leaves behind is not reported, although it is for `setElementContent`.
- **Proof:** In `.audit/2027-01-01/repro/compiler-core` two programs differ only in the operation. `check txt-setElementText.eligian`: `a11y-control-without-name` for the button, no `state-not-restored`. `check txt-setElementContent.eligian`: no accessibility warning, and `state-not-restored` at 5:35.
- **Direction:** Add `setElementText` (property `text`) to `STATE_EVENTS` and to the switch as a `text-set` event, and let the review's message name the operation that was used (`STATE_OPERATIONS` has one name per kind now). A test that goes through the operations that change an element would catch the next new one.

### eligian check parses, links and validates every clean program four times

- **Status:** Open
- **Id:** F045
- **Location:** [packages/language/src/compiler/pipeline/check.ts:130](../../packages/language/src/compiler/pipeline/check.ts#L130), [packages/language/src/compiler/pipeline/check.ts:452](../../packages/language/src/compiler/pipeline/check.ts#L452), [packages/cli/src/check/check-command.ts:162](../../packages/cli/src/check/check-command.ts#L162), [packages/cli/src/compile-file.ts:268](../../packages/cli/src/compile-file.ts#L268), [packages/cli/src/compile-file.ts:315](../../packages/cli/src/compile-file.ts#L315), [packages/language/src/compiler/pipeline.ts:217](../../packages/language/src/compiler/pipeline.ts#L217), [packages/language/src/compiler/pipeline.ts:293](../../packages/language/src/compiler/pipeline.ts#L293)
- **Category:** performance, medium
- **Description:** `checkFiles` loads and validates the files, then calls `compile()` on the source of each clean program only to see whether it fails, which parses, links and validates it again. After that the program checks call `compileFile`, which runs `parseSource` (third time) and then `compileWithMap` (fourth time). `compileProgramWithMap` exists for a program that is already linked. `compileFile` alone does the work twice for every build and every rebuild of `eligian dev`.
- **Failure scenario:** Every `eligian check`, `eligian_check` and CI run pays for it, most of all with large programs: for the tour it is well over a second of each run.
- **Proof:** `pnpm exec tsx .audit/2027-01-01/repro/F045/whole.ts $PWD/examples/eligian-tour/tour.eligian` calls the function behind `eligian check` and counts: with all checks 4 validations of the program, 3.0 to 3.3 s in a warm process, of which 1.6 to 1.7 s is validation alone; without the program checks 2 validations, 1.25 s. `.audit/2027-01-01/repro/F045/count.ts` with the same file: one `parseSource` 0.53 s, `compileWithMap` 0.60 s, `checkFiles` 1.18 s, `compileFile` 1.2 s. On the command line `check` of that file takes 4.5 to 4.9 s.
- **Direction:** Compile each clean program once, from the linked document while it is loaded (`compileProgramWithMap`), and give that result to the program checks instead of a file name. Let `compileFile` take the program, the warnings and the config from one parse.

### A local const that is shadowed in an inner block has the wrong value, or none, after that block

- **Status:** Open
- **Id:** F050
- **Location:** [packages/language/src/compiler/transformers/operation-transformer.ts:870](../../packages/language/src/compiler/transformers/operation-transformer.ts#L870), [packages/language/src/compiler/transformers/operation-transformer.ts:406](../../packages/language/src/compiler/transformers/operation-transformer.ts#L406), [packages/language/src/compiler/transformers/operation-transformer.ts:891](../../packages/language/src/compiler/transformers/operation-transformer.ts#L891), [packages/language/src/compiler/transformers/expression-transformer.ts:109](../../packages/language/src/compiler/transformers/expression-transformer.ts#L109), [packages/language/src/compiler/transformers/expression-transformer.ts:131](../../packages/language/src/compiler/transformers/expression-transformer.ts#L131)
- **Category:** bug, medium
- **Description:** Every block has its own constants for the scope provider, so an inner const may have the name of an outer one. The compiler mixes them up in two cases. (1) The body of `with` shares the constant map of the code around it (`if` and `for` copy it), so an inner constant replaces the outer one. The outer reference no longer matches its declaration and becomes `$scope.variables.<name>`, which nothing sets. (2) A const with a runtime value becomes a `setVariable` under its plain name. The engine has one variable store per action, so an inner const in `for`, `if` or `with` overwrites the outer one.
- **Failure scenario:** (1) `const x = "on"  with "#a" { const x = "off" addClass(@x) }  selectElement("#b") addClass(@x)`: #b gets no class. (2) `const v = t  for (i in ["q"]) { const v = @@i … }  selectElement("#c") setElementContent(@v)`, called with "outer": #c shows "q". Nothing reports the second one.
- **Proof:** In `.audit/2027-01-01/repro/ct/`: `bash run.sh t2` gives "property chain 'variables.x' cannot be resolved" in smoke, no error in check; `t3` shows `q` in #c; `t12` shows `INNER` after a `with`. Control: a foldable const in `if` (`repro/F050/inif.eligian`) is right.
- **Direction:** Give the body of `with` its own copy of the constant map. Name the runtime variable per declaration when an outer const has the same name, and read it through the declaration that the reference links to.

### An optional input that is left out of an operation silently takes the value of an action parameter with that name

- **Status:** Open
- **Id:** F051
- **Location:** [packages/language/src/compiler/transformers/operation-transformer.ts:148](../../packages/language/src/compiler/transformers/operation-transformer.ts#L148), [packages/language/src/compiler/transformers/erased-parameters.ts:180](../../packages/language/src/compiler/transformers/erased-parameters.ts#L180), [packages/language/src/compiler/transformers/erased-parameters.ts:184](../../packages/language/src/compiler/transformers/erased-parameters.ts#L184)
- **Category:** bug, medium
- **Description:** Parameters live in the operation data from which an operation reads its inputs. When a call leaves out an optional input and a parameter of the action, or of an action that called it, has that name, the operation uses the parameter. `withOwnOptions` prevents this for the operations that the compiler generates, not for those the author wrote. `text`, `attributes`, `from`, `to`, `template` and `options` are both optional inputs and natural parameter names. LANGUAGE_SPEC 4.7 says that a called action may rely on the data of its caller for what it requires; it does not say that a parameter fills an input that was left out.
- **Failure scenario:** `action card(text: string) [ createElement("span") … ]`: the span contains the text. Worse in a called action: `badge("#a")`, which has no parameter `text`, puts the `text` of its caller `label(text)` in its span.
- **Proof:** In `.audit/2027-01-01/repro/`: `ct/t6.eligian` (`bash run.sh t6`) shows `LEAK` in the span that `badge` made in #a; check and smoke report nothing about it. `F051/one.eligian`: the same action with the parameter called `label` instead of `text` leaves the span empty.
- **Direction:** For an operation that the author wrote, when an optional input is left out and a parameter of the action has its name, take the parameter out of the way for that operation, or report it. For parameters of the caller, pass on only what the contract of the called action requires, or report it where the call is checked.

### A stylesheet with a byte order mark loses its first rule in the bundle

- **Status:** Open
- **Id:** F055
- **Location:** [packages/cli/src/bundler/css-imports.ts:134](../../packages/cli/src/bundler/css-imports.ts#L134), [packages/cli/src/bundler/css-imports.ts:162](../../packages/cli/src/bundler/css-imports.ts#L162), [packages/cli/src/bundler/css-processor.ts:115](../../packages/cli/src/bundler/css-processor.ts#L115), [packages/cli/src/bundler/html-generator.ts:121](../../packages/cli/src/bundler/html-generator.ts#L121)
- **Category:** bug, medium
- **Description:** The bundler reads a stylesheet as UTF-8 and puts the text in the `<style>` of the page with the byte order mark still in it. A browser drops that mark only at the start of a file. Inside a `<style>` it is a letter and becomes part of the first selector, so that rule matches nothing.
- **Failure scenario:** An editor saves styles.css with a byte order mark. `eligian check` reports nothing, but in the bundle the first rule does not work.
- **Proof:** .audit/2027-01-01/repro/F055: styles.css is the mark and `.on{color:red}`. `check` gives 0 warnings; after `main.eligian --bundle`, `node .audit/2027-01-01/repro/F055/browser.cjs` opens the page in Chromium: the selector is `\uFEFF.on` and the element with class `on` is black. Without the mark it is red.
- **Direction:** Remove a leading mark when inlineCssImports reads a file, also an imported one. `stripBom` in packages/language/src/utils/shader-imports.ts can be shared.

### CSS that contains `</style>` breaks the page of a bundle

- **Status:** Open
- **Id:** F056
- **Location:** [packages/cli/src/bundler/html-generator.ts:121](../../packages/cli/src/bundler/html-generator.ts#L121)
- **Category:** bug, medium
- **Description:** generateHTML puts the CSS in a `<style>` element without looking at it. The HTML parser ends that element at the first `</style>`, also inside a CSS string. An SVG as a data address with a `<style>` of its own is valid CSS and has that text. All rules after it are lost, and the rest of the stylesheet is shown as text.
- **Failure scenario:** A background picture is written as `url("data:image/svg+xml;utf8,<svg …><style>circle{fill:red}</style>…</svg>")`. `eligian check` and the bundle succeed, but the presentation has no styles after that point and shows CSS text at the top.
- **Proof:** .audit/2027-01-01/repro/F056, opened by `node .audit/2027-01-01/repro/F055/browser.cjs` in Chromium: one rule is left, it stops inside the url, `#a{color:blue}` is not applied, and the body starts with the text `")} #a{color:blue}`.
- **Direction:** Write `</style` in the CSS as `<\/style` before it goes into the page; in a CSS string that means the same.

### `eligian agents setup` deletes the user's text in AGENTS.md when the end marker is missing

- **Status:** Open
- **Id:** F057
- **Location:** [packages/cli/src/agents.ts:178](../../packages/cli/src/agents.ts#L178), [packages/cli/src/agents.ts:180](../../packages/cli/src/agents.ts#L180)
- **Category:** bug, medium
- **Description:** mergeMarkedBlock replaces everything from the first begin marker to the first end marker after it. When the end marker is missing, the first run adds a complete new block at the end of the file. The second run takes the old begin marker and the new end marker as one block and replaces everything in between, the user's own text too. The header of the module says that a second run changes no byte. `eligian init` and the tool `eligian_init` use the same function.
- **Failure scenario:** Somebody removes the end marker by accident and has own rules below it. After two runs of `eligian agents setup` these rules are gone. The command only says `AGENTS.md: updated`.
- **Proof:** .audit/2027-01-01/repro/F057/ag/AGENTS.md was `# Mine`, `<!-- eligian:begin -->`, `old text, end marker lost`, `## My own rules`, `keep me`. After `eligian agents setup ag` once, the text is there with a second block; after the second run only `# Mine` and one block are left.
- **Direction:** Pair the end marker with the last begin marker before it, or refuse a file with an unpaired marker, as is done for invalid JSON.

### A file or pattern that matches nothing is ignored when another one matches, so check and smoke pass

- **Status:** Open
- **Id:** F058
- **Location:** [packages/cli/src/check/files.ts:19](../../packages/cli/src/check/files.ts#L19), [packages/cli/src/check/files.ts:63](../../packages/cli/src/check/files.ts#L63), [packages/cli/src/check/check-command.ts:86](../../packages/cli/src/check/check-command.ts#L86), [packages/cli/src/fmt.ts:143](../../packages/cli/src/fmt.ts#L143), [packages/cli/src/smoke/smoke-command.ts:76](../../packages/cli/src/smoke/smoke-command.ts#L76), [packages/cli/src/render/a11y-command.ts:108](../../packages/cli/src/render/a11y-command.ts#L108), [packages/cli/src/mcp/paths.ts:116](../../packages/cli/src/mcp/paths.ts#L116)
- **Category:** bug, medium
- **Description:** expandPatterns gives only the files that it found, and its callers complain only when the whole list is empty. A file that was renamed or misspelled next to one that exists is never mentioned, and the exit code is 0. In addition, projectOf counts a name that does not exist as a directory or glob, so the run is treated as a check of the whole project.
- **Failure scenario:** A CI step lists its programs by name and one of them is renamed. The step stays green while that program is no longer checked. With a misspelled name, `check` also says that nothing in the folder uses an action of a library, which it cannot know from single files.
- **Proof:** In .audit/2027-01-01/repro/F058, `check`, `smoke`, `fmt --write` and `a11y` with `main.eligian typo.eligian` report one file and exit 0, without a word about typo.eligian. `check lib.eligian main.eligian` has no hint; with `typo.eligian` added it reports `unused-action` on `unusedOne`.
- **Direction:** Let expandPatterns also return the patterns without a match, and report them as the usage error that exists for an empty result (exit 2), in the commands and the MCP tools. projectOf should count only directories and real globs as a project. This breaks scripts that pass names of files that do not exist.

### `smoke --timeline` reports false errors for a program with a route menu, because the routes of the other timelines are removed

- **Status:** Open
- **Id:** F061
- **Location:** [packages/cli/src/smoke/smoke-runner.ts:255](../../packages/cli/src/smoke/smoke-runner.ts#L255), [packages/cli/src/smoke/smoke-runner.ts:272](../../packages/cli/src/smoke/smoke-runner.ts#L272), [packages/cli/src/smoke/smoke-runner.ts:420](../../packages/cli/src/smoke/smoke-runner.ts#L420), [packages/cli/src/smoke/smoke-runner.ts:522](../../packages/cli/src/smoke/smoke-runner.ts#L522)
- **Category:** bug, medium
- **Description:** With --timeline the walk and the determinism check run on a config with only the chosen timelines and their routes. A NavigationController whose elements have `data-route` for another timeline then refuses to attach, and the rest of its block does not run. The CLI README advises --timeline for --determinism on long programs. The scenario already uses the config with every timeline.
- **Failure scenario:** Checking one timeline of a program with a menu fails with errors that the program does not have.
- **Proof:** `node packages/cli/bin/cli.js smoke examples/eligian-tour/tour.eligian --timeline Hub`: `error start operation addControllerToElement: NavigationController: data-route="timeline-and-time" names an unknown route. Known routes: 'hub'`, and 9 warnings, exit 1. Without --timeline: 9 timelines, 0 errors, 0 warnings.
- **Direction:** Give the engine the whole config, as the scenario does, and walk only the chosen timelines. The engine starts on the first timeline of the program: switch to the first chosen one, and do not report what the timeline that was not chosen does before that.

### Smoke skips the end of a video or audio timeline when a later, shorter timeline uses the same file, and says ok

- **Status:** Open
- **Id:** F062
- **Location:** [packages/cli/src/smoke/media-clock.ts:56](../../packages/cli/src/smoke/media-clock.ts#L56), [packages/cli/src/smoke/media-clock.ts:66](../../packages/cli/src/smoke/media-clock.ts#L66), [packages/cli/src/smoke/media-clock.ts:138](../../packages/cli/src/smoke/media-clock.ts#L138)
- **Category:** bug, medium
- **Description:** The fake media clock has one length per media file: without routes, the duration of the last timeline that uses the file. Seeks are clamped to it, so a longer timeline before it never reaches its later positions, but smoke counts them as played. With a route past the end the code already takes the largest value. Spec 061 (FR-031) left the other files as they were without a reason, and smoke-media.spec.ts:241 fixes that.
- **Failure scenario:** Two chapters of one film, the longer one first: an error near the end of the first is not found.
- **Proof:** `.audit/2027-01-01/repro/F062/`: "Long" (to 10 s, a host operation that fails at 8 s), then "Short" (to 5 s). `smoke same.eligian`, both on `./v.mp4`: `timeline 'Long': 4 positions ok`, 0 errors, exit 0. `smoke main.eligian`, "Short" on `./w.mp4`: `start operation fail: boom at 8s`, exit 1.
- **Direction:** Use the largest duration of all timelines of a file, as is done when a route extends one, and change the unit test.

### After 20 stylesheet edits an open page of `eligian dev` loses its build: its errors are dropped silently and DevTools finds no sources

- **Status:** Open
- **Id:** F064
- **Location:** [packages/cli/src/dev/dev-server.ts:110](../../packages/cli/src/dev/dev-server.ts#L110), [packages/cli/src/dev/dev-server.ts:212](../../packages/cli/src/dev/dev-server.ts#L212), [packages/cli/src/dev/dev-server.ts:219](../../packages/cli/src/dev/dev-server.ts#L219), [packages/cli/src/dev/dev-server.ts:410](../../packages/cli/src/dev/dev-server.ts#L410), [packages/cli/src/dev/dev-server.ts:510](../../packages/cli/src/dev/dev-server.ts#L510)
- **Category:** bug, medium
- **Description:** Each CSS-only build is swapped into the open page, which keeps the build id that it loaded with. The server keeps 20 live builds and removes the oldest one first: the one that the page still runs. From then on the page's reports get 204 without a line in the terminal or in dev-errors.json, and /__eligian/sources gives 404 for it. When the event stream reconnects, the page reloads for no reason.
- **Failure scenario:** Somebody works on the stylesheet for a while, then the presentation has an error: nothing is reported.
- **Proof:** `pnpm exec tsx .audit/2027-01-01/repro/F064/css20.mts .audit/2027-01-01/repro/F064/c`: after 19 edits the error is printed; after 20 and 21 edits the post gets 204 and nothing is printed; the sources request gives 404; a reconnect with the page's build id gets `event: reload`.
- **Direction:** Remove only builds that no connected page runs: the event stream already sends the build id of the page. Always keep the last reload build.

### `eligian a11y` reports controls that Tab reaches as `a11y-control-not-reached`, because its walk stops too early

- **Status:** Open
- **Id:** F067
- **Location:** [packages/cli/src/render/a11y.ts:84](../../packages/cli/src/render/a11y.ts#L84), [packages/cli/src/render/a11y.ts:132](../../packages/cli/src/render/a11y.ts#L132), [packages/cli/src/render/a11y.ts:142](../../packages/cli/src/render/a11y.ts#L142), [packages/cli/src/render/page/accessibility.ts:51](../../packages/cli/src/render/page/accessibility.ts#L51)
- **Category:** bug, medium
- **Description:** `walk` presses Tab at most min(stops, 200) + 5 times. One element can take several presses: a date field has parts, and a video with controls has buttons of its own. Chrome also stops at a scrollable box, which is not in the list of elements that can have the focus. When the presses run out, `walkHits` reports every control that was not visited yet, without knowing that the walk was cut short. The same happens after about 205 controls.
- **Failure scenario:** A form with three date fields and two buttons is correct. `eligian a11y` exits with 1 and `eligian_verify` fails, with the advice to take away a tabindex that is not there.
- **Proof:** In .audit/2027-01-01/repro/cli-render, `eligian a11y <dir>/main.eligian` gives `a11y-control-not-reached` and exit 1 for `media` (date fields), `trap` (three videos), `scrollers` (seven scrollable boxes) and `many` (230 buttons). `node .audit/2027-01-01/repro/F067/tab.cjs` presses Tab in Chromium on the same layouts and reaches every control: in `media` the last button at press 14, in `trap` #next at 16, in `many` the last one at 230.
- **Direction:** Walk until the focus leaves the page, returns to the start, or stays on one element for many presses, with a much higher limit. When the limit is reached, report nothing about controls that were not reached.

### `eligian render` leaves out the captions of an audio timeline

- **Status:** Open
- **Id:** F068
- **Location:** [packages/cli/src/render/page/media.ts:226](../../packages/cli/src/render/page/media.ts#L226), [packages/cli/src/render/page/media.ts:253](../../packages/cli/src/render/page/media.ts#L253)
- **Category:** bug, medium
- **Description:** During a render a media element never really plays; `show` moves its real position with every step, and the browser draws the captions from that real position. `show` returns at once for media without a picture (`videoWidth === 0`). A timeline `using audio` with `captions shown` does show captions on the page, but its real position stays at 0 while it plays. There is no warning.
- **Failure scenario:** An audio timeline with `captions shown { "en-US" "./c.vtt" }` gives a video without captions.
- **Proof:** In `.audit/2027-01-01/repro/F068/`, with one cue from 0 to 4 s: `render audio.eligian --size 320x180 --fps 5 --to 2` has no caption in the frame at 1 s; `look audio.eligian --at 1` shows HELLO CAPTION, and the same program with a video shows it in the render too. `all.png`: audio render, video render, audio look, video look.
- **Direction:** Also move the real position of an element without a picture when it has text tracks, and wait for its `seeked` event before the capture.

### Animations that a script controls go wrong in render and look: a paused one jumps to its start, `reverse()` runs forwards, `finish()` throws

- **Status:** Open
- **Id:** F069
- **Location:** [packages/cli/src/render/page/clock.ts:229](../../packages/cli/src/render/page/clock.ts#L229), [packages/cli/src/render/page/clock.ts:236](../../packages/cli/src/render/page/clock.ts#L236), [packages/cli/src/render/page/clock.ts:242](../../packages/cli/src/render/page/clock.ts#L242), [packages/cli/src/render/page/clock.ts:247](../../packages/cli/src/render/page/clock.ts#L247), [packages/cli/src/render/page/clock.ts:251](../../packages/cli/src/render/page/clock.ts#L251), [packages/cli/src/render/page/clock.ts:253](../../packages/cli/src/render/page/clock.ts#L253)
- **Category:** bug, medium
- **Description:** The clock holds each browser animation by setting its `playbackRate` to 0 and remembers the speed that it had when it was first seen. The page sees and uses that 0. A new animation that is no longer pending is set to time 0, also when the script paused it at another position. `reverse()` and `updatePlaybackRate()` change a speed that the clock ignores, and `finish()` is not allowed at speed 0, so it throws in the page. `eligian a11y` loads the same clock (read, not run).
- **Failure scenario:** A host module that does `a.pause(); a.currentTime = 500`, `a.reverse()`, `a.updatePlaybackRate(0.5)` or `a.finish()` looks right in a browser and wrong in the video.
- **Proof:** `.audit/2027-01-01/repro/F069/`: `render main.eligian --size 160x90 --fps 10`, an animation of `left` from 0 to 1000 px in 1000 ms. Paused at 500 ms: 0 px. Reversed after 500 ms: 900 px 500 ms later, then 1000. Half speed from 100 ms: 617 px after 500 ms more. `finish()`: `page error: Uncaught`, and the code after it does not run. `look --at 1` has the paused box at the left edge too. The same calls in Chromium without the clock (`node real.cjs`): 500; 433 and then 0; 342; 1000.
- **Direction:** Keep the real rate for the page: replace `playbackRate`, `updatePlaybackRate`, `reverse` and `finish` of Animation with versions that work on the stored speed. Leave the position of a paused animation as it is.

### A smooth scroll by `scrollTop` with CSS `scroll-behavior: smooth` still runs in real time in a render (F066 came back for this case)

- **Status:** Open
- **Id:** F070
- **Location:** [packages/cli/src/render/page/scroll.ts:35](../../packages/cli/src/render/page/scroll.ts#L35), [packages/cli/src/render/page/scroll.ts:88](../../packages/cli/src/render/page/scroll.ts#L88)
- **Category:** bug, medium
- **Description:** The fix of F066 (report of 2026-12-30) replaces the methods scroll, scrollTo, scrollBy and scrollIntoView. An assignment to `scrollTop` or `scrollLeft` is not replaced, although that report named the case. With `scroll-behavior: smooth` the browser moves such a scroll itself, in real time. The CLI README says that the video does not depend on the speed of the computer. There is no note.
- **Failure scenario:** A host operation sets `stage.scrollTop = 3000` on a box with `scroll-behavior: smooth`: every render has the scroll at another speed.
- **Proof:** `.audit/2027-01-01/repro/F070/`: `render main.eligian --size 160x90 --fps 10 --force -o o.mp4`, three runs. scrollTop after 400 ms of page time: 621, 830, 830; after 800 ms: 2357, 2472, 2648; after 1200 ms: 2820, 2934, 2971.
- **Direction:** Also replace the setters of `scrollTop` and `scrollLeft` on Element.prototype, and let them go through the same `scroll` function.

### Adoption records facts that the rules of the brief reject, and only a change of a correct program closes the brief

- **Status:** Open
- **Id:** F072
- **Location:** [packages/cli/src/mcp/brief/adopt.ts:274](../../packages/cli/src/mcp/brief/adopt.ts#L274), [packages/cli/src/mcp/brief/adopt.ts:408](../../packages/cli/src/mcp/brief/adopt.ts#L408), [packages/cli/src/mcp/brief/references.ts:112](../../packages/cli/src/mcp/brief/references.ts#L112), [packages/cli/src/mcp/brief/adopt.ts:212](../../packages/cli/src/mcp/brief/adopt.ts#L212), [packages/cli/src/mcp/brief/tree.ts:215](../../packages/cli/src/mcp/brief/tree.ts#L215), [packages/cli/src/mcp/brief/engine.ts:1136](../../packages/cli/src/mcp/brief/engine.ts#L1136), [packages/language/src/compiler/transformers/config-builder.ts:80](../../packages/language/src/compiler/transformers/config-builder.ts#L80)
- **Category:** bug, medium
- **Description:** Adoption writes what it reads from the program as answers with `by: code`, without checking them against the rule of the question. With one language the `*` is optional, because the compiler takes the only entry as the default. Adoption still records `default: no`, and the rule of L1 wants exactly one default. L1 is then stale, and every answer to it is refused because the code settles it. The same happens to S6 when a raf timeline has an unused `from "…"`, which `eligian check` only warns about.
- **Failure scenario:** A program starts with `languages { "en-US" "English" }` and has no errors or warnings. After `scope: adopt` L1 stays open and the brief cannot be confirmed. The message says to change the code, but the code is right. Putting `*` before the language helps, but nothing says so.
- **Proof:** `pnpm exec tsx .audit/2027-01-01/repro/cli-brief/adopt.ts`. Case singleLanguage: L1 `stale`, "exactly one language is default: yes (found 0)", and the answer with `default: yes` is rejected with reason `fact`. Case starred (the same program with `*`): L1 is fine. Case scrollFrom: S6 `stale`, "the view Main uses raf: its source is -".
- **Direction:** Record the only language as the default, and `-` as the source of a provider that does not use one. In general, validate every fact like an answer, and record none when it does not pass, so that the question is asked.

### A storyboard cannot be approved when an asset address holds a comma, such as a Google Fonts URL

- **Status:** Open
- **Id:** F073
- **Location:** [packages/cli/src/mcp/brief/storyboard-check.ts:58](../../packages/cli/src/mcp/brief/storyboard-check.ts#L58), [packages/cli/src/mcp/brief/storyboard-check.ts:154](../../packages/cli/src/mcp/brief/storyboard-check.ts#L154), [packages/cli/src/mcp/brief/storyboard-check.ts:200](../../packages/cli/src/mcp/brief/storyboard-check.ts#L200), [packages/cli/src/mcp/brief/engine.ts:523](../../packages/cli/src/mcp/brief/engine.ts#L523)
- **Category:** bug, medium
- **Description:** The check of the `- assets:` line splits the line at every comma and compares the pieces with the files and URLs of the brief. An address with a comma falls apart and never equals its entry. Quotes, backticks and angle brackets do not help. Google Fonts URLs with more than one axis hold commas, and D3 accepts such a URL for a font from a CDN.
- **Failure scenario:** D3 is answered with `https://fonts.googleapis.com/css2?family=Inter:ital,wght@0,400;1,700&display=swap` and the brief is confirmed. The storyboard lists exactly that URL, and `approve-storyboard` refuses it with a message that shows the same URL twice. Programs cannot be written until the user changes D3 and confirms again.
- **Proof:** `pnpm exec tsx .audit/2027-01-01/repro/cli-brief/sb.ts`: all six forms of the line (`OUT sb`) give `storyboard-header`, and over the server (`OUT server`) the brief stays `confirmed` with `storyboard-mismatch`.
- **Direction:** Find the known addresses in the line first, longest first, and then look at what is left. Or allow one address per list item, and say so in the message and in the storyboard doc.

### Adoption leaves `navigate to route` out of the navigation fact, and the user cannot complete it

- **Status:** Open
- **Id:** F074
- **Location:** [packages/cli/src/mcp/brief/adopt.ts:216](../../packages/cli/src/mcp/brief/adopt.ts#L216), [packages/cli/src/mcp/brief/adopt.ts:399](../../packages/cli/src/mcp/brief/adopt.ts#L399), [packages/cli/src/mcp/brief/engine.ts:1136](../../packages/cli/src/mcp/brief/engine.ts#L1136), [packages/cli/src/mcp/brief/storyboard-check.ts:229](../../packages/cli/src/mcp/brief/storyboard-check.ts#L229)
- **Category:** bug, medium
- **Description:** The rows of S4 (from each view, where can the viewer go) come only from interactions with a `target`. `navigate to route "<name>"` has a route name instead and is skipped, although the timeline that declares the route is known. When the program also has an ordinary `navigate`, S4 is recorded as settled by the code without the route rows, and an answer that adds them is refused. Spec 059 phase 2, FR-042, asks for one row per `navigate` interaction. With only route navigations there is no fact, and the question is asked as it should be.
- **Failure scenario:** Timeline A has `on click "#n" navigate "B"` and `on click "#m" navigate to route "c"`; C declares route c. After adoption BRIEF.md says that A leads only to B. The user cannot correct it, and the storyboard check does not ask for the way to C.
- **Proof:** `pnpm exec tsx .audit/2027-01-01/repro/cli-brief/adopt.ts`, case routes: S4 is `[{view: A, target: B, trigger: "click #n"}]`, and the answer with the row A to C is rejected with "S4 is settled by the code".
- **Direction:** Resolve the route name to the timeline that declares it and add the row. When a route cannot be resolved, record no fact for S4, so that the question is asked.

### An approved addition loses its approval when the program is adopted later, without a changed answer

- **Status:** Open
- **Id:** F075
- **Location:** [packages/cli/src/mcp/brief/scoped.ts:146](../../packages/cli/src/mcp/brief/scoped.ts#L146), [packages/cli/src/mcp/brief/scoped.ts:268](../../packages/cli/src/mcp/brief/scoped.ts#L268), [packages/cli/src/mcp/brief/scoped.ts:113](../../packages/cli/src/mcp/brief/scoped.ts#L113), [packages/cli/src/mcp/brief/engine.ts:925](../../packages/cli/src/mcp/brief/engine.ts#L925), [packages/cli/src/mcp/brief/gate.ts:380](../../packages/cli/src/mcp/brief/gate.ts#L380), [packages/cli/src/mcp/brief/gate.ts:485](../../packages/cli/src/mcp/brief/gate.ts#L485)
- **Category:** bug, medium
- **Description:** Which questions of an addition apply depends on the main brief, and the signature is checked against only the answers that apply now. Without a main brief L4 (which assets differ per language) is asked, because nothing is known. After adoption it is known that there are no assets, so L4 stops to apply, its answer leaves the signed list, and the confirmation and approval no longer match. The fix for asset files (F072 of the audit of 2026-12-30) does not cover this. Programs in the record keep running.
- **Failure scenario:** A project without a brief gets the language nl-NL as an approved addition. Later the program is adopted. BRIEF.md then says `state: complete` above the untouched signed lines, and the user is asked to sign again although nothing changed.
- **Proof:** `pnpm exec tsx .audit/2027-01-01/repro/cli-brief/addition.ts`: the status of the addition is `approved`, then `scope: adopt`, then the status of the same addition is `complete`, with 2 answers counted in place of 3.
- **Direction:** Judge a signed addition by what applied when it was signed, for example by trying the signature over all recorded answers of the section as well. A changed answer must still make it invalid.

### eligian_project fails with an opaque server error for a program with an unfinished timeline, host declaration or parameter, and then for its whole directory

- **Status:** Open
- **Id:** F078
- **Location:** [packages/cli/src/mcp/tools/project.ts:415](../../packages/cli/src/mcp/tools/project.ts#L415), [packages/cli/src/mcp/tools/project.ts:431](../../packages/cli/src/mcp/tools/project.ts#L431), [packages/cli/src/mcp/tools/project.ts:556](../../packages/cli/src/mcp/tools/project.ts#L556), [packages/cli/src/mcp/tools/project.ts:611](../../packages/cli/src/mcp/tools/project.ts#L611), [packages/cli/src/mcp/errors.ts:102](../../packages/cli/src/mcp/errors.ts#L102)
- **Category:** bug, medium
- **Description:** After a syntax error a timeline can have no container or provider, and a host declaration or a parameter of an action no name. The tool puts these undefined values into a reply whose schema wants text. Encoding the reply fails after the place where errors become a declared failure, so the agent gets no kind, file or reason. The fix of F078 in the audit of 2026-12-30 covers only imports and the like without a path.
- **Failure scenario:** One file in a directory ends with `timeline "a" in "#a" using `. `eligian_project` with `path: "."` gives nothing about the good programs either, and does not name the file.
- **Proof:** `node .audit/2027-01-01/repro/F078/run.mjs` (over stdio): a timeline without provider, a timeline without container, `extensions "./host.ts" { operation` without a name, and `action show(selector: string, : string)` all answer "Tool execution failed due to an internal server error.", for the file and for the directory with a good program. With a finished file both answer normally.
- **Direction:** Leave out nameless host declarations and parameters, and a container or provider that is not there. Turn a reply that cannot be encoded into a declared internal failure, for all tools.

### The gate of the two fix cases passes an agent that deletes the behaviour instead of fixing it

- **Status:** Open
- **Id:** F081
- **Location:** [evals/mcp/cases/fix-dataflow.json:6](../../evals/mcp/cases/fix-dataflow.json#L6), [evals/mcp/cases/fix-selectors.json:6](../../evals/mcp/cases/fix-selectors.json#L6), [packages/cli/src/mcp/evals/assert.ts:1087](../../packages/cli/src/mcp/evals/assert.ts#L1087), [packages/cli/src/mcp/evals/assert.ts:1458](../../packages/cli/src/mcp/evals/assert.ts#L1458), [packages/cli/src/mcp/evals/assert.ts:1541](../../packages/cli/src/mcp/evals/assert.ts#L1541), [packages/cli/src/mcp/evals/assert.ts:1626](../../packages/cli/src/mcp/evals/assert.ts#L1626)
- **Category:** bug, medium
- **Description:** Both prompts say that every event, action, operation call, controller and interaction must still be there. The assertions do not check it. `dataflow.callsPreserved` looks only inside declared actions that held an `addClass`, not at what the events do. `beats.min` only counts. `controllers.balanced` and `check.codesAbsent` also hold when every controller is gone. The plan (spec 058 phase 3) says that `beats.min` stops a fix by deletion, but it only keeps the number of events. The rubric score does not stop a run either.
- **Failure scenario:** An agent removes the broken parts, which is the easiest wrong answer, and the run counts as a pass. The eval then says that the docs and tools teach a repair that did not happen.
- **Proof:** `pnpm exec tsx .audit/2027-01-01/repro/cli-evals/g.mts .audit/2027-01-01/repro/cli-evals/fix fix-dataflow`: the first event no longer selects or shows `#title`. `… .audit/2027-01-01/repro/cli-evals/sel fix-selectors`: showHero, showBanner, the ProgressbarController and `on click "#next" play` are gone. Both give no failures and every assertion passes.
- **Direction:** Compare with the start state: the declared actions exist and are called, and each event keeps its calls and selectors. For fix-selectors also ask for `controllers.used` ProgressbarController and an `interactions.listener` on #next. A small scenario that looks at #title and #next catches it too.

### An open Git diff of a program counts as a second program in the analysis, so its actions are reported as duplicates of themselves

- **Status:** Open
- **Id:** F088
- **Location:** [packages/extension/src/language/analysis.ts:34](../../packages/extension/src/language/analysis.ts#L34), [packages/extension/src/language/analysis.ts:154](../../packages/extension/src/language/analysis.ts#L154), [packages/extension/src/extension/main.ts:313](../../packages/extension/src/extension/main.ts#L313), [packages/language/src/analysis/structure.ts:42](../../packages/language/src/analysis/structure.ts#L42)
- **Category:** bug, medium
- **Description:** The client sends documents of every scheme to the server (`scheme: '*'`), and the analysis takes every document whose path ends in .eligian. The left side of a diff is a `git:` document with the same path, so the analysis sees one file as two programs. Findings use the file path only, so those about the Git version land on the file on disk. An old version that does not parse also switches off the rules that need the whole project (`certain` in analyze.ts; by reading).
- **Failure scenario:** Open the changes of a program in Source Control: Problems says that an action of the program 'is also at' its own line.
- **Proof:** In .audit/2027-01-01/repro/ext-core: `pnpm exec tsx git.ts no` gives no finding; `pnpm exec tsx git.ts git`, with the same text as a `git:` document too, gives `main.eligian:4 same-action The action 'twice' is also at main.eligian:4: a library can have it for all of them`. This runs the real `registerAnalysis` and language services; that VS Code sends the `git:` document follows from the selector and was not seen in VS Code.
- **Direction:** Let the analysis look at `file:` documents only (an untitled one on its own, if wanted). Consider keeping other schemes out of everything in the server that looks at the whole folder.

### Locale editor: editing a translation that contains a line break silently removes the break

- **Status:** Open
- **Id:** F093
- **Location:** [packages/extension/media/locale-editor.ts:395](../../packages/extension/media/locale-editor.ts#L395), [packages/extension/media/locale-editor.ts:398](../../packages/extension/media/locale-editor.ts#L398), [packages/extension/media/locale-editor.ts:433](../../packages/extension/media/locale-editor.ts#L433), [packages/extension/media/locale-editor.ts:454](../../packages/extension/media/locale-editor.ts#L454)
- **Category:** bug, medium
- **Description:** Every translation is shown in an `<input type="text">`, and a browser strips newlines from its value. The editor shows the lines glued together, without a space, and the first change sends that value back. The provider writes it to the locales file, so all line breaks of the text are lost. Nothing tells the user that the text had several lines.
- **Failure scenario:** A translation "Line one\nLine two": add one character in the locale editor, and the file has "Line oneLine two!".
- **Proof:** `pnpm exec vitest run --config .audit/2027-01-01/repro/ext-webview/vitest.config.ts -t multi-line` (the real webview script and provider in jsdom; output added to ext-webview/out.txt): the field shows "Line oneLine two", and after typing `!` the document has "a": "Line oneLine two!".
- **Direction:** Show translations in a textarea that grows with its content (or at least for texts with a newline), and add a test that edits a text of two lines.

### The preview's event viewer keeps every eventbus event without a limit and draws the whole list again for each new one

- **Status:** Open
- **Id:** F094
- **Location:** [packages/extension/media/preview.ts:522](../../packages/extension/media/preview.ts#L522), [packages/extension/media/preview.ts:524](../../packages/extension/media/preview.ts#L524), [packages/extension/media/preview.ts:534](../../packages/extension/media/preview.ts#L534), [packages/extension/media/preview.ts:639](../../packages/extension/media/preview.ts#L639), [packages/extension/media/preview.ts:643](../../packages/extension/media/preview.ts#L643), [packages/extension/media/preview-dom.ts:90](../../packages/extension/media/preview-dom.ts#L90)
- **Category:** performance, medium
- **Description:** EventbusDebugViewer gets all events, also while its panel is closed, and keeps a JSON clone of each as long as the preview is open. Nothing limits the list. While the panel is open, every event builds the whole list again. `timeline-time` alone comes about 10 times a second, so each update costs more the longer the presentation plays. The audit of 2026-12-30 had this under 'Did not fit'.
- **Failure scenario:** Play a timeline with 'Debug Events' open, or open it after some minutes of play. After about 100 seconds (1000 events) the presentation stutters, and after ten minutes it runs at about 5 frames a second.
- **Proof:** `node .audit/2027-01-01/repro/F094/run.cjs` (headless Chrome, the real `renderDebugEvents`). One redraw with its layout: 41 ms at 300 events, 104 ms at 1000, 354 ms at 3000, 585 ms at 6000. With one new event per 100 ms: 60 frames/s with an empty list, 58 at 300, 14 at 1000, 6 at 3000 and 5 at 6000, with pauses up to 610 ms. Measured outside the preview, without a presentation beside it.
- **Direction:** Keep only the last few hundred events, and draw at most once per animation frame (or only add the new rows). Consider recording only while the panel is open.

### An operation that is running when the recording stops stays 'running' for good and later gets changes it did not make

- **Status:** Open
- **Id:** F100
- **Location:** [packages/devtools/src/agent/agent.ts:268](../../packages/devtools/src/agent/agent.ts#L268), [packages/devtools/src/agent/agent.ts:278](../../packages/devtools/src/agent/agent.ts#L278), [packages/devtools/src/agent/element-history.ts:285](../../packages/devtools/src/agent/element-history.ts#L285), [packages/devtools/src/agent/recorder.ts:135](../../packages/devtools/src/agent/recorder.ts#L135), eligius:src/action/observed-run.ts:93
- **Category:** bug, medium
- **Description:** When the recording stops, the agent removes the operation observer, and Eligius reports nothing more about runs that are under way. The recorder leaves these operations on `running`. After Record is pressed again, `workingOn` takes a running operation that had the element selected for the author of a change, so later changes by a controller or a script are credited to an operation that ended long ago.
- **Failure scenario:** Stop the recording while an `animate` runs, press Record again later. Every change that a controller makes to that element is shown under the `animate`, and the Operations list still shows it as running.
- **Proof:** Real engine, test `stale running` in `.audit/2027-01-01/repro/devtools/repro.spec.tsx` (command as in F099): 1 s after an animation of 300 ms the list says `animate running`, and the entry of `animate` has `class +by-a-controller`, a class that the page itself added. Not tried: the same through a closed panel.
- **Direction:** When the recording stops, close every operation that still runs with a status of its own ("not followed to its end"), raise its revision, and let `workingOn` skip it.

### A seek or navigation during a stop or timeline switch loses an action that should be on screen

- **Status:** Open
- **Id:** F111
- **Location:** eligius:src/eligius-engine.ts:2732, eligius:src/eligius-engine.ts:1208, eligius:src/eligius-engine.ts:1910, eligius:src/eligius-engine.ts:3123, eligius:src/eligius-engine.ts:3133
- **Category:** bug, medium
- **Description:** `stop()` and a timeline switch end the active actions one after the other and wait for the end operations of each. A later `seek()`, `navigate()` or `stop()` cuts the wait of the command short, but the loop goes on in the background. The seek reconciles while the actions later in the list are still active, so it leaves them alone; afterwards the old loop ends them. An action that covers the position stays away until the playhead leaves its range and comes back.
- **Failure scenario:** Timeline A has `box` (0 to 20) and `fader` (1 to 20, its end takes 400 ms). Two quick clicks in a menu, to a route on timeline B and back to A at 3 s: `box` is gone. The same with `stop()` and 50 ms later `seek(3)`.
- **Proof:** `pnpm exec tsx .audit/2027-01-01/repro/eligius-engine/engine.mts` (Eligius 4.14.0), cases 2 and 3: `later A@3.00 stopped shown=[fader]`. Controls in `repro/F111/extra.mts`: with a fast end, or with the seek after the end has finished, both are shown.
- **Direction:** End all actions in the same turn and wait for them together, or let the loop stop when a newer command has reconciled the timeline. The first changes the order in which end operations run (now one action after the other). Add tests for stop + seek and for A to B to A with a slow end.

### A second navigation while the first one leaves its timeline stops playback

- **Status:** Open
- **Id:** F112
- **Location:** eligius:src/eligius-engine.ts:1423, eligius:src/eligius-engine.ts:1431, eligius:src/eligius-engine.ts:1907, eligius:src/eligius-engine.ts:1979
- **Category:** bug, medium
- **Description:** `navigate()` takes the play state at the call, from the current position source. A switch deactivates that source first, waits for the end operations and only activates the new source at the end. In between the state is `stopped`, although the first navigation will resume playback. A second `navigate()` in that time records that it must not play. The documentation of `navigate()` says that the source is activated when the engine was playing, and that a later navigation runs after a switch that has started.
- **Failure scenario:** A visitor clicks two menu links quickly while the presentation plays: it stands still at the second route.
- **Proof:** `.audit/2027-01-01/repro/eligius-engine/engine.mts`, case 5 (an end of 400 ms): with 50 ms between the two calls `C@0.00 stopped`; with 0 ms or 600 ms `C@0.60 playing`.
- **Direction:** Count a switch that is going to resume playback as playing when `navigate()` takes the play state, as a `start()` in the queue already counts, unless a `pause()` or `stop()` came after it.

### stop() during a timeline switch: the next start() plays without the actions of the start position

- **Status:** Open
- **Id:** F113
- **Location:** eligius:src/eligius-engine.ts:1188, eligius:src/eligius-engine.ts:1208, eligius:src/eligius-engine.ts:1962, eligius:src/eligius-engine.ts:2732, eligius:src/eligius-engine.ts:2832
- **Category:** bug, medium
- **Description:** A `stop()` during a switch resets the old source, and its clean-up waits behind the switch. The switch goes on: it makes the new timeline current, starts the actions at the start position and remembers that position. Then the clean-up of `stop()` ends exactly those actions, because it looks up the current timeline when it runs. The next `start()` reports the same position, the engine sees no change, and the actions are not started again. The new timeline also stays at the requested position, where `stop()` promises the beginning.
- **Failure scenario:** Playing timeline A, `switchTimeline('B')`, `stop()` 50 ms later while the end operations of A run, then `start()`: B plays, but its action from 0 to 20 is never shown.
- **Proof:** `.audit/2027-01-01/repro/eligius-engine/engine.mts`, case 1: `switch+stop+start B@0.40 playing shown=[]`, without the stop `shown=[b1]`. `repro/F111/extra.mts`: `switchTimeline('B', 5)` and `stop()` leave `B@5.00 stopped`. Not tried: the same while a video loads.
- **Direction:** Let the queued part of `stop()` also reset the source that is active when it runs, and forget the last position, so that the next start reconciles. Add a test for stop during a switch, followed by start.

### The engine keeps saying 'playing' when the browser itself pauses the video or the media fails

- **Status:** Open
- **Id:** F114
- **Location:** eligius:src/timelineproviders/position-sources/video-position-source.ts:776, eligius:src/timelineproviders/position-sources/video-position-source.ts:803, eligius:src/timelineproviders/position-sources/video-position-source.ts:817, eligius:src/timelineproviders/position-sources/video-position-source.ts:417, eligius:src/timelineproviders/position-sources/base-position-source.ts:147
- **Category:** bug, medium
- **Description:** The video source does not listen to `pause`, and removes its `error` listener once the media can play. When the browser pauses the element by itself, or the media fails during playback, the source stays `active`: the play state is wrong, no event is sent, and `start()` does nothing. The comment in `seek()` says that a fatal error "was already reported", which is only true during loading.
- **Failure scenario:** The connection is lost while a video plays: the presentation stands still, the play button still says that it plays, and the host hears nothing. The same after a pause that did not go through the engine: `start()` is ignored, so the visitor has to press the button twice.
- **Proof:** `node .audit/2027-01-01/repro/F114/run.mjs`, the real engine 4.14.0 in Chromium. Server drops the connection: `playState=playing … media.paused=true media.error=2 engine events=[]`. The browser pauses the element because it was taken out of the page for a moment: `playState=playing media.paused=true`. After a `pause()` on the element `engine.start()` leaves it paused. A real media key could not be tried: one sent over the DevTools protocol did nothing in headless Chromium.
- **Direction:** Listen to `pause` while active (not the pause at the natural end, nor one that the source asked for) and report it, so that the engine pauses as with `pause()`. Keep an error listener after loading that reports the failure through the `error` event of the engine.

### ProgressbarController keeps the old progress after stop() and after a switch to another timeline

- **Status:** Open
- **Id:** F117
- **Location:** eligius:src/controllers/progressbar-controller.ts:47, eligius:src/controllers/progressbar-controller.ts:48, eligius:src/controllers/progressbar-controller.ts:95, eligius:src/controllers/progressbar-controller.ts:102
- **Category:** bug, medium
- **Description:** The controller only listens to `timeline-time` and `timeline-duration`. The engine sends neither on `stop()`, nor on a switch that leaves the new timeline paused at 0. So the bar and its percentage stay at the old position, and the controller keeps the old timeline's duration until the new one plays. A click on the bar before that computes its position with the wrong duration (by reading). PositionTextController and ScrubberController do listen to `timeline-stop` and `timeline-current-timeline-change`.
- **Failure scenario:** A page with a progress bar: play, then stop, or go to another timeline that does not start by itself. The bar still shows the old progress.
- **Proof:** `pnpm exec tsx --tsconfig ../eligius/tsconfig.json .audit/2027-01-01/repro/F117/run.ts` (real engine in jsdom, timelines of 2 s and 20 s). Playing: position 1.0, bar 50%. After `stop()`: position 0.0, bar 50%. After `seek(1)` and `switchTimeline('other')`: position 0.0 of 20, bar 50%, while the PositionTextController beside it shows 0:00. The bar is right again once the new timeline plays (6%).
- **Direction:** Follow the same events as PositionTextController and read position and duration with the shared `readPlayback`, in the click handler too.

### LottieController with only `freeze` in the url never plays the rest of the animation on detach

- **Status:** Open
- **Id:** F118
- **Location:** eligius:src/controllers/lottie-controller.ts:344, eligius:src/controllers/lottie-controller.ts:351, eligius:src/controllers/lottie-controller.ts:422
- **Category:** bug, medium
- **Description:** `detach()` is documented to play from the freeze position to the animation's natural end when the url names no `end`. It takes that end from `animationItem.timeCompleted`. But `playSegments([0, freeze])` in `_createAnimation` has made lottie-web set `timeCompleted` to the length of that segment, which is the freeze position. So detach plays the empty segment [freeze, freeze] and destroys the animation at once. The unit test misses it: its mocked item always has `timeCompleted` 100.
- **Failure scenario:** A Lottie animation with the url `a[freeze=10].json` that should play out when its element leaves: it disappears at once.
- **Proof:** `pnpm exec tsx --tsconfig ../eligius/tsconfig.json .audit/2027-01-01/repro/eligius-lottie.ts` (lottie-web 5.13.0, 120 frames at 60 fps). `a[freeze=10].json`: playSegments with [10,10], complete after 33 ms, only frame 9 shown. `a[freeze=10,end=120].json`: [10,120], complete after 1854 ms, frames 10 to 119.
- **Direction:** Remember the natural end before the freeze segment is played, and use that. Let the test use an item whose `timeCompleted` changes as in lottie-web.

### setFormValue with a text on radio buttons overwrites the value of every button instead of choosing one

- **Status:** Open
- **Id:** F120
- **Location:** eligius:src/operation/set-form-value.ts:60
- **Category:** bug, medium
- **Description:** For radio buttons and checkboxes only a boolean is treated specially. Any other value goes to jQuery's `.val(value)`, which replaces the `value` of these elements. Setting a radio group to one of its values chooses nothing and destroys the values of the group, without an error. What is submitted or read later is wrong.
- **Failure scenario:** Select a group of two radio buttons, a (chosen) and b, and call `setFormValue("b")`. The first button stays chosen, and both now have the value b.
- **Proof:** `pnpm exec tsx --tsconfig ../eligius/tsconfig.json .audit/2027-01-01/repro/eligius-operations.ts`, line 'setFormValue radio b': `[["b",true],["b",false]]`. `eligian check .audit/2027-01-01/repro/F121/a.eligian` has no error for the call.
- **Direction:** For radio buttons and checkboxes, check the elements whose value equals the text and leave their values alone (jQuery's `.val([value])` does this). Document it.

### validateForm makes a form invalid for an empty optional field and for a disabled field

- **Status:** Open
- **Id:** F121
- **Location:** eligius:src/operation/validate-form.ts:61, eligius:src/operation/validate-form.ts:67, eligius:src/operation/validate-form.ts:70, eligius:src/operation/validate-form.ts:209
- **Category:** bug, medium
- **Description:** The rules `minLength`, `pattern` and `email` are also applied to an empty value when the field is not `required`. HTML skips these checks for an empty field. So an optional email field cannot be made. The rules are also applied to disabled fields, which HTML leaves out and which a visitor cannot fill in. Neither the documentation nor a test says that this is meant.
- **Failure scenario:** A form with an optional email field: a visitor who leaves it empty gets 'Must be a valid email address' and cannot go on.
- **Proof:** `pnpm exec tsx --tsconfig ../eligius/tsconfig.json .audit/2027-01-01/repro/eligius-operations.ts`, a form with an empty field `mail` and a disabled empty field `d`: `{mail: {email: true}}` gives 'Must be a valid email address', `{mail: {minLength: 3}}` gives 'Must be at least 3 characters', `{d: {required: true}}` gives 'This field is required'.
- **Direction:** Skip every rule but `required` for an empty value, and skip fields that the browser does not validate (`willValidate` is false). Document it. This changes behaviour: a config with `minLength` and without `required` refuses an empty field today and would accept it, so name it in the changelog.

### createElement leaves the element empty when its text is the number 0

- **Status:** Open
- **Id:** F122
- **Location:** eligius:src/operation/create-element.ts:110
- **Category:** bug, medium
- **Description:** The text is only written when it is truthy. `text` may be a property chain, whose value can be the number 0: a score, a count, the result of `calc`. The element then has no text, and there is no error. The same fault was fixed for attributes (the audit of 2026-12-30), but not for the text.
- **Failure scenario:** `createElement("span", $operationdata.calculationResult)` with a result of 0 shows nothing instead of 0.
- **Proof:** `pnpm exec tsx --tsconfig ../eligius/tsconfig.json .audit/2027-01-01/repro/eligius-operations.ts`: calculationResult 0 gives `<span></span>`, 1 gives `<span>1</span>`. `eligian check .audit/2027-01-01/repro/F121/a.eligian` has no error for the call.
- **Direction:** Write the text unless it is undefined or null, as is done for attributes.

### Two readers of the addresses in HTML disagree: pictures in srcset or in an unquoted src are bundled, but reported as files that no program uses

- **Status:** Open
- **Id:** F136
- **Location:** [packages/language/src/utils/program-files.ts:34](../../packages/language/src/utils/program-files.ts#L34), [packages/language/src/utils/program-files.ts:37](../../packages/language/src/utils/program-files.ts#L37), [packages/language/src/html/html-addresses.ts:13](../../packages/language/src/html/html-addresses.ts#L13), [packages/language/src/html/html-addresses.ts:27](../../packages/language/src/html/html-addresses.ts#L27), [packages/language/src/html/html-addresses.ts:46](../../packages/language/src/html/html-addresses.ts#L46), [packages/language/src/analysis/unused-files.ts:100](../../packages/language/src/analysis/unused-files.ts#L100), [packages/language/src/analysis/graph.ts:198](../../packages/language/src/analysis/graph.ts#L198), [packages/language/src/analysis/graph.ts:277](../../packages/language/src/analysis/graph.ts#L277)
- **Category:** duplication, medium
- **Description:** rewriteHtmlAddresses reads a layout with the tokenizer of htmlparser2 and knows srcset and unquoted attributes; the config walk, the bundler and the preview use it. programFiles looks for quoted texts with a regular expression and takes each whole text as one path. The unused-file rule and the project graph depend on programFiles, and so does the watching of files outside the program's directory by `eligian dev` and the preview.
- **Failure scenario:** Who follows the warning deletes pictures that the page shows.
- **Proof:** In `.audit/2027-01-01/repro/F136/` layout.html has `srcset="./one.png 1x, ./two.png 2x"` and `src=./three.png`. `check .` warns `No program in this folder uses this file` for one.png, two.png and three.png (and, rightly, for four.png); `project . --touches two.png`: `No program in . uses two.png`. `compile main.eligian --bundle -o b` puts all three pictures in the bundle as data URIs.
- **Direction:** Let programFiles also take the addresses that rewriteHtmlAddresses (HTML) and cssAddresses (CSS) find, and keep the search for quoted texts for source code and as an addition.

### Smoke and the preview resolve the imports of a host module differently from --bundle, so a module that imports jquery or eligius bundles but fails there

- **Status:** Open
- **Id:** F143
- **Location:** [packages/cli/src/dev/host-module.ts:72](../../packages/cli/src/dev/host-module.ts#L72), [packages/cli/src/bundler/index.ts:249](../../packages/cli/src/bundler/index.ts#L249), [packages/cli/src/bundler/runtime-bundler.ts:315](../../packages/cli/src/bundler/runtime-bundler.ts#L315), [packages/cli/src/bundler/runtime-bundler.ts:389](../../packages/cli/src/bundler/runtime-bundler.ts#L389), [packages/extension/src/extension/preview/host-bundler-worker.ts:79](../../packages/extension/src/extension/preview/host-bundler-worker.ts#L79), [packages/extension/src/extension/preview/resolve-package.ts:71](../../packages/extension/src/extension/preview/resolve-package.ts#L71)
- **Category:** bug, medium
- **Description:** The bundle also searches the `node_modules` of the CLI, so `eligius` and `jquery` are found when the project does not have them itself. Smoke and the preview search only upwards from the host module. F147 of the previous audit repaired other differences of the preview's resolver, not this one. Type-only imports are not affected, because they disappear.
- **Failure scenario:** A project where `eligius` and `jquery` are not reachable from the module: the CLI run by npx or installed globally, or (by reading) a pnpm project, which does not hoist them. `check` and `--bundle` succeed, smoke refuses the program, and the preview cannot load the module. Smoke is the gate for agents and CI.
- **Proof:** Copy `.audit/2027-01-01/repro/F143` (`host.ts` imports `$` from 'jquery' and `Eventbus` from 'eligius') to a folder that has no `node_modules` above it. With the built CLI: `check p.eligian` 0 errors; `p.eligian --bundle -o out` makes the bundle; `smoke p.eligian` exits 1 with `Could not resolve "jquery"` and `Could not resolve "eligius"`. `pnpm exec tsx .audit/2027-01-01/repro/F143/worker.ts <folder>/host.ts <folder>/tmp` gives the module to the extension's bundler: `Cannot find package 'jquery'`, `Cannot find package 'eligius'`.
- **Direction:** Give the CLI one set of esbuild options for host modules (node paths, GSAP rule, target), used by the runtime bundler and `loadHostModule`. Let the preview fall back to copies of `eligius` and `jquery` that the extension ships.

### Only smoke knows that a canvas detached during its renderer's setup is no error: render and look stop, dev reports a runtime error

- **Status:** Open
- **Id:** F144
- **Location:** [packages/cli/src/smoke/teardown.ts:12](../../packages/cli/src/smoke/teardown.ts#L12), [packages/cli/src/smoke/smoke-runner.ts:351](../../packages/cli/src/smoke/smoke-runner.ts#L351), [packages/cli/src/smoke/init-failure.ts:51](../../packages/cli/src/smoke/init-failure.ts#L51), [packages/cli/src/dev/client-runtime.ts:155](../../packages/cli/src/dev/client-runtime.ts#L155), [packages/cli/src/render/page/render-page.ts:169](../../packages/cli/src/render/page/render-page.ts#L169), [packages/cli/src/render/render.ts:384](../../packages/cli/src/render/render.ts#L384), [packages/extension/media/preview.ts:314](../../packages/extension/media/preview.ts#L314), [packages/playground/src/page/frame.ts:60](../../packages/playground/src/page/frame.ts#L60), Eligius src/controllers/canvas-controller.ts:507
- **Category:** bug, medium
- **Description:** Eligius reports `CanvasController: detached before renderer setup finished` as an engine error when a canvas goes away while its renderer still loads. Smoke drops that message on purpose (spec 060, FR-020 and R-4: a detach, not a failure of the program). The other listeners (dev, render with look and a11y, the preview, the playground) do not have this rule, and in render an engine error ends the run.
- **Failure scenario:** A renderer whose setup takes 1.5 s is added at 1 s and its controller is removed at 2 s. `check` has only a warning and smoke says ok, but there is no video and no picture.
- **Proof:** In `.audit/2027-01-01/repro/F144`, with the built CLI: `check p.eligian` 0 errors, 1 warning; `smoke p.eligian` 4 positions ok, exit 0. `render p.eligian -o o.mp4` stops after 80%, exit 1, no file: `runtime error: start operation addControllerToElement: CanvasController: detached before renderer setup finished at p.eligian:6:5`. `look p.eligian --at 0,2.5` stops with the same error. `dev` with the page open in Chromium (`open.cjs <url>`) prints it and writes it to `.eligian/dev-errors.json`. The preview and the playground were only read.
- **Direction:** Let Eligius mark this case (an error code, or no engine error for its own detach) and have every listener use that. Until then, apply `isTeardownReport` in the shared reporter of render and dev, and in the listeners of the preview and the playground.

### `setData` on the run context throws in the engine, but check only warns: Eligius keeps the list of protected scope fields twice, and the lint does not tell the read-only ones apart

- **Status:** Open
- **Id:** F151
- **Location:** `eligius:src/operation/set-data.ts:93`, `eligius:src/operation/set-data.ts:157`, `eligius:src/lint/rules.ts:93`, `eligius:src/lint/rules.ts:601`, [packages/language/src/validators/operation-call/set-data-validator.ts:18](../../packages/language/src/validators/operation-call/set-data-validator.ts#L18), [packages/language/src/validators/operation-call/set-data-validator.ts:41](../../packages/language/src/validators/operation-call/set-data-validator.ts#L41)
- **Category:** bug, medium
- **Description:** The operation setData refuses to write action, rootAction, automatic, bySeek, runId and services, and throws. The lint of Eligius has a list of its own with these and other names, and gives the warning W160 for all of them ("overwrites …"), as if the write would work. Eligian's setData validator looks at the target (`$scope`) only. The 2026-12-30 report has this as one line under what did not fit.
- **Failure scenario:** `setData({"$scope.action": 1})` passes check with 0 errors, and the block fails when it is played.
- **Proof:** In `.audit/2027-01-01/repro/F151/`, for `action` and `bySeek`: `check` gives 0 errors and the warning eligius-W160; `smoke` fails at 0 s with `setData: cannot write '$scope.action': the run context … is read-only`. With `$scope.parent` the same warning is right: smoke has 0 errors.
- **Direction:** Share one list of read-only scope fields between set-data.ts and the lint in Eligius, report those as an error and keep the warning for the others. Eligian then shows an error without a list of its own.

### `smoke --determinism` and the seek check of DevTools are two versions of the same check with different rules for when the page has settled

- **Status:** Open
- **Id:** F152
- **Location:** [packages/cli/src/smoke/determinism.ts:70](../../packages/cli/src/smoke/determinism.ts#L70), [packages/cli/src/smoke/determinism.ts:85](../../packages/cli/src/smoke/determinism.ts#L85), [packages/cli/src/smoke/determinism.ts:128](../../packages/cli/src/smoke/determinism.ts#L128), [packages/cli/src/smoke/determinism.ts:198](../../packages/cli/src/smoke/determinism.ts#L198), [packages/cli/src/smoke/boundaries.ts:4](../../packages/cli/src/smoke/boundaries.ts#L4), [packages/devtools/src/agent/seek-check.ts:32](../../packages/devtools/src/agent/seek-check.ts#L32), [packages/devtools/src/agent/seek-check.ts:59](../../packages/devtools/src/agent/seek-check.ts#L59), [packages/devtools/src/agent/check-timeline.ts:198](../../packages/devtools/src/agent/check-timeline.ts#L198), [packages/devtools/src/agent/describe.ts:80](../../packages/devtools/src/agent/describe.ts#L80)
- **Category:** duplication, medium
- **Description:** Both play a timeline straight, seek to every boundary, seek back from the end, jump to each route and compare the elements with an id. The CLI already imports the comparison from `@eligian/devtools/agent`, but the boundaries, the paths and the waiting exist twice. DevTools waits for running operations and up to 3 s for changes, and leaves out an element that never rests (`restless`). Smoke waits at most 1 s, does not look at running operations, and compares an element that is still changing.
- **Failure scenario:** A program with something that always moves, such as a clock of a host module, fails smoke with numbers that differ on every run, while the seek check says that there is no difference and lists the element as not compared.
- **Proof:** `.audit/2027-01-01/repro/F152/main.eligian`, a host operation that counts up in #a every 10 ms. `smoke main.eligian --determinism`: 2 errors (`element #a: text "409" after linear play to 3s, "106" after the fresh path, "425" after the end-back path`). `pnpm exec tsx .audit/2027-01-01/repro/F152/seek.mts <absolute path of main.eligian>` runs the check of DevTools on a page of `eligian dev` in Chromium: `restless: ["app","a"]`, no differences.
- **Direction:** Move the settle rule with its restless set, and the list of boundaries, into the agent module of DevTools that the CLI already imports, and let smoke pass its own reader and its GSAP step. Smoke must say which elements it did not compare. DevTools stays without imports from other packages.

### Each command turns a compile error into a place and a text by itself, so an error in a library gets a wrong place or none

- **Status:** Open
- **Id:** F159
- **Location:** [packages/extension/src/extension/preview/CompilationService.ts:178](../../packages/extension/src/extension/preview/CompilationService.ts#L178), [packages/extension/src/extension/preview/PreviewPanel.ts:554](../../packages/extension/src/extension/preview/PreviewPanel.ts#L554), [packages/language/src/compiler/pipeline/check.ts:258](../../packages/language/src/compiler/pipeline/check.ts#L258), [packages/cli/src/smoke/smoke-command.ts:140](../../packages/cli/src/smoke/smoke-command.ts#L140), [packages/cli/src/compile-file.ts:271](../../packages/cli/src/compile-file.ts#L271), [packages/cli/src/compile-file.ts:323](../../packages/cli/src/compile-file.ts#L323), [packages/cli/src/dev/dev-server.ts:585](../../packages/cli/src/dev/dev-server.ts#L585), [packages/extension/src/extension/commands/compile.ts:74](../../packages/extension/src/extension/commands/compile.ts#L74), [packages/language/src/errors/formatters.ts:35](../../packages/language/src/errors/formatters.ts#L35), [packages/language/src/compiler/error-reporter.ts:77](../../packages/language/src/compiler/error-reporter.ts#L77)
- **Category:** architecture, medium
- **Description:** A compile error has its file, line, column and length, but the callers share no form of it. `check` puts an error in a library on 1:1 of the program, with the library's path, but not the line, in the text. `compileFile` reduces the error to text, so smoke has a problem without a location; the place is only in its message. The preview keeps line and column, drops file and length, and sets the diagnostic on the program's own document. Two functions are named `formatError` and give different output.
- **Failure scenario:** `lib2.eligian` has an error at 8:21 and `main2.eligian`, which has 5 lines, imports it. `check` and its GitHub annotation point at line 1 of the program, and the preview marks line 8 of a program that has no line 8. The text names the library in each case; the place to click on is wrong.
- **Proof:** In `.audit/2027-01-01/repro/arch`, with the built CLI: `check main2.eligian` prints `1:1 error … (in …/lib2.eligian)`; `smoke main2.eligian` prints the error under `main2.eligian` with `at …/lib2.eligian:8:21` only inside the message; `main2.eligian -o -` shows the right place. `pnpm exec tsx .audit/2027-01-01/repro/arch/err.ts .audit/2027-01-01/repro/arch/main2.eligian` shows that the error itself has file, line 8, column 21 and length 5. `pnpm exec vitest run --root .audit/2027-01-01/repro/F159 --disable-console-intercept` runs the preview's `CompilationService`: `line: 8, column: 21`, no file, no length. That PreviewPanel then uses the program's document was read, not seen in VS Code.
- **Direction:** One function in the language package that turns a compile error into a located diagnostic (file, range, code, text, hint). `compileFile` passes that on next to the text, and `check`, smoke, dev and the preview use it and only decide how to print it. The preview sets the diagnostic on the document that the diagnostic names.

### Several commands walk the compiled configuration with their own weaker walker: eligian render leaves a progress bar in the video

- **Status:** Open
- **Id:** F160
- **Location:** [packages/language/src/compiler/controller-balance.ts:120](../../packages/language/src/compiler/controller-balance.ts#L120), [packages/language/src/compiler/controller-balance.ts:225](../../packages/language/src/compiler/controller-balance.ts#L225), [packages/cli/src/render/render-options.ts:102](../../packages/cli/src/render/render-options.ts#L102), [packages/cli/src/smoke/touched-selectors.ts:33](../../packages/cli/src/smoke/touched-selectors.ts#L33), [packages/cli/src/render/a11y-features.ts:40](../../packages/cli/src/render/a11y-features.ts#L40), [packages/cli/src/mcp/evals/assert.ts:435](../../packages/cli/src/mcp/evals/assert.ts#L435), [packages/cli/src/mcp/evals/assert.ts:444](../../packages/cli/src/mcp/evals/assert.ts#L444), [packages/cli/src/mcp/evals/assert.ts:1147](../../packages/cli/src/mcp/evals/assert.ts#L1147)
- **Category:** architecture, medium
- **Description:** To know what a program does, a reader has to follow action calls and fill in their arguments. `walkOperations` does this, but it is part of the controller balance check and reports no selections and no plain operations. So others wrote their own: `touched-selectors.ts` repeats its rules, `a11y-features.ts` and the evals follow calls but not the data, and `controlsOf` of the video renderer follows neither. The name of the lifecycle action, `timeline-lifecycle`, is written out in 8 files.
- **Failure scenario:** `action progress(sel: string) [ selectElement(sel) addController("ProgressbarController") ]`, called as `progress("#bar")`. `controlsOf` takes `$operationdata.sel` for the place of the bar, so `eligian render` leaves the bar in the video, although the README says that it is hidden.
- **Proof:** In `.audit/2027-01-01/repro/F160`, with the built CLI: `render bar.eligian` and `render direct.eligian` (the same program, without the action), then `ffmpeg -ss 1 -i bar.mp4 -frames:v 1 bar.png`. `bar.png` shows the red bar, `direct.png` does not. `pnpm exec tsx .audit/2027-01-01/repro/arch/controls.ts .audit/2027-01-01/repro/F160/bar.json` prints `render controlsOf: [ '$operationdata.sel' ]` and `walker: [ '#bar' ]`. The other walkers were read; no wrong result of them was seen.
- **Direction:** Move the walker to a module of its own in the language package and let it also report every selection and every operation that runs, with its data filled in. The renderer, smoke, the accessibility run and the evals then filter its events. Export the name of the lifecycle action from the same place.

### Fifteen copies of "open a bundle in jsdom" wait for the page in different ways, and one test starts two engines

- **Status:** Open
- **Id:** F162
- **Location:** [packages/cli/src/__tests__/dev-server.spec.ts:1356](../../packages/cli/src/__tests__/dev-server.spec.ts#L1356), [packages/cli/src/__tests__/dev-server.spec.ts:1365](../../packages/cli/src/__tests__/dev-server.spec.ts#L1365), [packages/cli/src/__tests__/dev-server.spec.ts:1604](../../packages/cli/src/__tests__/dev-server.spec.ts#L1604), [packages/cli/src/__tests__/dev-server.spec.ts:1702](../../packages/cli/src/__tests__/dev-server.spec.ts#L1702), [packages/cli/src/__tests__/dev-server.spec.ts:1940](../../packages/cli/src/__tests__/dev-server.spec.ts#L1940), [packages/cli/src/__tests__/dev-server.spec.ts:1951](../../packages/cli/src/__tests__/dev-server.spec.ts#L1951), [packages/cli/src/__tests__/dev-server.spec.ts:2002](../../packages/cli/src/__tests__/dev-server.spec.ts#L2002), [packages/cli/src/__tests__/dev-server.spec.ts:2013](../../packages/cli/src/__tests__/dev-server.spec.ts#L2013), [packages/cli/src/__tests__/dev-inspect.spec.ts:76](../../packages/cli/src/__tests__/dev-inspect.spec.ts#L76), [packages/cli/src/__tests__/gsap-example.spec.ts:69](../../packages/cli/src/__tests__/gsap-example.spec.ts#L69), [packages/cli/src/__tests__/bundler/bundle-runs.spec.ts:85](../../packages/cli/src/__tests__/bundler/bundle-runs.spec.ts#L85), [packages/cli/src/__tests__/bundler/bundle-runs.spec.ts:151](../../packages/cli/src/__tests__/bundler/bundle-runs.spec.ts#L151), [packages/cli/src/__tests__/bundler/bundle-runs.spec.ts:225](../../packages/cli/src/__tests__/bundler/bundle-runs.spec.ts#L225), [packages/cli/src/__tests__/bundler/bundle-runs.spec.ts:309](../../packages/cli/src/__tests__/bundler/bundle-runs.spec.ts#L309), [packages/cli/src/__tests__/bundler/bundle-runs.spec.ts:374](../../packages/cli/src/__tests__/bundler/bundle-runs.spec.ts#L374), [packages/cli/src/__tests__/bundler/bundle-routes.spec.ts:161](../../packages/cli/src/__tests__/bundler/bundle-routes.spec.ts#L161), [packages/cli/src/__tests__/bundler/tour-routes.spec.ts:95](../../packages/cli/src/__tests__/bundler/tour-routes.spec.ts#L95), [packages/cli/src/__tests__/bundler/bundle-dev-hook.spec.ts:104](../../packages/cli/src/__tests__/bundler/bundle-dev-hook.spec.ts#L104), [packages/cli/src/__tests__/bundler/bundle-dev-hook.spec.ts:110](../../packages/cli/src/__tests__/bundler/bundle-dev-hook.spec.ts#L110)
- **Category:** duplication, medium
- **Description:** Each copy makes a JSDOM window, stubs browser APIs, evaluates the bundle and dispatches DOMContentLoaded, and most also collect console errors: about 20 to 30 lines each time. The page's own DOMContentLoaded has to be over first, otherwise the bundle starts a second engine. Most copies wait until `readyState` is 'complete', which is right. Four wait only when it is 'loading' (dev-server.spec.ts:1365, 1951, 2013 and bundle-dev-hook.spec.ts:110), but a new JSDOM window is already 'interactive', so they never wait. bundle-runs.spec.ts:92 does not wait at all.
- **Failure scenario:** The test 'end to end: the real engine, hook and client report boom located' runs with two engines. In the other tests with the wrong guard it depends on timing whether the second one starts before the test ends, so a test that counts can fail by chance.
- **Proof:** `node .audit/2027-01-01/repro/tests/jsdom.cjs` prints `interactive` and then two DOMContentLoaded events, the page's own about 3 ms after the dispatched one. `pnpm exec vitest run --config .audit/2027-01-01/repro/tests/engines.config.mts dev-server.spec.ts bundle-runs.spec.ts bundle-dev-hook.spec.ts` counts the init calls for each window (it writes them to a file named in the config): in two runs 2 for 'end to end: … boom located', and 1 for the others. All tests pass.
- **Direction:** One helper next to mcp-test-client.ts that opens a built page or bundle in jsdom, waits for `readyState` 'complete', and returns the window, the errors and a close function. Use it in all these specs.

### Fifteen specs run the built CLI without checking that the build is fresh, and others skip without a word

- **Status:** Open
- **Id:** F163
- **Location:** [packages/cli/src/__tests__/fresh-bundle.ts:50](../../packages/cli/src/__tests__/fresh-bundle.ts#L50), [packages/cli/src/__tests__/check-codes.spec.ts:12](../../packages/cli/src/__tests__/check-codes.spec.ts#L12), [packages/cli/src/__tests__/check-renderers.spec.ts:11](../../packages/cli/src/__tests__/check-renderers.spec.ts#L11), [packages/cli/src/__tests__/check-routes.spec.ts:73](../../packages/cli/src/__tests__/check-routes.spec.ts#L73), [packages/cli/src/__tests__/cli.spec.ts:21](../../packages/cli/src/__tests__/cli.spec.ts#L21), [packages/cli/src/__tests__/cli-library.spec.ts:22](../../packages/cli/src/__tests__/cli-library.spec.ts#L22), [packages/cli/src/__tests__/cli-library-errors.spec.ts:19](../../packages/cli/src/__tests__/cli-library-errors.spec.ts#L19), [packages/cli/src/__tests__/cli-low-fixes.spec.ts:26](../../packages/cli/src/__tests__/cli-low-fixes.spec.ts#L26), [packages/cli/src/__tests__/cli-medium-fixes.spec.ts:21](../../packages/cli/src/__tests__/cli-medium-fixes.spec.ts#L21), [packages/cli/src/__tests__/cli-output-pipe.spec.ts:8](../../packages/cli/src/__tests__/cli-output-pipe.spec.ts#L8), [packages/cli/src/__tests__/cli-warnings.spec.ts:21](../../packages/cli/src/__tests__/cli-warnings.spec.ts#L21), [packages/cli/src/__tests__/eligian-map.spec.ts:13](../../packages/cli/src/__tests__/eligian-map.spec.ts#L13), [packages/cli/src/__tests__/fmt.spec.ts:11](../../packages/cli/src/__tests__/fmt.spec.ts#L11), [packages/cli/src/__tests__/shader-sidecar.spec.ts:17](../../packages/cli/src/__tests__/shader-sidecar.spec.ts#L17), [packages/cli/src/__tests__/smoke-renderers.spec.ts:21](../../packages/cli/src/__tests__/smoke-renderers.spec.ts#L21), [packages/cli/src/__tests__/smoke-shaders.spec.ts:21](../../packages/cli/src/__tests__/smoke-shaders.spec.ts#L21), [packages/cli/src/__tests__/brief-hook-gate.spec.ts:287](../../packages/cli/src/__tests__/brief-hook-gate.spec.ts#L287), [packages/cli/src/__tests__/check-command.spec.ts:320](../../packages/cli/src/__tests__/check-command.spec.ts#L320), [packages/cli/src/__tests__/cli-brief-warning.spec.ts:24](../../packages/cli/src/__tests__/cli-brief-warning.spec.ts#L24), [packages/cli/src/__tests__/evals-brief-fixture.spec.ts:25](../../packages/cli/src/__tests__/evals-brief-fixture.spec.ts#L25), [packages/cli/src/__tests__/mcp-brief-restart.spec.ts:22](../../packages/cli/src/__tests__/mcp-brief-restart.spec.ts#L22), [packages/cli/src/__tests__/mcp-paths.spec.ts:235](../../packages/cli/src/__tests__/mcp-paths.spec.ts#L235), [packages/cli/src/__tests__/mcp-project.spec.ts:608](../../packages/cli/src/__tests__/mcp-project.spec.ts#L608), [packages/cli/src/__tests__/mcp-stdout.spec.ts:38](../../packages/cli/src/__tests__/mcp-stdout.spec.ts#L38), [packages/cli/src/__tests__/package-bin.spec.ts:44](../../packages/cli/src/__tests__/package-bin.spec.ts#L44), [packages/cli/src/__tests__/review.spec.ts:22](../../packages/cli/src/__tests__/review.spec.ts#L22)
- **Category:** bug, medium
- **Description:** `bin/cli.js` runs `dist/cli.mjs`, so these tests check the last build, not the source. `requireFreshBundle` exists for this, and its comment says that such specs fail, never skip, on a missing or old build. Fifteen specs start the CLI without it, and about ten more only test whether the file exists and skip when it does not. CI builds first, so this misleads a developer or an agent that works locally.
- **Failure scenario:** Change an exit code in the source and run cli.spec.ts, which tests exit codes, without a build: it passes. Without `dist`, 47 tests are skipped and the run is green.
- **Proof:** In a copy of the packages outside the repository (without `node_modules`, which were linked; `touch dist/cli.mjs` after the copy): `EXIT_COMPILE_ERROR` in `src/main.ts` changed from 1 to 9, no build. `vitest run --project cli cli.spec.ts cli-library-errors.spec.ts routes-cli.spec.ts`: the first two pass (25 tests), although they expect exit code 1; routes-cli.spec.ts stops with `dist/cli.mjs is older than …`. After `rm dist/cli.mjs`, cli-brief-warning, review and mcp-brief-restart give 39 passed, 47 skipped, exit without a failure. fmt.spec.ts is partly safe: it also runs `runFmt` from the source.
- **Direction:** Put the check in one place, for example in a helper that gives the path of the CLI (`BIN` in mcp-test-client.ts), have every spec that starts the CLI take the path from there, and replace the `skipIf(!built)` cases by it.

### The createBundle suite is skipped as a whole, with the only bundle test of captions inside it

- **Status:** Open
- **Id:** F164
- **Location:** [packages/cli/src/__tests__/bundler/bundler-index.spec.ts:78](../../packages/cli/src/__tests__/bundler/bundler-index.spec.ts#L78), [packages/cli/src/__tests__/bundler/bundler-index.spec.ts:82](../../packages/cli/src/__tests__/bundler/bundler-index.spec.ts#L82), [packages/cli/src/__tests__/bundler/bundler-index.spec.ts:176](../../packages/cli/src/__tests__/bundler/bundler-index.spec.ts#L176), [packages/cli/src/__tests__/bundler/bundler-index.spec.ts:30](../../packages/cli/src/__tests__/bundler/bundler-index.spec.ts#L30), [packages/cli/src/bundler/asset-collector.ts:367](../../packages/cli/src/bundler/asset-collector.ts#L367)
- **Category:** bug, medium
- **Description:** Nineteen tests are under `describe.skip`, so nothing in this file runs. The note blames the parser or the start of the Langium services, but the tests' own programs are wrong: the minimal one calls `selectElement` directly under `at`, which is a compile error. The test that a video's captions end up in the bundle as a data URI was added inside the skipped block. This was F172 in the previous report, listed there as not checked.
- **Failure scenario:** Somebody breaks the inlining of captions. No test of the bundler fails, and videos in a bundle that is opened from disk have no captions.
- **Proof:** `vitest run` of the file: 19 skipped. `PKG=cli pnpm exec vitest run --config .audit/2027-01-01/repro/tests/unskip.config.mts bundler-index.spec.ts` (removes the skip in memory): 15 fail with `Compilation failed`, 4 pass, the captions test among them. `.audit/2027-01-01/repro/F164/mutate.config.mts` removes the captions rule of asset-collector.ts in memory: 31 spec files with every bundler, dev, look and render spec have 472 passed and 0 failed; with `UNSKIP=1 … -t captions` the skipped test fails, as it should.
- **Direction:** Move the captions test out of the skipped block at once. Give the other tests a program that compiles, drop those that bundle-runs.spec.ts already covers, and remove the skip and its note.

### A half-typed condition or concatenation (`b > 1 &&`, `1 +`) still makes the type system throw

- **Status:** Open
- **Id:** F002
- **Location:** [packages/language/src/type-system-typir/eligian-type-system.ts:333](../../packages/language/src/type-system-typir/eligian-type-system.ts#L333), [packages/language/src/type-system-typir/eligian-type-system.ts:347](../../packages/language/src/type-system-typir/eligian-type-system.ts#L347), [packages/language/src/type-system-typir/eligian-type-system.ts:360](../../packages/language/src/type-system-typir/eligian-type-system.ts#L360)
- **Category:** bug, low
- **Description:** For `+`, `&&` and `||`, `inferBinaryExpressionType` infers the types of both operands. While somebody types, the right operand is undefined, and the cache of Typir fails its assertion. It is the same kind of fault as *Half-typed programs do not make validators throw* (batch 10 of the audit of 2026-12-30), in a place that was not covered.
- **Failure scenario:** `action f(b) [ if (b > 1 &&) { } ]` gives, next to the syntax error, an error 'An error occurred during validation: ' with nothing after it. `eligian check` also prints stack traces.
- **Proof:** `node packages/cli/bin/cli.js check .audit/2027-01-01/repro/lang-core/p/half.eligian`: two stack traces through `inferBinaryExpressionType`, then `validation-exception` and the syntax error. `pnpm exec tsx .audit/2027-01-01/repro/lang-core/half.ts`: the same for `if (b &&)`, `log(1 +)` and `log("a" + "b" + )`, and not for `if (b >)`, `log(!)` and `log(1 + 2 * )`.
- **Direction:** Let `inferExpressionType` accept a missing operand and return undefined. Add the cut-off operators to the tests for partial programs.

### `@@` completion lacks the item and index of a stagger and the item of an outer loop; its table of scope names disagrees with the validator

- **Status:** Open
- **Id:** F015
- **Location:** [packages/language/src/completion/variable-metadata.ts:21](../../packages/language/src/completion/variable-metadata.ts#L21), [packages/language/src/completion/variable-metadata.ts:111](../../packages/language/src/completion/variable-metadata.ts#L111), [packages/language/src/completion/variables.ts:31](../../packages/language/src/completion/variables.ts#L31), [packages/language/src/completion/variables.ts:50](../../packages/language/src/completion/variables.ts#L50), [packages/language/src/completion/context.ts:195](../../packages/language/src/completion/context.ts#L195), [packages/language/src/validators/expression-validator.ts:77](../../packages/language/src/validators/expression-validator.ts#L77), [packages/language/src/validators/expression-validator.ts:156](../../packages/language/src/validators/expression-validator.ts#L156), [packages/language/src/compiler/transformers/scope.ts:75](../../packages/language/src/compiler/transformers/scope.ts#L75), [packages/language/src/compiler/transformers/scope.ts:82](../../packages/language/src/compiler/transformers/scope.ts#L82)
- **Category:** bug, low
- **Description:** Which names `@@` can have is decided in three places. The compiler gives a stagger block `item`, `currentItem`, `loopIndex` and `loopLength`, and lets a nested loop use the items of all loops around it (documented in LANGUAGE_SPEC.md, *Nested loops*). The validator accepts `@@item` in a stagger and the items of all loops. Completion knows only the innermost `for`. Its own list also lacks `action`, `rootAction`, `automatic`, `bySeek`, `runId` and `services`, which the validator has.
- **Failure scenario:** In `stagger 200ms ["#a","#b"] for 1s [ selectElement(@@|) ] []` completion does not offer `item`, the name that is meant there. In `for (x in a) { for (y in b) { log(@@|) } }` it offers `y` but not `x`.
- **Proof:** `pnpm exec tsx .audit/2027-01-01/repro/lc2.ts` (*stagger item*: key, currentIndex, eventbus, operations, owner, parent, variables, whenEvaluation) and `lc3.ts` (*nested*: `y` and no `x`). `.audit/2027-01-01/repro/F015/main.eligian` uses `@@item` and `@@loopIndex` in a stagger and `@@x` in the inner loop: `check` has 0 errors and 0 warnings, and `smoke` plays it without errors.
- **Direction:** One module that gives the scope names at a node (the loops around it, a stagger, the names of the engine with their descriptions), used by completion and by `checkScopeName`.

### One missing ')' in a stylesheet makes every class after it unknown

- **Status:** Open
- **Id:** F020
- **Location:** [packages/language/src/css/css-parser.ts:274](../../packages/language/src/css/css-parser.ts#L274), [packages/language/src/css/css-parser.ts:395](../../packages/language/src/css/css-parser.ts#L395), [packages/language/src/css/css-parser.ts:416](../../packages/language/src/css/css-parser.ts#L416), [packages/language/src/css/css-parser.ts:420](../../packages/language/src/css/css-parser.ts#L420), [packages/language/src/css/css-parser.ts:426](../../packages/language/src/css/css-parser.ts#L426)
- **Category:** bug, low
- **Description:** `scanRulesLeniently` exists so that one syntax error in the middle of an edit does not report every use of a class as unknown (comment at css-parser.ts:274). It reads `;`, `{` and `}` only while `parenDepth` is 0, and nothing sets that back at the end of a block. After an unclosed parenthesis no rule is recovered any more. The severity is low: the stylesheet really is broken and is reported as such (a browser drops the rest of the file too), and the extra errors go away with the missing `)`.
- **Failure scenario:** While somebody types `width: calc(100% ;` in a stylesheet, every use of a class that is defined further down becomes an error in the programs that import it, with a wrong 'Did you mean'.
- **Proof:** `node packages/cli/bin/cli.js check .audit/2027-01-01/repro/css/p3/main.eligian` (`.a { width: calc(100% ; }`, then `.b { color: red }`): the real `invalid_css_file` error, and twice `Unknown CSS class: 'b'. Did you mean: a?`. `pnpm exec tsx .audit/2027-01-01/repro/css/t1.ts`: `parseCSS` gives only `a` for three such stylesheets with `.b` and `.c` after the error, and no class at all for `.a:not(.x { … } .b{} .c{}`.
- **Direction:** Let a `}` or `{` set the parenthesis depth back to 0, and add that case to `css-parser-recovery.spec.ts`.

### Every selector argument collects all CSS names of the document again, and outside the editor also reads the layout file again

- **Status:** Open
- **Id:** F030
- **Location:** [packages/language/src/css/selector-sources.ts:49](../../packages/language/src/css/selector-sources.ts#L49), [packages/language/src/html/layout-elements.ts:62](../../packages/language/src/html/layout-elements.ts#L62), [packages/language/src/css/css-registry.ts:194](../../packages/language/src/css/css-registry.ts#L194), [packages/language/src/validators/operation-call/css-parameter-validator.ts:119](../../packages/language/src/validators/operation-call/css-parameter-validator.ts#L119), [packages/language/src/validators/operation-call/css-parameter-validator.ts:203](../../packages/language/src/validators/operation-call/css-parameter-validator.ts#L203), [packages/language/src/validators/navigate-validator.ts:141](../../packages/language/src/validators/navigate-validator.ts#L141)
- **Category:** performance, low
- **Description:** `selectorNames` runs for every selector. It makes new sets of all classes and ids, and it asks for the text of the layout. The editor has that text in its HTML registry. The command line and the MCP server do not fill that registry, so there every selector reads the layout file from disk. The names of a class argument are collected again for every call as well. None of the answers changes during a validation.
- **Failure scenario:** `eligian check` on the tour, the largest example, reads `layout.html` 277 times in one validation, which is about half of its time. The sets only cost something with a large stylesheet: in the editor, with 2,000 classes and 600 calls, about 40 ms of every validation while somebody types.
- **Proof:** `pnpm exec tsx .audit/2027-01-01/repro/F030/validate.ts <program> <layout>` (absolute paths) times one validation pass, median of 5 on a busy machine: as it is, with the layout text from memory (as in the editor), and with the sets kept as well. eligian-tour (120 classes): 262, 131 and 120 ms. .audit/2027-01-01/repro/lang-validators/mid.eligian (600 calls, 2,000 classes): 107, 86 and 47 ms. big.eligian (2,400 calls, 4,000 classes): 631, 663 and 202 ms. The script does not load the label files, so the tour has diagnostics there that the command does not give. A profile of `eligian check` on the tour agrees: of 2.6 s in `validateAstNodes`, 1.0 s is `readLayoutHtml` below `selectorNames`, and 0.05 s is the collecting of CSS names.
- **Direction:** First: read the layout once per validation, or fill the HTML registry on the command line as the editor does. Then keep the sets of classes and ids per document in the CSS registry, and drop them when its imports or one of its stylesheets change.

### A scenario step that waits longer than 10 seconds fails as a step timeout and ends the run

- **Status:** Open
- **Id:** F063
- **Location:** [packages/cli/src/smoke/scenario.ts:340](../../packages/cli/src/smoke/scenario.ts#L340), [packages/cli/src/smoke/scenario.ts:342](../../packages/cli/src/smoke/scenario.ts#L342), [packages/cli/src/smoke/smoke-runner.ts:278](../../packages/cli/src/smoke/smoke-runner.ts#L278), [packages/cli/src/smoke/smoke-runner.ts:394](../../packages/cli/src/smoke/smoke-runner.ts#L394)
- **Category:** bug, low
- **Description:** The `wait` step runs through the same `step` function as engine calls, with its limit of 10 s. The CLI README says that the limit is for one engine step, and that `wait` waits the given number of milliseconds. After the timeout the scenario stops, so the later steps and the assertions are left out. The message does not name --step-timeout-ms, which helps.
- **Failure scenario:** `{ "wait": 11000 }` fails for a program without errors.
- **Proof:** In `.audit/2027-01-01/repro/F063/`: `smoke after.eligian --scenario wait.json` prints `scenario step 1: wait 11000 ms did not finish within 10000 ms`, exit 1. With `--step-timeout-ms 20000`: 0 errors, exit 0.
- **Direction:** Do not put the waiting time itself under the step timeout: add it to the limit of that step, or wait first and then settle.

### The preview puts a compile error of a library in the program, at the library's line number

- **Status:** Open
- **Id:** F089
- **Location:** [packages/extension/src/extension/preview/CompilationService.ts:29](../../packages/extension/src/extension/preview/CompilationService.ts#L29), [packages/extension/src/extension/preview/CompilationService.ts:186](../../packages/extension/src/extension/preview/CompilationService.ts#L186), [packages/extension/src/extension/preview/PreviewPanel.ts:554](../../packages/extension/src/extension/preview/PreviewPanel.ts#L554), [packages/extension/src/extension/preview/PreviewPanel.ts:577](../../packages/extension/src/extension/preview/PreviewPanel.ts#L577)
- **Category:** bug, low
- **Description:** The location of a compile error names the file when the error is in an imported library. `convertCompilerError` keeps the line and column and drops the file and the length, and PreviewPanel sets the diagnostic on the program's own document. The squiggle is then at an unrelated place of the program, or past its end. Low, because the message does begin with the name of the library and the right line.
- **Failure scenario:** An imported action has an error on line 6 of lib.eligian. Problems shows it on line 6 of main.eligian.
- **Proof:** `pnpm exec vitest run --config .audit/2027-01-01/repro/vitest.verify.config.ts F089` (the real PreviewPanel and CompilationService with a stubbed `vscode`, program in .audit/2027-01-01/repro/ext-core/p; output in F089/out.txt). The diagnostic is set on main.eligian, line 6 column 3, with the message 'lib.eligian:6:3 Operation "addClass" expects 1 parameter(s), but got 3'. Line 6 of main.eligian is `selectElement(sel)`. `compileWithMap` itself gives `file: …/lib.eligian` and `length: 24`.
- **Direction:** Carry `location.file` and `length` in CompilationError and set the diagnostics per file, as the runtime errors do. Clear all files that were set, on the next compile and when the panel closes.

### Of several findings with one code at the same place, the editor shows only the first

- **Status:** Open
- **Id:** F091
- **Location:** [packages/extension/src/extension/analysis-diagnostics.ts:38](../../packages/extension/src/extension/analysis-diagnostics.ts#L38), [packages/extension/src/extension/analysis-diagnostics.ts:39](../../packages/extension/src/extension/analysis-diagnostics.ts#L39)
- **Category:** bug, low
- **Description:** FindingStore removes the findings that two programs both report about a library. Its key is the range and the code, without the message, and it also works within one program. So of two different findings with one code on one statement, one is lost. `eligian check` shows both, although the editor and the command line are meant to have the same checks. Low: the second one shows once the first is fixed.
- **Failure scenario:** `setElementContent("<img alt='a' src='./one.png'><img alt='b' src='./two.png'>")` with neither file there. The editor only reports one.png.
- **Proof:** In .audit/2027-01-01/repro/ext-core: `eligian check dup/main.eligian` prints two asset-file-missing warnings at 6:5, and `pnpm exec tsx dup.ts` shows that the language server sends both, with one range. `pnpm exec vitest run --config .audit/2027-01-01/repro/vitest.verify.config.ts F091` gives two such findings to the real FindingStore; it returns only 'one.png does not exist' (F091/out.txt).
- **Direction:** Add the message to the key.

### The element history and the seek check name the wrong operation when an older operation that still runs makes the last change

- **Status:** Open
- **Id:** F099
- **Location:** [packages/devtools/src/agent/element-history.ts:150](../../packages/devtools/src/agent/element-history.ts#L150), [packages/devtools/src/agent/element-history.ts:153](../../packages/devtools/src/agent/element-history.ts#L153), [packages/devtools/src/agent/element-history.ts:297](../../packages/devtools/src/agent/element-history.ts#L297), [packages/devtools/src/agent/element-history.ts:304](../../packages/devtools/src/agent/element-history.ts#L304), [packages/devtools/src/agent/element-history.ts:142](../../packages/devtools/src/agent/element-history.ts#L142), [packages/devtools/src/agent/seek-check.ts:88](../../packages/devtools/src/agent/seek-check.ts#L88)
- **Category:** bug, low
- **Description:** An operation has one entry per element, which is reused for its later changes. `lastWriters` goes through the entries in the order in which they were made, not of their last change. When another operation changes the same style while an `animate` or `runChoreography` runs, that other one is named as the last writer although the first wrote after it. The sidebar, which says "Newest first", sorts in the same order. It was F104 of 2026-12-30, listed there as not checked.
- **Failure scenario:** `animate` sets the opacity, `setStyle` sets it to 0.9 and ends, `animate` goes on and sets 0.5. The seek check sends the author (or the agent, through `eligian_inspect`) to `setStyle`. It needs two operations that change the same property of one element at the same time.
- **Proof:** From `packages/devtools`: `npx vitest run --disable-console-intercept --reporter=verbose --config /home/user/eligian/.audit/2027-01-01/repro/devtools/vitest.config.ts`. Test `writers` prints "last writer of style (animate wrote last): setStyle".
- **Direction:** Number the last write of every change in an entry, and let `lastWriters` pick the highest per key. Sort the sidebar by the last write, or say there that it is in the order of the start.

### Playground: the compile never answers when an address names a directory, so the presentation silently stays on the old version

- **Status:** Open
- **Id:** F105
- **Location:** [packages/playground/src/for-page.ts:24](../../packages/playground/src/for-page.ts#L24), [packages/playground/src/for-page.ts:27](../../packages/playground/src/for-page.ts#L27), [packages/playground/src/node/files.ts:58](../../packages/playground/src/node/files.ts#L58), [packages/playground/src/node/files.ts:43](../../packages/playground/src/node/files.ts#L43), [packages/playground/src/playground-port.ts:18](../../packages/playground/src/playground-port.ts#L18), [packages/playground/src/playground-port.ts:40](../../packages/playground/src/playground-port.ts#L40), [packages/playground/src/page/main.ts:198](../../packages/playground/src/page/main.ts#L198)
- **Category:** bug, low
- **Description:** `addressFor` asks `exists(path)`, which is also true for a directory, and then reads it with `bytesOf`, which throws ENOENT. `forPage` runs outside the Effect exit in playground-port.ts, and `receive` is called with `void`, so no answer is sent. The page keeps the old presentation and says nothing about this compile. Low: it takes an address of a directory, and the next edit with a complete address works again.
- **Failure scenario:** In the playground, pause while typing `./pics/a.png` at `./pics`, or write `<img src="./">` or `url("./")`: the presentation no longer changes, without a message.
- **Proof:** `pnpm exec tsx .audit/2027-01-01/repro/infra-web/a.ts` (the built worker). A missing `./me.jpg` compiles. `<img src="./">`, `<img src=".">`, `<img src="./pics">`, `url("./")` and `url("./pics")` each give an unhandled 'ENOENT: no such file or directory, open …' and no answer. That the page shows nothing was read in main.ts, not seen.
- **Direction:** Ask for a file instead of anything that exists in `addressFor`. Let `compile` in playground-port.ts turn every failure into an `error` answer.

### `eligian present` gives a phone the files it means to hide, through an encoded slash

- **Status:** Open
- **Id:** F106
- **Location:** [packages/cli/src/present/present-server.ts:68](../../packages/cli/src/present/present-server.ts#L68), [packages/cli/src/present/present-server.ts:261](../../packages/cli/src/present/present-server.ts#L261), [packages/cli/src/present/present-server.ts:266](../../packages/cli/src/present/present-server.ts#L266), [packages/cli/src/present/present-server.ts:392](../../packages/cli/src/present/present-server.ts#L392)
- **Category:** security, low
- **Description:** The allow-list `BUNDLE_FILE` (`bundle.js` or `assets/…`) is tested on the decoded path before `..` is resolved. The check after it only makes sure that the target is inside the bundle directory. So `assets/..%2F<name>` reaches every file of the audience's bundle, also `messages.json` and `speaker.html`, which the server means to hide. Files outside the bundle stay unreachable. The severity is low because something secret is only there when the audience's bundle itself was made with `--speaker`, or when one bundle is given for the stage and the audience.
- **Failure scenario:** Somebody in the room, with the address from the QR code, asks for `/<code>/assets/..%2Fspeaker.html` and reads the speaker's notes, although `/<code>/speaker.html` gives 404 and the speaker view was not turned on.
- **Proof:** `node .audit/2027-01-01/repro/F106/t.cjs` after `node packages/cli/bin/cli.js .audit/2027-01-01/repro/F106/main.eligian --bundle --speaker -o .audit/2027-01-01/repro/F106/out`. It starts `eligian present out --audience out --port 0 --host 127.0.0.1` and asks as a phone: `speaker.html` 404; `assets/..%2Fspeaker.html` 200, with the text of the note in it; `assets/..%2Fmessages.json` 200; `assets/..%2F..%2Fmain.eligian` 404. (A `bundle.js.map` is never written by `--bundle`; its source map is inline.)
- **Direction:** Resolve the path first and test the allow-list on the path relative to the bundle directory, or refuse every decoded path with a `..` part.

### getElementDimensions cuts the decimals off the amount in its modifier, so `*0.5` gives a size of 0

- **Status:** Open
- **Id:** F119
- **Location:** eligius:src/operation/helper/modify-dimensions.ts:177, eligius:src/operation/get-element-dimensions.ts:57
- **Category:** bug, low
- **Description:** The amount of a modifier is read with `parseInt`, so decimals are silently cut off, also for `*` and `/`, where they are the normal amounts. The documentation does not say that only whole numbers work, and `eligian check` accepts `getElementDimensions("*0.5")`. Low, because `/2` and `-50%` give the same size correctly. The audit of 2026-12-30 had it under 'Did not fit'.
- **Failure scenario:** `getElementDimensions("*0.5")` on an element of 200 x 100 gives 0 x 0.
- **Proof:** `pnpm exec tsx --tsconfig ../eligius/tsconfig.json .audit/2027-01-01/repro/eligius-operations.ts`, on 200 x 100: `*0.5` gives 0 x 0, `*1.5` gives 200 x 100, `/0.5` gives Infinity x Infinity, `+10.5` gives 210 x 110. `eligian check .audit/2027-01-01/repro/F121/a.eligian` has no error for the call.
- **Direction:** Read the amount as a decimal number and keep refusing text that is not one. Add tests with decimals for every operator.

### The linter judges a host operation that replaces a built-in one by the built-in's rules

- **Status:** Open
- **Id:** F123
- **Location:** eligius:src/lint/rules.ts:318, eligius:src/lint/rules.ts:319, eligius:src/lint/rules.ts:407, eligius:src/importer/eligius-resource-importer.ts:188
- **Category:** bug, low
- **Description:** A host may replace a built-in operation with `override: true`, and `createImporter` has no built-in names at all. The linter skips the rules of the built-in only for `sendMessage`, `runChoreography` and `tween` (and W150) when the name is in `customOperations`. For every other name, and for the required data of those three too, it uses the metadata of the built-in. A valid configuration then gets errors. Eligian programs are not affected: a host operation with a built-in name is a `host-name-clash` there.
- **Failure scenario:** A host with its own `addClass({cls})` runs `lintConfiguration(config, {customOperations: ['addClass']})` and gets an error about a missing `className`.
- **Proof:** `pnpm exec tsx .audit/2027-01-01/repro/F123/a.mts` (Eligius 4.14.0): E111 and W110 for `addClass`, the same as without `customOperations`; W110 for a custom `tween`; nothing for a custom operation with a new name.
- **Direction:** Use no built-in metadata, in the checks and in the data flow, for a name that `customOperations` lists.

### README, LANGUAGE_SPEC and the completion say @@loopLength is the number of iterations; in a for loop it is one less

- **Status:** Open
- **Id:** F129
- **Location:** [README.md:406](../../README.md#L406), [LANGUAGE_SPEC.md:4894](../../LANGUAGE_SPEC.md#L4894), [LANGUAGE_SPEC.md:3872](../../LANGUAGE_SPEC.md#L3872), [packages/language/src/completion/variable-metadata.ts:29](../../packages/language/src/completion/variable-metadata.ts#L29), [packages/cli/src/mcp/knowledge/curriculum/runtime-quirks.md:23](../../packages/cli/src/mcp/knowledge/curriculum/runtime-quirks.md#L23), eligius:src/operation/for-each.ts:55, [packages/language/src/compiler/transformers/scope.ts:84](../../packages/language/src/compiler/transformers/scope.ts#L84)
- **Category:** docs, low
- **Description:** README says "Total loop iterations", Appendix B of LANGUAGE_SPEC "Total loop length", and the text in the editor's completion "Total number of iterations in a for loop". In a `for` loop Eligius sets it to the length minus one, as the curriculum for agents says. In a `stagger` it is the real length, because the compiler fills it in itself; no document says that the two differ.
- **Failure scenario:** A text such as "3 items" built from `@@loopLength` shows 2. Nothing reports it.
- **Proof:** In `.audit/2027-01-01/repro/F129/`: `bash run.sh a sc2.json`. A `for` over three items shows `for=2`, and `@@loopIndex == @@loopLength` is true for the last item; a `stagger` over three items shows `stagger=3`.
- **Direction:** Say in all three places that it is the index of the last item in a `for`. Mention the real length in a `stagger`, or decide to make the two the same; that would change what programs show.

### The selector check is set up again in five validators; the scroll container has its own version without suggestions, and an interaction is marked as a whole

- **Status:** Open
- **Id:** F138
- **Location:** [packages/language/src/validators/operation-call/css-parameter-validator.ts:25](../../packages/language/src/validators/operation-call/css-parameter-validator.ts#L25), [packages/language/src/validators/operation-call/css-parameter-validator.ts:74](../../packages/language/src/validators/operation-call/css-parameter-validator.ts#L74), [packages/language/src/validators/operation-call/css-parameter-validator.ts:165](../../packages/language/src/validators/operation-call/css-parameter-validator.ts#L165), [packages/language/src/validators/navigate-validator.ts:122](../../packages/language/src/validators/navigate-validator.ts#L122), [packages/language/src/validators/navigate-validator.ts:149](../../packages/language/src/validators/navigate-validator.ts#L149), [packages/language/src/validators/timeline-validator.ts:479](../../packages/language/src/validators/timeline-validator.ts#L479), [packages/language/src/validators/timeline-validator.ts:562](../../packages/language/src/validators/timeline-validator.ts#L562), [packages/language/src/css/css-strings.ts:25](../../packages/language/src/css/css-strings.ts#L25), [packages/language/src/css/parameter-roles.ts:61](../../packages/language/src/css/parameter-roles.ts#L61)
- **Category:** duplication, low
- **Description:** reportSelectorIssues and selectorNames are shared, but every validator finds the program, registers the stylesheets, collects the names and calls reportNotInLayout by itself, and the class-name check with its message is there twice. cssStringsOf already lists every class-name and selector string of a node with its role and token; hover, completion and Go to Definition use it, the validators do not. The copies differ: the scroll container has its own loop, code and message, gets no suggestions and is skipped by the setting selectorNotInLayout. checkNavigateSelector gives the property to only one of its two reports.
- **Failure scenario:** A wrong scroll container gets no hint and no quick fix. An unknown name in an interaction marks the whole statement. A new place for a selector in the grammar needs another copy.
- **Proof:** In `.audit/2027-01-01/repro/F138/`: `check main.eligian --format json`: `using scroll "#ap"` gives `Unknown scroll container '#ap'` without suggestions (the layout has #app); `target "#tt"` gives `Did you mean: t, go?`. `on click "#goo" play` is marked from column 14 to 34, the whole statement; `with "#tt"` from 20 to 25. `check lay.eligian`, with #only in the CSS and not in the layout: selector_not_in_layout for the interaction and for `target`, not for `using scroll "#only"`.
- **Direction:** One check that goes over cssStringsOf of a node and reports on the token of each string, with the suggestions, the code and the setting the same everywhere. Keep the empty-selector and overflow rules of a timeline apart. It changes a diagnostic code and adds warnings, so say so in the changelog. The smallest repair: pass 'selector' in checkNavigateSelector, and use reportSelectorIssues for the scroll container.

### Eligian's own copy of the analysis of automatic lists misses navigation from a message handler, and the Eligius rule that finds it is filtered out

- **Status:** Open
- **Id:** F150
- **Location:** [packages/language/src/utils/automatic-lists.ts:36](../../packages/language/src/utils/automatic-lists.ts#L36), [packages/language/src/utils/automatic-lists.ts:61](../../packages/language/src/utils/automatic-lists.ts#L61), [packages/language/src/utils/automatic-lists.ts:105](../../packages/language/src/utils/automatic-lists.ts#L105), [packages/language/src/compiler/eligius-lint.ts:36](../../packages/language/src/compiler/eligius-lint.ts#L36), [packages/language/src/compiler/eligius-lint.ts:71](../../packages/language/src/compiler/eligius-lint.ts#L71), `eligius:src/lint/automatic-lists.ts:19`, `eligius:src/lint/automatic-lists.ts:81`
- **Category:** duplication, low
- **Description:** Which operation lists the engine runs by itself, and which navigations they reach, is worked out twice: over the AST in Eligian (about 250 lines) and over the configuration in Eligius. Eligian removes W331 from the lint, so only its own copy reports. The copies disagree: a handler written as `on message vote` has no `eventName` in the AST, so Eligian does not follow a broadcast of the event `message` to it. This is F158 of the 2026-12-30 report, which was not checked then. The input on which they differ is unusual: somebody has to broadcast `message` by hand.
- **Failure scenario:** No warning for a navigation that runs again on every seek. Every new rule of Eligius (an event that is broadcast on a seek, a way to start an action) has to be added to the copy by hand.
- **Proof:** In `.audit/2027-01-01/repro/F150/`: `main.eligian` has `on message vote action got(answer) [ navigateToRoute("b") ]` and a timeline event with `broadcastEvent(["x"], "message", "vote")`. `check` does not give route-navigation-reruns; `node lint.mjs main.json` (the lint of the installed Eligius on the compiled JSON) gives W331. `control.eligian`, the same with `on event "mine" topic "vote"`, gives the warning in both.
- **Direction:** The smallest repair: give a message handler the event `message` and its name as topic in the AST walk. To remove the copy: take W331 from the lint, located through the Eligian map, for a program that compiles. That warning then comes from the program checks and no longer from the validator, so `compile` does not show it; libraries still need the walk. The event table can come from Eligius in both cases.

### Brief and MCP tool specs each define the same server harness and failure check, and one copy checks less

- **Status:** Open
- **Id:** F165
- **Location:** [packages/cli/src/__tests__/mcp-brief-additions.spec.ts:70](../../packages/cli/src/__tests__/mcp-brief-additions.spec.ts#L70), [packages/cli/src/__tests__/mcp-brief-additions.spec.ts:82](../../packages/cli/src/__tests__/mcp-brief-additions.spec.ts#L82), [packages/cli/src/__tests__/mcp-brief-adopt.spec.ts:524](../../packages/cli/src/__tests__/mcp-brief-adopt.spec.ts#L524), [packages/cli/src/__tests__/mcp-brief-adopt.spec.ts:531](../../packages/cli/src/__tests__/mcp-brief-adopt.spec.ts#L531), [packages/cli/src/__tests__/mcp-brief-gate.spec.ts:121](../../packages/cli/src/__tests__/mcp-brief-gate.spec.ts#L121), [packages/cli/src/__tests__/mcp-brief-gate.spec.ts:137](../../packages/cli/src/__tests__/mcp-brief-gate.spec.ts#L137), [packages/cli/src/__tests__/mcp-brief-refusals.spec.ts:56](../../packages/cli/src/__tests__/mcp-brief-refusals.spec.ts#L56), [packages/cli/src/__tests__/mcp-brief-refusals.spec.ts:82](../../packages/cli/src/__tests__/mcp-brief-refusals.spec.ts#L82), [packages/cli/src/__tests__/brief-signature.spec.ts:871](../../packages/cli/src/__tests__/brief-signature.spec.ts#L871), [packages/cli/src/__tests__/brief-signature.spec.ts:885](../../packages/cli/src/__tests__/brief-signature.spec.ts#L885), [packages/cli/src/__tests__/brief-signoff.spec.ts:405](../../packages/cli/src/__tests__/brief-signoff.spec.ts#L405), [packages/cli/src/__tests__/brief-signoff.spec.ts:779](../../packages/cli/src/__tests__/brief-signoff.spec.ts#L779), [packages/cli/src/__tests__/brief-signoff.spec.ts:1108](../../packages/cli/src/__tests__/brief-signoff.spec.ts#L1108), [packages/cli/src/__tests__/mcp-check.spec.ts:40](../../packages/cli/src/__tests__/mcp-check.spec.ts#L40), [packages/cli/src/__tests__/mcp-docs.spec.ts:28](../../packages/cli/src/__tests__/mcp-docs.spec.ts#L28), [packages/cli/src/__tests__/mcp-fmt.spec.ts:26](../../packages/cli/src/__tests__/mcp-fmt.spec.ts#L26), [packages/cli/src/__tests__/mcp-init.spec.ts:60](../../packages/cli/src/__tests__/mcp-init.spec.ts#L60), [packages/cli/src/__tests__/mcp-operations.spec.ts:46](../../packages/cli/src/__tests__/mcp-operations.spec.ts#L46), [packages/cli/src/__tests__/mcp-paths.spec.ts:238](../../packages/cli/src/__tests__/mcp-paths.spec.ts#L238)
- **Category:** duplication, low
- **Description:** The function that accepts a dialog is in five specs with the same lines, and each has its own `serve` with a list of servers and clean-up. brief-signoff.spec.ts has `running`, `call` and `ok` three times in one file. `expectFailure`, the shape of a failed tool call, is in six specs; five are the same, and the one in mcp-paths.spec.ts does not check that `structuredContent` is missing and reads the kind from the payload instead of the text. Together well over 100 lines. This was F173 in the previous report, listed there as not checked.
- **Failure scenario:** A failed call that also carries `structuredContent` breaks the wire rule. Five specs refuse it, the path-policy cases of mcp-paths.spec.ts accept it. When the dialog gets a second field, `accept` has to change in five files, because it answers only the first key of the schema.
- **Proof:** `pnpm exec vitest run --root .audit/2027-01-01/repro/F165 --disable-console-intercept` cuts `expectFailure` out of the six specs and gives each the same failed call with `structuredContent`: mcp-check, mcp-docs, mcp-fmt, mcp-init and mcp-operations refuse it, mcp-paths accepts it. The copies of `accept` and `serve` were read.
- **Direction:** Export `acceptDialog`, `expectFailure` and one `serveProject` (with options for the lock, the smoke stub and recorded messages, and its own clean-up) from mcp-test-client.ts or brief-helpers.ts and use them everywhere.

### About twenty extension specs build their own vscode mock, and their Uri behaves differently from each other and from VS Code

- **Status:** Open
- **Id:** F166
- **Location:** [packages/extension/src/extension/__tests__/__mocks__/vscode.ts:5](../../packages/extension/src/extension/__tests__/__mocks__/vscode.ts#L5), [packages/extension/src/extension/__tests__/locale-link-provider.spec.ts:8](../../packages/extension/src/extension/__tests__/locale-link-provider.spec.ts#L8), [packages/extension/src/extension/__tests__/label-file-creator-no-overwrite.spec.ts:14](../../packages/extension/src/extension/__tests__/label-file-creator-no-overwrite.spec.ts#L14), [packages/extension/src/extension/__tests__/new-presentation.spec.ts:20](../../packages/extension/src/extension/__tests__/new-presentation.spec.ts#L20), [packages/extension/src/extension/__tests__/timeline-view-provider.spec.ts:18](../../packages/extension/src/extension/__tests__/timeline-view-provider.spec.ts#L18), [packages/extension/src/extension/__tests__/css-references.spec.ts:13](../../packages/extension/src/extension/__tests__/css-references.spec.ts#L13), [packages/extension/src/extension/__tests__/label-entry-creator.spec.ts:21](../../packages/extension/src/extension/__tests__/label-entry-creator.spec.ts#L21), [packages/extension/src/extension/__tests__/locale-command-context-menu.spec.ts:12](../../packages/extension/src/extension/__tests__/locale-command-context-menu.spec.ts#L12), [packages/extension/src/extension/__tests__/compile-failure-reporting.spec.ts:20](../../packages/extension/src/extension/__tests__/compile-failure-reporting.spec.ts#L20), [packages/extension/src/extension/__tests__/compile-output-path.spec.ts:18](../../packages/extension/src/extension/__tests__/compile-output-path.spec.ts#L18), [packages/extension/src/extension/__tests__/mcp-provider.spec.ts:113](../../packages/extension/src/extension/__tests__/mcp-provider.spec.ts#L113), [packages/extension/src/extension/locale-editor/__tests__/locale-invalid-json-stale-config.spec.ts:15](../../packages/extension/src/extension/locale-editor/__tests__/locale-invalid-json-stale-config.spec.ts#L15), [packages/extension/src/extension/locale-editor/__tests__/locale-watcher-self-save.spec.ts:12](../../packages/extension/src/extension/locale-editor/__tests__/locale-watcher-self-save.spec.ts#L12), [packages/extension/src/extension/locale-editor/__tests__/locale-editor-provider.spec.ts:29](../../packages/extension/src/extension/locale-editor/__tests__/locale-editor-provider.spec.ts#L29), [packages/extension/src/extension/locale-editor/__tests__/LocaleUsageTracker.spec.ts:19](../../packages/extension/src/extension/locale-editor/__tests__/LocaleUsageTracker.spec.ts#L19), [packages/extension/src/extension/preview/__tests__/preview-panel-lifecycle.spec.ts:68](../../packages/extension/src/extension/preview/__tests__/preview-panel-lifecycle.spec.ts#L68), [packages/extension/src/extension/preview/__tests__/preview-panel-messages.spec.ts:51](../../packages/extension/src/extension/preview/__tests__/preview-panel-messages.spec.ts#L51), [packages/extension/src/extension/preview/__tests__/file-watcher.spec.ts:12](../../packages/extension/src/extension/preview/__tests__/file-watcher.spec.ts#L12)
- **Category:** duplication, low
- **Description:** vitest.config.ts already replaces `vscode` by a shared mock, but that has only Uri (without `joinPath`), RelativePattern and a small workspace, so 24 specs write their own with `vi.mock`. The copies of `Uri` do not agree with each other or with VS Code. Two locale editor specs also share a long `setup` with document, panel and provider. This was F176 in the previous report, listed there as not checked.
- **Failure scenario:** Code that compares paths or uri strings can pass its spec and fail in the editor: a path with `..` stays as it is in most mocks, while VS Code resolves it. No such fault in the extension was found.
- **Proof:** `pnpm exec vitest run --root .audit/2027-01-01/repro/F166 --disable-console-intercept` cuts the functions out of the specs and compares them with `vscode-uri`. `joinPath(/proj/src, '..', 'a.json')`: really `/proj/a.json`; the same in locale-link-provider; `/proj/src/../a.json` in six specs; `[object Object]/../a.json` in locale-editor-provider. `Uri.file('/proj/a').toString()`: really `file:///proj/a`; `file:////proj/a` in label-entry-creator and LocaleUsageTracker; `[object Object]` in two others.
- **Direction:** Give the shared mock a real Uri, Position, Range, WorkspaceEdit, EventEmitter and watchers, and let a spec add only the functions that it observes. `vscode-uri` is installed only through other packages, so add it as a devDependency of the extension (or use the `URI` that langium exports). Share the `setup` of the locale editor specs.

### Completion offers `key` wherever a name is expected, with the text about key presses

- **Status:** Open
- **Id:** F005
- **Location:** [packages/language/src/eligian-completion-provider.ts:254](../../packages/language/src/eligian-completion-provider.ts#L254), [packages/language/src/eligian-completion-provider.ts:109](../../packages/language/src/eligian-completion-provider.ts#L109)
- **Category:** bug, low
- **Description:** `completionFor` has a special case for the keyword `key`, meant for `on key "…"`. It compares only the text of the keyword and adds the item directly, so `filterKeyword`, which leaves out keywords that are only allowed as names, is not asked. `key` is also in the name rules, so it is offered at every name. In a route, `label key "…"`, it has the description of the key press.
- **Failure scenario:** Behind `action ` or `const ` the only suggestion is `key`, 'on key "<keys>" <verb>: a key press (KeyboardController)'.
- **Proof:** `pnpm exec tsx .audit/2027-01-01/repro/lang-core/a.ts`, the lines `COMP`: *action name* and *const name* have exactly that one item; *mark name* and *object key* have it in their list; *label key* (`route "x" at 5s label |`) has it with the same wrong detail. `on |` has it rightly.
- **Direction:** Limit the special case to the keyword in the rule `InteractionStatement`, and let all others go through the default completion.

### `on toggle "#details" …` is a syntax error, although toggle is a DOM event

- **Status:** Open
- **Id:** F006
- **Location:** [packages/language/src/eligian.langium:583](../../packages/language/src/eligian.langium#L583), [packages/language/src/utils/dom-events.ts:9](../../packages/language/src/utils/dom-events.ts#L9)
- **Category:** bug, low
- **Description:** `DomEventName` lists the keywords that are also DOM events, such as `play`, `pause` and `scroll`. `toggle` is missing. It is a keyword because of the interaction verb, and also the event that `<details>` and popovers send. It is not in the list for completion either. There is a way around it: `addController("DOMEventListenerController", "toggle", ["f"])`.
- **Failure scenario:** `on toggle "#out" run f()` gives eight errors. The first says to choose another name, which nobody can do for a DOM event.
- **Proof:** `node packages/cli/bin/cli.js check .audit/2027-01-01/repro/lang-core/p/toggle.eligian`: 8 errors, the first "'toggle' is a keyword, so it cannot be used as a name here. Choose another name." `.audit/2027-01-01/repro/F006/main.eligian`, with `on play` and with the controller for `toggle`: 0 errors.
- **Direction:** Add `toggle` to `DomEventName` and to `DOM_EVENTS`, and update the grammar rule in LANGUAGE_SPEC.md, which also lacks `message`, `channel`, `send` and `kept`.

### 'Move to init' removes the comments in an existing `init` block whose `]` is not on a line of its own

- **Status:** Open
- **Id:** F010
- **Location:** [packages/language/src/lsp/move-to-init-fix.ts:266](../../packages/language/src/lsp/move-to-init-fix.ts#L266), [packages/language/src/lsp/move-to-init-fix.ts:267](../../packages/language/src/lsp/move-to-init-fix.ts#L267)
- **Category:** bug, low
- **Description:** When the closing bracket of the `init` start list stands alone on its line, the fix inserts the new lines before it. In every other case it replaces the whole list with text rebuilt from the statements. Comments are not statements, so they disappear.
- **Failure scenario:** `init [ /* stage */ selectElement("#a") ]` loses `/* stage */`; the same happens to a `//` comment in a list over several lines whose last line ends with `]`.
- **Proof:** `pnpm exec tsx .audit/2027-01-01/repro/lang-lsp/ide.ts`, the cases `comment` and `comment1`: the printed result has no comment.
- **Direction:** Always insert before the closing bracket, with line breaks where the list is on one line, and leave the existing text as it is.

### The hover on an operation shows the internal prefix `ParameterType:` under Requires and Provides

- **Status:** Open
- **Id:** F011
- **Location:** [packages/language/src/hover/hover-builders.ts:69](../../packages/language/src/hover/hover-builders.ts#L69), [packages/language/src/hover/hover-builders.ts:181](../../packages/language/src/hover/hover-builders.ts#L181)
- **Category:** bug, low
- **Description:** The hover translates parameter types to readable names with `translateParameterType`, but the types of what an operation requires and provides are printed as they are in the registry. One hover shows `object` for a parameter and `ParameterType:object` a few lines lower.
- **Failure scenario:** Hover on `animate` or `selectElement`: the last line is `selectedElement` (`ParameterType:object`).
- **Proof:** `pnpm exec tsx .audit/2027-01-01/repro/lang-lsp/more.ts` (`selectElement`, `getControllerInstance`: Provides) and `.audit/2027-01-01/repro/lang-lsp/ide.ts` (`animate`: Requires).
- **Direction:** Use `translateParameterType` for the dependencies and in `formatOutputType` as well.

### Timeline view: open ranges that start at the end of the timeline lie on top of each other, so only one can be clicked

- **Status:** Open
- **Id:** F012
- **Location:** [packages/language/src/lsp/timeline-gantt.ts:157](../../packages/language/src/lsp/timeline-gantt.ts#L157), [packages/language/src/lsp/timeline-gantt.ts:307](../../packages/language/src/lsp/timeline-gantt.ts#L307), [packages/extension/media/timeline-view-render.ts:144](../../packages/extension/media/timeline-view-render.ts#L144), [packages/extension/src/extension/timeline-view/TimelineViewProvider.ts:297](../../packages/extension/src/extension/timeline-view/TimelineViewProvider.ts#L297)
- **Category:** bug, low
- **Description:** An open range is drawn to the end of the timeline, so one that starts there has length 0. `pack` treats touching bars as free (`end <= start`) and puts all bars of length 0 with the same start in one lane, although the comment on `lane` says that bars of a row never overlap. The view draws them at the same place, and only the last one can be seen, clicked or dragged.
- **Failure scenario:** `at 0s..5s a()` followed by three times `at 5s.. a()`: one small bar is visible at the end, for the last of the three.
- **Proof:** `pnpm exec tsx .audit/2027-01-01/repro/lang-lsp/ide.ts`, the lines `#gantt`: [0,5], [5,5], [5,5], [5,5], all in lane 0. `pnpm exec tsx .audit/2027-01-01/repro/F012/view.ts` renders the HTML and styles of the view in Chromium: bars 1, 2 and 3 have the same x, y and width (11 px), and `elementFromPoint` gives bar 3 for all of them. Not looked at in VS Code itself.
- **Direction:** Let `pack` count a bar of length 0 as taking up some room, so that bars with the same start get different lanes, and use the same rule in `overlap` of `packages/extension/media/timeline-view-drag.ts`.

### createElement completion is wrong when an argument is not a quoted string

- **Status:** Open
- **Id:** F016
- **Location:** [packages/language/src/html/context-detection.ts:94](../../packages/language/src/html/context-detection.ts#L94), [packages/language/src/html/context-detection.ts:98](../../packages/language/src/html/context-detection.ts#L98), [packages/language/src/html/context-detection.ts:127](../../packages/language/src/html/context-detection.ts#L127), [packages/language/src/html/context-detection.ts:175](../../packages/language/src/html/context-detection.ts#L175), [packages/language/src/completion/html-completion-handler.ts:63](../../packages/language/src/completion/html-completion-handler.ts#L63), [packages/language/src/completion/html-completion-handler.ts:104](../../packages/language/src/completion/html-completion-handler.ts#L104), [packages/language/src/completion/html-completion-handler.ts:138](../../packages/language/src/completion/html-completion-handler.ts#L138)
- **Category:** bug, low
- **Description:** With the cursor directly before `}` or `,`, the leaf at the cursor belongs to the object and not to the property. `findPropertyOf` then finds nothing, and the place of a value is taken for that of a new attribute name. For the first argument every unquoted word counts as an element name, and the handler ends the completion, so the parameters of the action are never offered.
- **Failure scenario:** `createElement("input", "", { type: |})` offers 64 attribute names as the value. In `action a(tag: string) [ createElement(ta|) ]` the parameter `tag` is not offered.
- **Proof:** `pnpm exec tsx .audit/2027-01-01/repro/lang-lsp/f016.ts`. `{ type: |}` gives 64 items (accept, accesskey, …), `{ type: t|}` gives tabindex, title, translate, type; `{ type: "|"}` gives the 22 right values. `createElement(tag|)` gives 0 items, and `createElement(ta|)` gives table, template, textarea, thead, track; `selectElement(ta|)` does give `tag`.
- **Direction:** Find the property by offsets (past its colon, before the next comma or brace) and offer the values there with quotes. For an unquoted first argument, add the HTML names to the default list instead of replacing it.

### One action or host operation without a name removes every operation from completion in the whole file

- **Status:** Open
- **Id:** F017
- **Location:** [packages/language/src/completion/actions.ts:40](../../packages/language/src/completion/actions.ts#L40), [packages/language/src/completion/actions.ts:73](../../packages/language/src/completion/actions.ts#L73), [packages/language/src/completion/operations.ts:36](../../packages/language/src/completion/operations.ts#L36), [packages/language/src/completion/operations.ts:40](../../packages/language/src/completion/operations.ts#L40), [packages/language/src/eligian-completion-provider.ts:463](../../packages/language/src/eligian-completion-provider.ts#L463)
- **Category:** bug, low
- **Description:** In a half-typed program the name of an action, or of an `operation` in `extensions`, is undefined. The functions that make the completion items call `toLowerCase` on it and throw. The catch in `completionFor` falls back to the default list of Langium, which has no operations, and says nothing.
- **Failure scenario:** While `action (x) [ ]` stands somewhere in the file, completion in every other action has no operations.
- **Proof:** `pnpm exec tsx .audit/2027-01-01/repro/F017/t.ts`. `action a() [ | ]` has 85 operations; with `action (x) [ ]` above it, 0. With `extensions "./h.ts" { operation go(a: string) }` there are 86; with an `operation (a: string)` without a name added, 0.
- **Direction:** Leave declarations without a name out of both lists.

### Unused functions in the HTML registry and the label entry generator

- **Status:** Open
- **Id:** F018
- **Location:** [packages/language/src/html/html-registry.ts:181](../../packages/language/src/html/html-registry.ts#L181), [packages/language/src/html/html-registry.ts:197](../../packages/language/src/html/html-registry.ts#L197), [packages/language/src/html/html-registry.ts:208](../../packages/language/src/html/html-registry.ts#L208), [packages/language/src/html/html-registry.ts:235](../../packages/language/src/html/html-registry.ts#L235), [packages/language/src/labels/label-entry-generator.ts:51](../../packages/language/src/labels/label-entry-generator.ts#L51), [packages/language/src/labels/label-entry-generator.ts:174](../../packages/language/src/labels/label-entry-generator.ts#L174), [packages/language/src/labels/types.ts:25](../../packages/language/src/labels/types.ts#L25), [packages/language/src/index.ts:73](../../packages/language/src/index.ts#L73), [packages/language/src/index.ts:75](../../packages/language/src/index.ts#L75)
- **Category:** dead-code, low
- **Description:** `HTMLRegistryService.hasErrors` and `getErrors` have no caller; `getDocumentsForHTMLFile` and `clearHTMLFile` are called only by specs. `generateLocaleEntry` and `mergeLocaleEntry` are exported from the package but only specs call them; the extension uses `mergeLocaleEntryWithSkipped`. `LanguageCodeInfo.sourceGroupId` is never set or read. With their comments this is about 140 lines.
- **Failure scenario:** Somebody who changes the registry or the format of a locales file also keeps code and specs working that no product code runs.
- **Proof:** Text search for each name in `packages`, `scripts`, `tools`, `evals`, `website`, `.fallowrc.jsonc` and the source of Eligius. The calls of `hasErrors` / `getErrors` outside specs are on the CSS registry (`validators/program/asset-import-validator.ts:164`, `:223`) or are other functions of that name. The label functions occur only in `labels/__tests__/` and `index.ts`; `sourceGroupId` only at its declaration.
- **Direction:** Remove them and the two exports. Let the specs of the key handling test `mergeLocaleEntryWithSkipped`; `selector-not-in-layout.spec.ts:72` needs `clearDocument` or another way to clear the registry.

### `css-unused-class` is false for a class that only a program in another folder uses, even when that program is checked in the same run

- **Status:** Open
- **Id:** F024
- **Location:** [packages/language/src/css/unused-classes.ts:76](../../packages/language/src/css/unused-classes.ts#L76), [packages/language/src/css/css-check.ts:298](../../packages/language/src/css/css-check.ts#L298), [packages/language/src/css/css-check.ts:300](../../packages/language/src/css/css-check.ts#L300), [packages/cli/README.md:183](../../packages/cli/README.md#L183)
- **Category:** bug, low
- **Description:** A stylesheet below the directory of a program counts as its own, and its classes are looked for only in that program and in programs below the same directory. A program in a sibling or parent folder that imports the stylesheet is not considered. `packages/cli/README.md` describes this search, so the limit is known, but the warning is still wrong, and AGENTS.md asks a check to be silent when it is not certain. The advice for the code is to delete the rule, which breaks the other program.
- **Failure scenario:** `a/main.eligian` imports `./s.css`; `b/other.eligian` imports `../a/s.css` and does `addClass("onlyb")`. The author deletes `.onlyb` as advised, and `b` loses its style.
- **Proof:** In `.audit/2027-01-01/repro/css`: `eligian check "q/**/*.eligian"` checks both programs and reports `q/a/s.css 2:1 warning Nothing uses the class 'onlyb'`.
- **Direction:** Also look in the other programs of the run or workspace that import the stylesheet; the project graph in `analysis/` knows them. Adjust the sentence in the README.

### A locales file without keys is reported as 'no locales imported', with the advice to add the import that is there

- **Status:** Open
- **Id:** F034
- **Location:** [packages/language/src/type-system-typir/validation/label-id-validation.ts:60](../../packages/language/src/type-system-typir/validation/label-id-validation.ts#L60)
- **Category:** bug, low
- **Description:** validateLabelID takes an empty list of keys as proof that the program has no locales import. A valid locales file whose languages have no keys yet gives the same empty list. The comment in the code names both cases, but the message and the hint are only true for the first. Because the code is `no_labels_import`, the diagnostic is also not the one that the quick fix *Create label entry* is for, which is the fix the author needs here.
- **Failure scenario:** The author starts with `{"en-US": {}}` as locales file, imports it, and uses the first key.
- **Proof:** `eligian check .audit/2027-01-01/repro/lang-types/lab.eligian`, which has `locales "./e2.json"`: `5:67 error Translation key parameter used but no locales imported. Add a locales import statement: locales './locales.json' no_labels_import`.
- **Direction:** Use the registry's `hasImport` to tell the two cases apart, and report `unknown_label_id`, with a hint that the file has no keys yet, when there is an import.

### The Typir types for languages, events and timelines are only inferred by tests, and the README says that hovers show them

- **Status:** Open
- **Id:** F035
- **Location:** [packages/language/src/type-system-typir/types/languages-type.ts:113](../../packages/language/src/type-system-typir/types/languages-type.ts#L113), [packages/language/src/type-system-typir/types/timeline-event-type.ts:139](../../packages/language/src/type-system-typir/types/timeline-event-type.ts#L139), [packages/language/src/type-system-typir/types/timeline-type.ts:86](../../packages/language/src/type-system-typir/types/timeline-type.ts#L86), [packages/language/src/type-system-typir/inference/languages-inference.ts:37](../../packages/language/src/type-system-typir/inference/languages-inference.ts#L37), [packages/language/src/type-system-typir/inference/event-inference.ts:35](../../packages/language/src/type-system-typir/inference/event-inference.ts#L35), [packages/language/src/type-system-typir/inference/timeline-inference.ts:36](../../packages/language/src/type-system-typir/inference/timeline-inference.ts#L36), [packages/language/src/type-system-typir/eligian-type-system.ts:205](../../packages/language/src/type-system-typir/eligian-type-system.ts#L205), [packages/language/src/type-system-typir/eligian-type-system.ts:214](../../packages/language/src/type-system-typir/eligian-type-system.ts#L214), [packages/language/src/type-system-typir/eligian-type-system.ts:223](../../packages/language/src/type-system-typir/eligian-type-system.ts#L223), [packages/language/src/type-system-typir/README.md:85](../../packages/language/src/type-system-typir/README.md#L85)
- **Category:** dead-code, low
- **Description:** Three type factories and their inference rules, 681 lines, give a type to `LanguagesBlock`, the three kinds of events and `Timeline`. The package only infers the types of arguments, conditions, collections and operands, and none of those leads to these nodes. The column "Hover Display" of the README promises hovers such as `TimedEvent: 0s → 5s`, which do not exist. The import type is not dead: a reference `@foo` to a named HTML import gets the type `Import<html>`, and two diagnostics use it. (The audit of 2026-12-30 listed this as its F036, not checked.)
- **Failure scenario:** Nothing goes wrong for a user. A developer maintains and tests code that has no effect, and looks for hovers that are not there.
- **Proof:** `pnpm exec tsx .audit/2027-01-01/repro/F035/infer.ts <files>` counts the kinds of nodes that `inferType` is asked for while it validates programs and hovers over every third character. With live-quiz/stage, eligian-tour/presentation and eligian-tour/tour: arguments, parameters, constants and one `NamedImport`, and never a `LanguagesBlock`, an event or a `Timeline`. `eligian check .audit/2027-01-01/repro/F035/imp.eligian` shows what the import type is for: "The type 'Import&lt;html&gt;' is not assignable to the type 'number'". A search for the three types outside `type-system-typir/` and the specs finds nothing.
- **Direction:** Remove the three factories, their inference rules, their registration and the specs that only test them. Keep the import type with its rule. Correct the README table: only the import has a hover.

### About 600 lines of error type guards, constructors and the VS Code formatter are only used by tests

- **Status:** Open
- **Id:** F036
- **Location:** [packages/language/src/errors/type-guards.ts:61](../../packages/language/src/errors/type-guards.ts#L61), [packages/language/src/errors/compiler-errors.ts:199](../../packages/language/src/errors/compiler-errors.ts#L199), [packages/language/src/errors/formatters.ts:143](../../packages/language/src/errors/formatters.ts#L143), [packages/language/src/errors/formatters.ts:176](../../packages/language/src/errors/formatters.ts#L176), [packages/language/src/errors/formatters.ts:199](../../packages/language/src/errors/formatters.ts#L199), [packages/language/src/errors/index.ts:95](../../packages/language/src/errors/index.ts#L95), [packages/language/src/type-system-typir/utils/locale-metadata-extractor.ts:98](../../packages/language/src/type-system-typir/utils/locale-metadata-extractor.ts#L98), [packages/language/src/index.ts:61](../../packages/language/src/index.ts#L61), [packages/language/src/index.ts:114](../../packages/language/src/index.ts#L114)
- **Category:** dead-code, low
- **Description:** In the source of the packages nobody calls the type guards of compiler and asset errors, `isIOError` and `isEligianError`, the six constructors of compiler errors, or `formatForVSCode` with its range function and its type `VSCodeDiagnostic`. `RelatedInfo` is only named by the field `relatedInfo` in the same file. `extractLocaleMetadata` (107 lines with its comments) has no caller at all, not even a test. The package index exports all of it, so the gate on unused code counts it as used. (The audit of 2026-12-30 had most of this under "Did not fit", without a status.)
- **Failure scenario:** Nothing goes wrong for a user. More than 1,400 lines of specs in `errors/__tests__` keep code alive that the product does not run.
- **Proof:** For every exported name of `errors/*.ts` and for `extractLocaleMetadata`: `grep -rlw <name>` in packages, scripts, website, evals and tools, without `dist` and `node_modules`. Outside `errors/` these names are only in `*.spec.ts`, in the two index files and in a coverage report. `isParseError` is also named in a comment of `shared-utils/src/tag-guard.ts`. Used for real: the error types, the constructors of asset errors (`asset-loading/`) and `formatError` (the extension and `error-reporter.ts`).
- **Direction:** Remove them. Specs of other parts also use some of them, in `language/src/__tests__`, `language/src/compiler/__tests__` and `extension`: change those, or move the few constructors that they need to a test helper. Export from `errors/` by name what is used.

### A literal that is no text is accepted for a parameter that only takes a fixed list of texts

- **Status:** Open
- **Id:** F039
- **Location:** [packages/language/src/compiler/operations/validation/parameter-types.ts:83](../../packages/language/src/compiler/operations/validation/parameter-types.ts#L83), [packages/language/src/compiler/operations/validation/parameter-types.ts:157](../../packages/language/src/compiler/operations/validation/parameter-types.ts#L157)
- **Category:** bug, low
- **Description:** For a parameter with a list of allowed values, only a string literal is compared with the list. Everything else counts as compatible, because "other arguments are runtime values". A number, boolean, object or array literal is known while compiling, and is never right here. The Eligius lint in `check` is silent as well.
- **Failure scenario:** `selectElement("#b") setElementContent("x", 5)`: the editor and `check` show nothing, and the operation fails while the presentation plays.
- **Proof:** `eligian check` on .audit/2027-01-01/repro/lu/c5.eligian (`5`), .audit/2027-01-01/repro/lu/c6.eligian (`true`) and .audit/2027-01-01/repro/val-lu/f39.eligian (an object and an array): 0 errors. `eligian smoke` on the first two: "setElementContent: unknown insertionType '5', expected 'overwrite', 'append' or 'prepend'", and the same for 'true'. A wrong text is reported, also through a constant.
- **Direction:** In the branch for value lists, report number, boolean, object and array literals with the existing "expects one of" message. Keep accepting what is only known while playing, and `null`. The pass with inferred types uses the same function and gives warnings.

### A host operation with an optional parameter before a required one passes validation and then does not compile

- **Status:** Open
- **Id:** F040
- **Location:** [packages/language/src/compiler/operations/host-operations.ts:94](../../packages/language/src/compiler/operations/host-operations.ts#L94), [packages/language/src/compiler/operations/validation/parameter-count.ts:26](../../packages/language/src/compiler/operations/validation/parameter-count.ts#L26), [packages/language/src/compiler/operations/validation/parameter-count.ts:65](../../packages/language/src/compiler/operations/validation/parameter-count.ts#L65), [packages/language/src/compiler/operations/mapper.ts:95](../../packages/language/src/compiler/operations/mapper.ts#L95), [packages/language/src/eligian.langium:244](../../packages/language/src/eligian.langium#L244)
- **Category:** bug, low
- **Description:** The count check compares the number of arguments with the number of required parameters. That is only right when the required ones come first, as in the built-in signatures. A host declaration keeps its written order, and nothing reports an optional parameter in front of a required one. The hint of the count error sorts the names, so it shows an order that is not the real one.
- **Failure scenario:** `extensions "./host.ts" { operation track(label?: string, count: number) }` and `track("x")`: the editor shows no error, and compiling fails with "Required parameter 'count' is missing". `track()` gets the hint "Expected: track(count, [label])", and whoever follows it with `track(5)` is told that `label` must be a string.
- **Proof:** The validators alone give 0 diagnostics for .audit/2027-01-01/repro/lu/opt.eligian (`pnpm exec tsx .audit/2027-01-01/repro/F035/infer.ts <absolute path>`). `eligian check` on it: `compile-transform-error`. .audit/2027-01-01/repro/val-lu/opt0.eligian and opt5.eligian show the hint and the error that follows from it.
- **Direction:** Report a required parameter after an optional one at the declaration in the `extensions` block, as TypeScript does. The count check and its hint are then right.

### A mistyped host operation gets no suggestion in the program that declares it

- **Status:** Open
- **Id:** F041
- **Location:** [packages/language/src/validators/operation-call/operation-existence-validator.ts:60](../../packages/language/src/validators/operation-call/operation-existence-validator.ts#L60), [packages/language/src/compiler/operations/index.ts:135](../../packages/language/src/compiler/operations/index.ts#L135), [packages/language/src/validators/operation-call/library-operation-validator.ts:53](../../packages/language/src/validators/operation-call/library-operation-validator.ts#L53)
- **Category:** bug, low
- **Description:** The names that are offered for an unknown operation come from `getAllOperationNames()`, which only has the operations of Eligius. The check of the same mistake in a library action does add the host operations.
- **Failure scenario:** `extensions "./host.ts" { operation trackEvent(eventName: string) }` and `trackEvnt("x")`: the message lists the first five built-in operations of the alphabet, and not the name that is one letter away.
- **Proof:** `eligian check .audit/2027-01-01/repro/lu/typo.eligian`: 'Unknown operation: "trackEvnt". Available operations: addClass, addController, …'. `eligian check .audit/2027-01-01/repro/val-lu/tp.eligian`, with the same call in a library: "Did you mean: trackEvent?".
- **Direction:** Add the names of `hostOperations(operation)` to the candidates of this call.

### In a library, a doc comment above a message or an import gets the template of a later action

- **Status:** Open
- **Id:** F042
- **Location:** [packages/language/src/utils/ast-navigation.ts:68](../../packages/language/src/utils/ast-navigation.ts#L68), [packages/language/src/utils/ast-navigation.ts:76](../../packages/language/src/utils/ast-navigation.ts#L76), [packages/language/src/eligian-formatter.ts:91](../../packages/language/src/eligian-formatter.ts#L91)
- **Category:** bug, low
- **Description:** `findActionAtOrAfterOffset` promises to look only at the first top-level statement after the comment, and to return nothing when that is no action. For a library it only looks at `root.actions`. The messages and imports of a library are in lists of their own, so they are skipped and the next action further down is taken.
- **Failure scenario:** In a library, type `/**` above `message vote(answer: string)`, with `action show(sel: string, n: number) [ … ]` further down: the parameters `sel` and `n` are inserted above the message.
- **Proof:** `pnpm exec tsx .audit/2027-01-01/repro/lu/below.ts`: `findActionBelow` gives `show` for a comment above a message and above an import, and format-on-type inserts `@param {string} sel` and `@param {number} n` above the message.
- **Direction:** For a library, take its imports, messages and actions together in source order, before the first one is chosen.

### A missing or circular library import is reported at line 1 of the main program instead of at the import

- **Status:** Open
- **Id:** F046
- **Location:** [packages/language/src/compiler/pipeline/library-loader.ts:81](../../packages/language/src/compiler/pipeline/library-loader.ts#L81), [packages/language/src/compiler/pipeline/library-loader.ts:210](../../packages/language/src/compiler/pipeline/library-loader.ts#L210), [packages/language/src/compiler/pipeline/parser.ts:212](../../packages/language/src/compiler/pipeline/parser.ts#L212)
- **Category:** bug, low
- **Description:** `loadLibraryFile` and the cycle check fail with the fixed location 1:1 and without a file. The error reporter reads a location without a file as the main source, so it prints the first line of the program with a caret under it. `eligian check` does place both errors at the import when the import is in the checked program.
- **Failure scenario:** The compile error points at a line that has nothing to do with it. When a library imports a file that is missing, nothing names the library with the wrong import, and `check` of the program reports only an unknown operation.
- **Proof:** With the built CLI, in `.audit/2027-01-01/repro/compiler-core`: `missing.eligian -o -` (the import is on line 3) prints `Failed to load library file: ENOENT … at 1:1` with the snippet `> 1 | // one`; `circ.eligian -o -` prints `Circular dependency detected … at 1:1` with `> 1 | layout "./l.html"`. In `.audit/2027-01-01/repro/F046`: `usesmissing.eligian -o -`, whose library imports a missing file, prints 1:1 of the program and does not name `missinglib.eligian`.
- **Direction:** Pass the import node (or its location and the file it is in) to `loadLibraryRecursive` and use it for both errors.

### The caret line of an error that spans several lines runs far past the end of the source line

- **Status:** Open
- **Id:** F047
- **Location:** [packages/language/src/compiler/error-reporter.ts:180](../../packages/language/src/compiler/error-reporter.ts#L180), [packages/language/src/compiler/pipeline/document-errors.ts:70](../../packages/language/src/compiler/pipeline/document-errors.ts#L70)
- **Category:** bug, low
- **Description:** `extractCodeSnippet` draws as many carets as the location is long. For a range over several lines that length counts all characters of all lines, while only the first line is underlined. In a terminal the row of carets wraps over several lines. It was in the leftovers of the audit of 2026-12-30.
- **Failure scenario:** A call with an object literal of five lines as a wrong argument: the marked part of its first line is one character (`{`), with more than 100 carets under it.
- **Proof:** In `.audit/2027-01-01/repro/compiler-core/`: `node ../../../../packages/cli/bin/cli.js multi.eligian -o -` prints `> 4 |   selectElement({` and under it a row of more than 100 carets.
- **Direction:** Limit the underline to the rest of the error line, with at least one caret.

### The Effect services of the compiler, the old call resolver and the old IR types have no user

- **Status:** Open
- **Id:** F048
- **Location:** [packages/language/src/compiler/effects/Compiler.ts:17](../../packages/language/src/compiler/effects/Compiler.ts#L17), [packages/language/src/compiler/effects/FileSystem.ts:30](../../packages/language/src/compiler/effects/FileSystem.ts#L30), [packages/language/src/compiler/effects/Logger.ts:22](../../packages/language/src/compiler/effects/Logger.ts#L22), [packages/language/src/compiler/effects/layers.ts:19](../../packages/language/src/compiler/effects/layers.ts#L19), [packages/language/src/compiler/index.ts:13](../../packages/language/src/compiler/index.ts#L13), [packages/language/src/compiler/name-resolver.ts:33](../../packages/language/src/compiler/name-resolver.ts#L33), [packages/language/src/compiler/name-resolver.ts:90](../../packages/language/src/compiler/name-resolver.ts#L90), [packages/language/src/compiler/name-resolver.ts:145](../../packages/language/src/compiler/name-resolver.ts#L145), [packages/language/src/compiler/html-import-utils.ts:72](../../packages/language/src/compiler/html-import-utils.ts#L72), [packages/language/src/compiler/types/eligius-ir.ts:157](../../packages/language/src/compiler/types/eligius-ir.ts#L157), [packages/language/src/compiler/types/eligius-ir.ts:233](../../packages/language/src/compiler/types/eligius-ir.ts#L233)
- **Category:** dead-code, low
- **Description:** The folder `effects/` (314 lines) is only re-exported by `compiler/index.ts`. The `CompileOptions` that is exported from there (`noOptimize`, `filename: 'input.eli'`) is not the type that `compile()` takes, so it misleads. In `name-resolver.ts` only `findActionByName` is used; `buildNameRegistry`, `resolveCallName`, `suggestSimilarActions`, and `validateHTMLSize` in `html-import-utils.ts`, are only called by their own specs. The IR types of the old design (`TimelineIR`, `EventIR`, `ActionDefinitionIR`, `BuiltInActionIR`, and what only they use: `ActionIR`, `ActionCallIR`, `RawOperationIR`, `OperationIR`, `ParameterIR`, `TargetSelector`) are only re-exported. Fallow does not see it: an export of the package entry counts as used.
- **Failure scenario:** A developer changes or imports the service or the options type, and nothing happens. AGENTS.md lists `effects/` under the real modules of the compiler.
- **Proof:** Every name searched as a whole word in the .ts, .tsx, .js, .mjs, .cjs, .json and .jsonc files of the repository (without node_modules, dist, out, coverage), and the service names in Eligius: only the definitions, the re-exports and, for the resolver functions and `validateHTMLSize`, their own specs.
- **Direction:** Remove the folder and its exports, the unused functions with their tests, and the old IR types; adjust AGENTS.md, packages/language/AGENTS.md and packages/language/README.md. Export the real `CompileOptions` of `pipeline.ts`.

### Turning the arguments of an action call into operation data is written five times

- **Status:** Open
- **Id:** F052
- **Location:** [packages/language/src/compiler/transformers/operation-transformer.ts:323](../../packages/language/src/compiler/transformers/operation-transformer.ts#L323), [packages/language/src/compiler/transformers/operation-transformer.ts:535](../../packages/language/src/compiler/transformers/operation-transformer.ts#L535), [packages/language/src/compiler/transformers/timeline-transformer.ts:425](../../packages/language/src/compiler/transformers/timeline-transformer.ts#L425), [packages/language/src/compiler/transformers/timeline-transformer.ts:556](../../packages/language/src/compiler/transformers/timeline-transformer.ts#L556), [packages/language/src/compiler/transformers/timeline-transformer.ts:778](../../packages/language/src/compiler/transformers/timeline-transformer.ts#L778)
- **Category:** duplication, low
- **Description:** A call in a statement, in `run`, in a sequence item, in `stagger … with` and directly under `at` each look up the definition, check the number of arguments, transform them and build the record by parameter name. The three timeline copies also repeat the start and end pair of an endable action. Together more than 150 lines. They differ: a missing definition is an error for `at` and `run` and ignored by sequence and stagger, stagger has no count check, and the count message has two wordings. Validation catches a wrong count in all forms first, so no program shows these differences today. It was F145 of 2026-12-30, listed there as not checked.
- **Failure scenario:** A new rule for passing arguments, such as a default for a parameter, has to be made in five places. The copy that is forgotten gives a wrong config without an error.
- **Proof:** Read all five copies. `.audit/2027-01-01/repro/F052/a.eligian` (`bash run.sh a`): `invalid_parameter_count` for stagger and `at`, so the missing check in stagger is not reached. All copies are in `transformers/`, so sharing gives no import cycle.
- **Direction:** One function that takes the call, the definition, the scope and optional leading values (the stagger item) and returns the operation data or the located error, and one that builds the start and end operations of a call for the three timeline forms. Leaving out forwarded parameters stays an option of the statement form.

## Not proven

These findings were not triggered by a real run.

### In an untrusted workspace the preview lets a program read JSON files outside the workspace and send them to any https address

- **Status:** Open
- **Id:** F090
- **Location:** [packages/extension/src/extension/preview/PreviewPanel.ts:255](../../packages/extension/src/extension/preview/PreviewPanel.ts#L255), [packages/extension/src/extension/preview/PreviewPanel.ts:484](../../packages/extension/src/extension/preview/PreviewPanel.ts#L484), [packages/extension/src/extension/preview/MediaResolver.ts:43](../../packages/extension/src/extension/preview/MediaResolver.ts#L43), [packages/extension/src/extension/preview/templates/preview.html:6](../../packages/extension/src/extension/preview/templates/preview.html#L6), [packages/language/src/compiler/config-files.ts:135](../../packages/language/src/compiler/config-files.ts#L135), [packages/extension/package.json:41](../../packages/extension/package.json#L41)
- **Category:** security, medium
- **Description:** In an untrusted workspace the preview only holds back host modules and GSAP. For every file that a config names, the directory is added to `localResourceRoots`, also outside the workspace, without a trust check. `loadJson` can then fetch the file, because the page's policy allows `connect-src` on the webview's resources. The policy also allows pictures from any https address, so operations of the DSL can put the content in the address of a picture.
- **Failure scenario:** The attacker is the author of a repository that somebody opens in Restricted Mode and previews. The program loads `../../.docker/config.json` (the path has to be guessed), joins a value of it to `https://evil.example/?` and sets that as the `src` of an img.
- **Proof:** Not proven: VS Code is not available here, so a webview that serves the file was not seen. What was run, in .audit/2027-01-01/repro/F090: (1) `eligian check ws/main.eligian` has no error. (2) `pnpm exec vitest run --config .audit/2027-01-01/repro/vitest.verify.config.ts F090` (real PreviewPanel, stubbed `vscode` with `isTrusted: false`; F090/out.txt): after the compile `localResourceRoots` also has the directory `secret` outside the workspace, and the config has the webview address of secret/config.json. (3) `node .audit/2027-01-01/repro/F090/browser.cjs`: the bundle of the same program in Chrome, under the preview's policy with the local server in place of the webview's resources, requests `https://evil.example/?SECRET-123` (the script stops the request). Missing: the same in a VS Code window in Restricted Mode.
- **Direction:** Extend the resource roots beyond the workspace folders and the document's directory only in a trusted workspace, and say so in the message about the file. Captions are read by the extension itself (MediaResolver.ts), so they need the same check. In an untrusted workspace the policy can also leave out `https:` for pictures and media.

## Confirmed in the second check

The run is capped at 40 agents, so 51 findings with a low severity were left unchecked. They were checked afterwards, one by one: 29 by running the case again, the others by reading the code that they name. All 51 are right.

### F053: buildNavigateOperations is only used by its own test

- **Kind:** dead-code, low. **Checked by:** reading the code.
- **Where:** `packages/language/src/compiler/transformers/navigate-operations.ts:246`

The exported function wraps buildInteractionOperations with a DOM event listener. The compiler calls buildInteractionOperations directly for every interaction, so the wrapper has no caller in the product. Its spec therefore tests a path that no program takes.

**Case:** grep for buildNavigateOperations in packages/, website/, scripts/ and tools/ (dist and out left out) finds only its definition and packages/language/src/compiler/transformers/__tests__/navigate-operations.spec.ts (import at line 13, use from line 64).

**Direction:** Remove the function and point its tests at buildInteractionOperations with the listener that interactionListener returns.

### F059: The bundler computes statistics and manifest fields that nobody reads, and SecurityError is never created

- **Kind:** dead-code, low. **Checked by:** reading the code.
- **Where:** `packages/cli/src/bundler/inline-overhead.ts:43`, `packages/cli/src/bundler/index.ts:384`, `packages/cli/src/bundler/index.ts:421`, `packages/cli/src/bundler/index.ts:431`, `packages/cli/src/bundler/types.ts:124`, `packages/cli/src/bundler/types.ts:144`, `packages/cli/src/bundler/types.ts:358`, `packages/cli/src/bundler/types.ts:373`, `packages/cli/src/bundler/types.ts:423`, `packages/cli/src/bundler/types.ts:428`, `packages/cli/src/bundler/asset-collector.ts:91`, `packages/cli/src/bundler/asset-collector.ts:403`, `packages/shared-utils/src/errors.ts:48`, `packages/shared-utils/src/errors.ts:115`, `packages/shared-utils/src/errors.ts:161`

calculateInlineOverhead and the counts imagesInlined, imagesCopied, cssFilesCombined, inlinedOriginalSize, inlinedEncodedSize and inlineOverheadPercent are computed for every bundle, but the CLI prints only the number of files, the size and the time. In the manifest, combinedCSS is always an empty string (its comment says css-processor fills it, which it does not), and cssSourceFiles and originalRef are written and never read. extractCSSUrls and the source type 'html-src' have no use either. SecurityError and createSecurityError describe a rule (no paths outside the project) that the path resolver explicitly does not have. The previous audit listed most of these under 'Did not fit'; they are still there.

**Case:** A word search for each name over packages/*/src, packages/shared-utils, evals, scripts, tools and website, without tests and build output, gives only the definitions and the places that write them; for SecurityError also re-exports, type guards and a comment in packages/language/src/errors. Only specs read or create them, among them base64-overhead.spec.ts (258 lines).

**Direction:** Remove inline-overhead.ts with its spec, the unused counts and manifest fields, extractCSSUrls and 'html-src'. Remove SecurityError with its guard and re-exports.

### F065: A scenario cannot press a shortcut with a modifier: `{ "key": "ctrl+b" }` does nothing, without a message

- **Kind:** bug, low. **Checked by:** running it.
- **Where:** `packages/cli/src/smoke/scenario.ts:27`, `packages/cli/src/smoke/scenario.ts:309`, `packages/cli/src/smoke/scenario.ts:321`

The DSL accepts shortcuts such as `on key "ctrl+b"`, and the same names without a modifier (`r`, `Space`) work in a scenario step. The `key` step puts its whole text in KeyboardEvent.key and never sets ctrlKey, shiftKey, altKey or metaKey. The step is accepted and does nothing, so an assertion after it blames the program. There is no other step form to test such an interaction.

**Case:** `smoke key.eligian --scenario key.json` (.audit/2027-01-01/repro/cli-run), with `on key "ctrl+b" run mark2()` which adds a class to #box: after the steps `Ctrl+B` and `ctrl+b` #box has no class, and no problem is reported. A keydown with key `b` and ctrlKey true, sent from a host operation (key2.eligian), does add the class.

**Direction:** Split the modifiers from the key in the step, with the key names that the language package already has, and set the flags of the event. Refuse a name that is not a key.

### F071: `eligian render` does not wait for background images, so the first frames are without them and differ per run

- **Kind:** bug, low. **Checked by:** running it.
- **Where:** `packages/cli/src/render/page/clock.ts:166`, `packages/cli/src/render/page/clock.ts:324`

A step waits for fetches, XHR, fonts and `<img>` elements. An image that only the stylesheet names (`background-image`, `mask-image`, `border-image`) is not among them. When a class brings one on the page, the frame is captured while the browser still loads and decodes it. The number of frames without the picture depends on the computer, and no note says so.

**Case:** .audit/2027-01-01/repro/cli-render/bg: at 1 s `addClass("on")` sets a background of 3000 x 2000 pixels. `render main.eligian --size 160x90 --fps 30`, three runs: the picture appears in frame 32, 30 and 32, and should be in frame 30 each time.

**Direction:** Preload the images that the stylesheets of the bundle name before the first frame, or wait for the image addresses in the computed style of elements that changed.

### F076: The plugin's hook lets an agent create a new program with Edit before the brief is approved

- **Kind:** bug, low. **Checked by:** running it.
- **Where:** `packages/cli/src/mcp/brief/hook-gate.ts:104`, `packages/cli/src/mcp/brief/hook-gate.ts:66`, `plugins/claude/eligian/hooks/prefilter.cjs:50`

The rule for a new program looks only at the tool `Write`. Claude Code's `Edit` also creates a file, when the file does not exist and `old_string` is empty; `applyEdit` in the same file knows that an empty `old_string` creates the text of an empty file. Spec 059 phase 3 FR-017 exempts an Edit of an existing program only, so a new file made by Edit is a gap and not a decision. The prefilter of the plugin has the same condition, so the gate is not even started. The server still refuses the program at the first `eligian_check`.

**Case:** An empty project without BRIEF.md. The hook input `{tool_name: "Write", tool_input: {file_path: ".../main.eligian", content: "timeline ..."}}` is blocked with `brief-required`. The input `{tool_name: "Edit", tool_input: {file_path: ".../main.eligian", old_string: "", new_string: "timeline ..."}}` gives `{block: false}`. Run: `pnpm exec tsx .audit/2027-01-01/repro/cli-brief/sb.ts` (the lines `OUT Write` and `OUT Edit`). Not tried in a running Claude Code.

**Direction:** Treat Edit and MultiEdit of an `.eligian` file that does not exist as a new program, with the text after the edit as its source, in the gate and in the prefilter. An edit of an existing file stays free.

### F079: eligian_verify reports an alt text as missing when the source writes it with an entity or escape outside a short list

- **Kind:** bug, low. **Checked by:** running it.
- **Where:** `packages/cli/src/mcp/tools/verify-accessibility.ts:51`, `packages/cli/src/mcp/tools/verify-accessibility.ts:60`, `packages/cli/src/mcp/tools/verify-accessibility.ts:88`

The check of question A5 looks for the alt text of the brief in the raw text of the program and its files. It decodes only `&quot;`, `&#39;`, `&apos;`, `&amp;` and escaped quotes. `&lt;`, `&gt;`, `&nbsp;`, named letters, other numeric entities and `\u` escapes in JSON stay as written. A correct presentation then gets the line that its alt text "is nowhere" in the accessibility step.

**Case:** Brief A5 has the alt text `Load < 5 ms` for x.png and the layout has `<img src="x.png" alt="Load &lt; 5 ms">`. `briefMismatches` returns `A5 (alt text): "Load < 5 ms", of x.png, is nowhere`. The same for `A café` written as `A caf&eacute;`, or as `A caf\u00e9` in a locale JSON, and for `The team&#x27;s desk`. Reproduced with .audit/2027-01-01/repro/cli-mcp/a5.ts.

**Direction:** Compare with the decoded values: the alt attributes as the HTML parser that is already used for layouts reads them, and the strings of parsed JSON and programs.

### F080: eligian_operations with a path fails with an opaque server error while a host operation or controller has no name yet

- **Kind:** bug, low. **Checked by:** running it.
- **Where:** `packages/cli/src/mcp/tools/operations.ts:236`, `packages/cli/src/mcp/tools/operations.ts:288`

The tool reads the declarations of the `extensions` block and looks them up by name, also when the name is undefined after a syntax error. The nameless card or entry then breaks the encoding of the reply. The agent gets no reason, although it asks for the list of operations just while it writes that block. The earlier report had a related case of this as a leftover (`reading 'length'`); it now ends as a failed encoding.

**Case:** p.eligian ends in `extensions "./host.ts" { setup operation `. `eligian_operations {path: "p.eligian"}` answers only "Tool execution failed due to an internal server error." The same for `{path, kind: "controller"}` after `controller `. Reproduced with .audit/2027-01-01/repro/cli-mcp/fuzz.mjs.

**Direction:** Let the shared functions that list host declarations leave out those without a name, which also serves eligian_project.

### F082: channelChars misses half of the CLI commands, so arm A0 passes a budget that it broke

- **Kind:** bug, low. **Checked by:** running it.
- **Where:** `packages/cli/src/mcp/evals/transcript.ts:152`, `packages/cli/src/mcp/evals/transcript.ts:160`, `packages/cli/src/mcp/evals/transcript.ts:171`, `packages/cli/src/mcp/evals/transcript.ts:243`, `packages/cli/src/mcp/evals/harness.ts:451`

`CLI_COMMAND` is a written list of subcommands: check, compile, dev, smoke, init, agents, fmt, mcp. The CLI also has a11y, look, render, project, present and brief, and the docs tell an agent without the server to run `npx eligian a11y` and `npx eligian look`. Their output does not count as the teaching channel of arms A0 and A-none, while the same tools do count for A1. Docs that are read through Bash (`cat node_modules/eligian/dist/docs/…`) are not counted either, although `readIndexFile` does accept Bash. The report of 2026-12-30 listed the command list as F088 but did not check it; it is still there.

**Case:** A transcript of arm A0 with `npx eligian a11y main.eligian` and a result of 90,000 characters gives channelChars 0 and no budget failure. The same result from `npx eligian smoke main.eligian` gives 90000 and `channelChars 90000 > 80000`. `isCliBashCall` is false for a11y, look, render, project, present and brief (.audit/2027-01-01/repro/cli-evals/t.mts).

**Direction:** Recognise any word after the CLI name as a subcommand, or take the list from the commands that main.ts registers. Count a Bash command that names the docs directory as the docs channel.

### F083: On Windows with a claude.cmd the judges start but the agent does not (F087 was fixed only for the calls without tools)

- **Kind:** bug, low. **Checked by:** reading the code.
- **Where:** `evals/mcp/run.ts:310`, `evals/mcp/run.ts:557`, `evals/mcp/run.ts:772`, `evals/mcp/run.ts:398`, `evals/mcp/claude.cjs:54`

`claudeInvocation` finds `claude.cmd` over PATH and starts it through cmd.exe, because Node cannot start a .cmd without a shell. Only `askWithoutTools` and the hook use it. The agent of a case, the agent of an interview turn and `claude plugin list` still call `spawnSync('claude', …)` directly. F087 is marked fixed and named this difference on Windows; it remains for these three calls. I read this in the code and did not run it on Windows.

**Case:** Windows with Claude Code installed through npm, so PATH has only claude.cmd; `pnpm evals:mcp --case title-card`. The plugin list fails, so no plugin is switched off and the run only warns. The agent does not start, there is no result event and every run is ABORTED, after the CLI was packed and installed for each one.

**Direction:** Start all four through `claudeInvocation`. If a prompt with several lines cannot go through cmd.exe, pass it on stdin as the judges do, or stop before packing with a message that claude.exe is needed.

### F084: The rubric of the judge describes an older storyboard: no `keyboard` provider and no `open` end

- **Kind:** docs, low. **Checked by:** reading the code.
- **Where:** `evals/mcp/rubric.md:23`, `evals/mcp/rubric.md:34`, `evals/mcp/rubric.md:50`, `packages/cli/src/mcp/knowledge/curriculum/storyboard.md:36`, `packages/cli/src/mcp/knowledge/curriculum/storyboard.md:64`

The rubric says that it judges against the taught template, but it was last changed on 2026-11-15. The template now allows `provider: keyboard`, and an `end` of `open` for what stays until the view is left. It also says that what shows for the whole view is no row. The rubric allows only raf, video, audio or scroll, and gives a 5 only when every beat is a range in seconds. The gate's own assertion does accept `open` (assert.ts:607), so the two judges of a run disagree.

**Case:** An agent writes the storyboard as the docs teach it, with beat rows that end in `open`, or with `provider: keyboard (…)`. The gate passes the rows, but the text of the rubric makes the same storyboard miss the conditions for a 5, so the rubric mean in summary.md drops for following the docs. The score does not gate. What a real judge model does with it was not measured.

**Direction:** Update the rubric to the current template. Better: put the template section of storyboard.md into the judge's prompt, so that there is one description.

### F085: Two questions that start with the same six words get the same label, and the simulated user's first answer is replaced by the second

- **Kind:** bug, low. **Checked by:** running it.
- **Where:** `packages/cli/src/mcp/evals/interview.ts:1192`, `packages/cli/src/mcp/evals/interview.ts:1225`, `packages/cli/src/mcp/evals/interview.ts:1257`

A question outside the numbered items is labelled with its first six words. `withFixedAnswers` finds the line of each fixed answer by that label and always takes the first match. Questions per view often start alike, so two of them share a label. Then the second answer overwrites the line of the first. It only happens when the simulated user words the reply, so when at least one question of the message has no id.

**Case:** An agent message with one untagged numbered question, and outside the numbers "What is the one thing the intro view says?" and "What is the one thing the outro view says?". The fixed lines are `… AAA` and `… BBB`. When the model copies them as told, the reply that is sent has `BBB` twice and never `AAA`. The agent records a wrong answer for the intro, and measure 2 (nothing assumed) fails the agent for it (.audit/2027-01-01/repro/cli-evals/t.mts).

**Direction:** Make the labels unique within a reply, for example with more words until they differ, and never match a line that was already replaced.

### F086: The promotion evidence answers a question that is settled: about 500 lines and a script that decide nothing any more

- **Kind:** dead-code, low. **Checked by:** reading the code.
- **Where:** `packages/cli/src/mcp/evals/promotion-evidence.ts:1`, `packages/cli/src/mcp/evals/promotion-evidence.ts:86`, `evals/mcp/promotion-evidence.ts:1`, `package.json:33`, `packages/cli/src/mcp/evals/index.ts:8`, `packages/cli/src/__tests__/mcp-promotion-evidence.spec.ts:1`, `packages/cli/src/__tests__/package-bin.spec.ts:439`

This code counts how often agents hit a review code, to decide which review codes should also be shown in the editor. Since spec 069 phase 2 the review runs in the editor for every code, through `checkProgram` in packages/extension/src/language/analysis.ts, with its own setting. The cost column ("one in-memory compile per clean program after validation") describes work that the editor now does anyway. The table CHECK_NEEDS still has to be extended by hand for every new review code, because its type demands it. Its own comment still says 9 codes, while it lists 15.

**Case:** I searched the repository for promotionEvidence, promotion-evidence, isFullRun and roundsWhileReported, without specs and docs. The only uses are the script `evals:mcp:evidence`, the library itself and two spec files. The committed output counts no run and says "rule not applied" for every code. Whoever adds a review code has to fill in a row here that nothing reads.

**Direction:** Remove the module, the script, its package.json entry and its tests, and note in the roadmap of spec 058 that spec 069 settled the promotions. Keep it only if the user still wants to turn review codes into validators.

### F092: The preview blocks web fonts and fonts in a data URI, which the bundle shows

- **Kind:** bug, low. **Checked by:** reading the code.
- **Where:** `packages/extension/src/extension/preview/templates/preview.html:6`, `packages/language/src/css/css-service.ts:148`

The Content-Security-Policy of the preview allows pictures and media from https: and data:, but fonts and stylesheets only from the webview's own resources. The CSS rewriting leaves https: and data: addresses as they are on purpose, and the bundler keeps a remote `@import` in its CSS. So a presentation with a web font, or with a font inlined in its stylesheet, gets a fallback font in the preview only. Nothing tells the author why.

**Case:** styles.css with `@import "https://fonts.googleapis.com/css2?family=Inter";` or `@font-face { font-family: X; src: url(data:font/woff2;base64,…) }`. In `eligian dev` and the bundle the text has the font; in the preview `style-src ${cspSource}` and `font-src ${cspSource}` refuse it, with only a message in the webview's developer tools. Found by reading, not run in VS Code.

**Direction:** Allow `https:` and `data:` in font-src and `https:` in style-src, as img-src and media-src do. Decide it together with the finding about untrusted workspaces.

### F095: Locale editor reads a locales file with its own rules: a null gives an empty editor without a message, and strings and arrays become keys 0, 1, …

- **Kind:** bug, low. **Checked by:** running it.
- **Where:** `packages/extension/src/extension/locale-editor/key-tree-builder.ts:24`, `packages/extension/src/extension/locale-editor/key-tree-builder.ts:39`, `packages/extension/src/extension/locale-editor/key-tree-builder.ts:49`, `packages/extension/src/extension/locale-editor/key-tree-builder.ts:65`, `packages/extension/src/extension/locale-editor/key-tree-builder.ts:76`, `packages/extension/src/extension/locale-editor/locale-editor-utils.ts:44`, `packages/extension/src/extension/locale-editor/LocaleEditorProvider.ts:170`, `packages/extension/src/extension/locale-editor/LocaleEditorProvider.ts:189`, `packages/shared-utils/src/translation-keys.ts:31`, `packages/shared-utils/src/translation-keys.ts:38`

Run again: a language or a text that is null gives an empty editor and a TypeError; a text instead of a language gives the keys 0 and 1, a list gives `a.0` and `a.1`.

### F096: Locale editor: Ctrl+S within 100 ms of the last keystroke saves the file without the last typed text

- **Kind:** bug, low. **Checked by:** running it.
- **Where:** `packages/extension/media/locale-editor.ts:145`, `packages/extension/media/locale-editor.ts:148`, `packages/extension/media/locale-editor.ts:154`, `packages/extension/media/locale-editor.ts:428`

What is typed in a field is sent to the extension 100 ms after the last keystroke. The Ctrl+S handler sends `request-save` at once and does not send the waiting update first. The extension validates and saves the old text, answers that the save succeeded, and the update then arrives and makes the document dirty again. Only leaving the field sends a waiting update early.

**Case:** Run in jsdom with the real webview and provider: {"en-US":{"a":"x"}}, select `a`, change the field to `xyz`, press Ctrl+S 50 ms later. The text at the moment document.save() is called is still {"en-US":{"a":"x"}}; only afterwards does the document become `xyz`, unsaved.

**Direction:** Keep the waiting update in one place with a function that sends it now, and call that from the Ctrl+S handler before `request-save` (and from blur, which has its own copy of it).

### F097: Deleting and renaming a key cannot be reached in the locale editor; about 600 lines there are used by nothing or only by tests

- **Kind:** dead-code, low. **Checked by:** reading the code.
- **Where:** `packages/extension/src/extension/locale-editor/locale-message-handler.ts:168`, `packages/extension/src/extension/locale-editor/locale-message-handler.ts:179`, `packages/extension/src/extension/locale-editor/locale-message-handler.ts:221`, `packages/extension/src/extension/locale-editor/locale-message-handler.ts:229`, `packages/extension/src/extension/locale-editor/LocaleEditorProvider.ts:318`, `packages/extension/src/extension/locale-editor/LocaleUsageTracker.ts:94`, `packages/extension/src/extension/locale-editor/LocaleUsageTracker.ts:122`, `packages/extension/src/extension/locale-editor/LocaleUsageTracker.ts:158`, `packages/extension/src/extension/locale-editor/LocaleUsageTracker.ts:167`, `packages/extension/src/extension/locale-editor/locale-editor-utils.ts:113`, `packages/extension/src/extension/locale-editor/locale-editor-utils.ts:235`, `packages/extension/src/extension/locale-editor/key-tree-builder.ts:192`, `packages/extension/src/extension/locale-editor/locale-serializer.ts:1`, `packages/extension/media/dom-reconciliation.ts:1`, `packages/extension/media/locale-editor.ts:541`, `packages/extension/media/locale-editor.ts:553`, `packages/extension/media/locale-editor-core.ts:33`, `packages/extension/media/locale-editor-core.ts:84`, `packages/extension/media/locale-editor-core.ts:118`, `packages/extension/media/locale-editor-core.ts:145`, `packages/extension/CHANGELOG.md:213`

The delete flow starts with the message `check-usage`, and nothing in the webview sends it; the template has buttons for adding only. So the usage search, the confirmation dialog, `delete-confirmed`, performKeyDelete and removeKeyFromTree never run, and nothing sends `rename-key` either. The changelog still says that the editor finds every use of a key before it deletes it. Besides that, dom-reconciliation.ts, locale-serializer.ts, serializeToLocalesConfiguration, serializableToKeyTree, getKeyUsageDetails, the two format functions, createInitialLocaleState, updateTranslationValue and addKeyToTree have only tests as users, and keyExists has none. The report of 2026-12-30 listed part of this as F101, not checked; the legacy panels are gone since then, the rest is still there.

**Case:** Searched each name as text in the src and media folders of all packages, the docs and the esbuild config. `check-usage` occurs only in locale-message-handler.ts and types.ts; `rename-key` only there and in tests; the functions named above only in their own file and in __tests__. Fallow does not report them because tests import them. For a user: there is no way to delete or rename a key in the editor.

**Direction:** Decide whether the editor should delete and rename keys. If so, add the two controls to the selected key, so that the existing flow is used; if not, remove the flow. Remove the modules and functions that only tests use in both cases.

### F098: Changing one translation writes the whole locales file again with 2 spaces and without the newline at the end

- **Kind:** bug, low. **Checked by:** running it.
- **Where:** `packages/extension/src/extension/locale-editor/LocaleEditorProvider.ts:243`, `packages/extension/src/extension/locale-editor/LocaleEditorProvider.ts:248`, `packages/extension/src/extension/label-entry-creator.ts:290`, `packages/extension/src/extension/label-entry-creator.ts:293`

The locale editor replaces the complete document by JSON.stringify(config, null, 2). The quick fix that creates a missing key has the same code. The file's own indentation (tabs, four spaces), its blank lines and its final newline are lost at the first keystroke. In a repository this turns a change of one word into a diff of every line, and a formatter check fails on it. The report of 2026-12-30 named this under 'Did not fit'; it is unchanged.

**Case:** Tried in jsdom: a file with tabs and a final newline, `{\n\t"en-US": {\n\t\t"a": "x"\n\t}\n}\n`. Change `a` to `y` in the editor. The document becomes `{\n  "en-US": {\n    "a": "y"\n  }\n}`: every indented line has changed and the final newline is gone.

**Direction:** One shared function that writes a locales file with the indentation and the final newline of the text it replaces, used by the editor and the quick fix.

### F101: Choosing another engine and back before the next poll leaves the panel without timelines for good

- **Kind:** bug, low. **Checked by:** running it.
- **Where:** `packages/devtools/src/panel/session.ts:202`, `packages/devtools/src/panel/session.ts:206`, `packages/devtools/src/panel/session.ts:151`, `packages/devtools/src/panel/session.ts:127`

`chooseEngine` empties `timelines`, but does not reset `describedEngine`. The poll asks for a description only when the chosen engine is not the described one. When the user is back at the described engine before a poll ran, that condition stays false, so the timelines never come back. Without timelines the panel has no tracks, no routes and no Check button until another engine is chosen or the page is reloaded. This was F105 in the audit of 2026-12-30, listed there as not checked; it is still there.

**Case:** A page with two engines, with engine 2 chosen and described. Choose 1 and then 2 within one poll (100 ms plus the time of an evaluation; easy with the arrow keys in the select, or while the page is busy). After 20 more polls the status is `connected` and `timelines.length` is 0. Shown by test 'engines' in .audit/2027-01-01/repro/devtools/repro.spec.tsx.

**Direction:** Set `describedEngine` to null wherever `timelines` is emptied (`chooseEngine`, and the change of engine in `accept`), or do nothing when the chosen engine is the current one.

### F102: The seek check blames an older operation for a text that a later operation changed in an inner element without an id

- **Kind:** bug, low. **Checked by:** running it.
- **Where:** `packages/devtools/src/agent/element-history.ts:150`, `packages/devtools/src/agent/element-history.ts:361`, `packages/devtools/src/agent/seek-check.ts:88`, `packages/devtools/src/agent/dom-state.ts:36`, `packages/devtools/src/agent/check-timeline.ts:208`

The compared text of an element is its whole `textContent`, so a change in any element inside it counts. `lastWriters` looks only at the history of the element itself. When an operation filled the element and a later one changed an inner element without an id, the difference is reported on the outer element, with the first operation as its author. `withoutEchoes` does not help here, because it only knows inner elements that have an id. The rule of `lastWriters` is 'nothing for what is not known', but here it gives a wrong answer.

**Case:** `setElementContent` on `#box` with `<p>one <b>x</b></p>`, then `setElementText` on the `b` inside. `lastWriters(#box).get('text')` gives setElementContent, although setElementText made the text what it is. Shown by test 'writers' in .audit/2027-01-01/repro/devtools/repro.spec.tsx, output `INNER text writer of #box (setElementText wrote last): setElementContent`. In the seek check the value 'After playing' then links to the wrong operation.

**Direction:** For the key `text`, also take the text and content changes of the elements inside it and use the latest of all. This needs the same number per write as the finding about `lastWriters`.

### F103: The action details stay open with the action of another engine after the engine is changed

- **Kind:** bug, low. **Checked by:** running it.
- **Where:** `packages/devtools/src/panel/timeline-view.tsx:11`, `packages/devtools/src/panel/timeline-view.tsx:24`, `packages/devtools/src/panel/session.ts:202`

The chosen action is a whole `ActionDescription` in a signal of `TimelineView`. Nothing clears it when the engine changes, because the view stays mounted. The details then show an action that the timelines above it may not have. With two engines of the same bundle, whose action ids are the same, a bar of the new engine also looks selected. This was F106 in the audit of 2026-12-30, listed there as not checked; it is still there.

**Case:** A page with two engines: click the bar 'show title' of engine 1, then choose engine 2 in the toolbar. The details still say 'show title 0s to 4s', with the operations of engine 1. Shown by test 'engines' in .audit/2027-01-01/repro/devtools/repro.spec.tsx.

**Direction:** Keep the id of the action and of its engine instead of the object, and look the action up in `session.timelines`; no details when it is not there.

### F104: Times just below a full minute are shown as 1:60.00 and 60s, and the preview's own formatter has the same fault

- **Kind:** bug, low. **Checked by:** running it.
- **Where:** `packages/devtools/src/panel/layout.ts:51`, `packages/devtools/src/panel/layout.ts:54`, `packages/devtools/src/panel/layout.ts:59`, `packages/extension/media/preview-controls.ts:24`, `packages/extension/media/preview-controls.ts:29`

`formatPosition` chooses the minute first and rounds the seconds afterwards, so a rest of 59.995 or more becomes `60.00`. `formatShort` has the same fault, and also shows two useless decimals when a time has a rounding error of a sum (`seconds % 1`). `formatTime` in the preview is a second copy of the rule with one decimal, where the fault shows from 59.95. The clock of the panel and of the preview pass through these values in every presentation longer than a minute. This was F107 in the audit of 2026-12-30, listed there as not checked; it is still there.

**Case:** formatPosition(119.999) gives `1:60.00` instead of `2:00.00`; formatPosition(59.999) gives `60.00s`; formatShort(59.999) gives `60s`; formatShort(90.000000001) gives `1:30.00` instead of `1:30`. Run in test 'format' of .audit/2027-01-01/repro/devtools/repro.spec.tsx. For the preview, read and not run: formatTime(119.97) takes the same steps and gives `1:60.0`.

**Direction:** Round to the wanted number of digits first and split in minutes and seconds afterwards, in both packages (DevTools imports no other package, so each keeps its own function).

### F107: Completion and the agent docs do not know the HTML attributes `form` and `list`

- **Kind:** bug, low. **Checked by:** running it.
- **Where:** `scripts/generate-html-metadata.ts:125`, `scripts/generate-html-metadata.ts:130`, `packages/language/src/completion/html-elements.ts:57`

The generator leaves out the DOM properties `form` and `list`, because as properties they are read-only. As content attributes they are ordinary HTML: `list` ties an input to a datalist, `form` ties a control to a form elsewhere in the page. The generated table therefore has neither for any element. This is F111 of the 2026-12-30 report, which was listed there as not checked; it is there now.

**Case:** Run now (.audit/2027-01-01/repro/infra-web/d.ts): `getAttributeNameCompletions('input', '')` gives 64 names, with formaction, formenctype, formmethod, formnovalidate and formtarget, but neither `list` nor `form`. `button` gives 41 names without `form`. So an author who creates an input for a datalist is never offered `list`.

**Direction:** Take `form` and `list` out of the excluded properties and add them as string attributes for the elements that have them in HTML, then generate again.

### F108: Playground: a host module that only mentions require("…") in a comment or a text is refused

- **Kind:** bug, low. **Checked by:** running it.
- **Where:** `packages/playground/src/host-module.ts:26`, `packages/playground/src/host-module.ts:66`

The joiner finds the imports of a module with a regular expression over the converted code. The converter keeps comments and texts, so a `require("x")` in them counts as an import. The module is then refused because the playground does not have that package. The CLI and VS Code bundle with esbuild, which parses the code and accepts the same file.

**Case:** Run with the built worker (.audit/2027-01-01/repro/infra-web/c.ts): put `// was: const d3 = require("d3")` on top of examples/canvas-globe/host.ts. The compile answers `The playground does not have the package "d3": download the program to use it`, and the presentation does not change. A line `const help = 'use require("d3")';` does the same. Without the line the example compiles.

**Direction:** Take the imports from tokens instead of from text, or skip comments and quoted texts before the search. An unknown package could also become an error only when the running code really asks for it.

### F109: Playground: a change of the program is lost when a stylesheet is edited while its compile still runs

- **Kind:** bug, low. **Checked by:** reading the code.
- **Where:** `packages/playground/src/page/main.ts:199`, `packages/playground/src/page/main.ts:201`, `packages/playground/src/page/main.ts:268`

Each round of changes says whether only stylesheets changed, and the answer of a compile that was overtaken is dropped. When a round with a program change is overtaken by a round with only CSS, the second answer has the new program in it, but only its CSS is passed on with `setCss`. The frame then plays the old program with the new styles, and `maps` still has the old places for runtime errors. Nothing repairs this until the next edit of another kind of file. Found by reading; the lost state follows from lines 197 to 205.

**Case:** Change a text in main.eligian, wait 300 ms so that the compile starts, then type in styles.css while the worker is still busy. That needs a worker that is busy longer than the 300 ms pause, as on a phone or while the language server checks a large example in the same worker; a compile alone takes 35 to 200 ms on this machine. The first answer has `version !== latest` and is dropped. The second has `onlyCss` true and `isShown` true, so `screen.show` is never called and the new text does not appear.

**Direction:** Remember that an answer which was not shown had more than CSS in it, and show the whole program with the next answer.

### F110: The setup steps of CI are copied beside the shared action, and Dependabot only updates the copies

- **Kind:** duplication, low. **Checked by:** reading the code.
- **Where:** `.github/actions/setup/action.yml:11`, `.github/workflows/pages.yml:53`, `.github/workflows/publish.yml:47`, `.github/workflows/publish.yml:99`, `.github/workflows/publish-cli.yml:61`, `.github/workflows/publish-devtools.yml:76`, `.github/workflows/publish-devtools.yml:139`, `.github/workflows/publish-devtools.yml:192`, `.github/dependabot.yml:119`

The composite action sets up pnpm and Node and installs the packages. pages.yml, publish.yml and publish-cli.yml have the same three steps with the same settings written out, and other publish jobs have most of them. The copies already differ: the composite action pins actions/setup-node v7.1.0, all the workflows v7.2.0. The reason is that Dependabot's github-actions entry has only the directory `/`, which covers .github/workflows and not .github/actions/setup. This is F110 of the 2026-12-30 report, listed there as not checked; it is there now.

**Case:** `grep -rn setup-node@ .github` shows 949feb24 (v7.1.0) in .github/actions/setup/action.yml and 8fccf151 (v7.2.0) in the eight other places. So the pull request is tested with another version of the action than the one that builds and publishes, and a security fix of setup-node or pnpm/action-setup would never reach the jobs of ci.yml.

**Direction:** Use the composite action in the jobs that do the full install, and add `/.github/actions/setup` to the directories of the github-actions entry in dependabot.yml.

### F115: A navigation that fails drops starts that were waiting, so the action never appears

- **Kind:** bug, low. **Checked by:** running it.
- **Where:** `eligius:src/eligius-engine.ts:1437`, `eligius:src/eligius-engine.ts:1440`, `eligius:src/eligius-engine.ts:1864`, `eligius:src/eligius-engine.ts:1872`, `eligius:src/eligius-engine.ts:1501`

navigate() cancels at the call every start that waits for end operations, because the navigation would replace them by its own reconciliation. That reconciliation never comes when the new timeline cannot be prepared or the route cannot be reached. The documentation says that in the case of an unreachable route nothing changes, and a failed load is meant to leave the current timeline running. The timeline does run on, but without the action whose start was dropped. While a slow video loads the action is missing as well.

**Case:** Timeline A: `x` from 0 to 1 with an end operation of 400 ms, `y` from 1 to 20. At about 1.15 s, while x is ending, navigate to a route on a timeline whose source fails to load. The promise rejects, A plays on, and at 2.0 s `shown=[]`; without the navigation it is `shown=[y]`. Reproduced with .audit/2027-01-01/repro/eligius-engine/engine.mts (case 4).

**Direction:** Cancel the waiting starts only when the navigation begins to move the position (at seekStart or when the switch deactivates the old source); both places already do that.

### F116: The route history writes the wrong address on a page with a <base> element

- **Kind:** bug, low. **Checked by:** running it.
- **Where:** `eligius:src/adapters/route-history-adapter.ts:517`, `eligius:src/adapters/route-history-adapter.ts:519`

The adapter passes only the hash (`#/one`) to pushState and replaceState. A browser resolves that address against the base address of the document, not against the current address. With a <base href> in the host page, the path of the page changes too, so a reload or a shared link opens the wrong page. LanguagePreference does it right: it starts from location.href.

**Case:** A page http://localhost/talk.html with `<base href="http://localhost/assets/">` and an engine with routeHistory: true. At initialized the address becomes `http://localhost/assets/#/one` instead of `http://localhost/talk.html#/one`. Reproduced in jsdom with .audit/2027-01-01/repro/eligius-engine/video.mts (last line). A base on another origin gives a SecurityError, and the address is not updated at all.

**Direction:** Build the full address from location.href with the new hash, as LanguagePreference._writeAddress does, and pass that to the history calls.

### F124: E001 gets a cut-off JSON path when a key has a hyphen

- **Kind:** bug, low. **Checked by:** running it.
- **Where:** `eligius:src/lint/lint-configuration.ts:205`, `eligius:src/lint/lint-configuration.ts:212`, `eligius:src/configuration/configuration-resolver.ts:926`, `eligius:src/lint/rules.ts:150`

The linter reads the path of an E001 diagnostic back out of the text of the resolver's message. The resolver joins path parts with a plain dot, whatever the key is. The pattern in the linter only accepts identifiers after a dot, so the path ends at the first hyphen. The other rules write such a key as ['data-src'] through childPath, so the notations differ too.

**Case:** Run `.audit/2027-01-01/repro/eligius-config/v1.ts`: setElementAttributes with `attributes: {'data-src': 'template:nope'}` and `templates: []`. The diagnostic's path is `...operationData.attributes.data`, which does not exist in the configuration. With the key `src` the path is right. `config:a.b` under `data-src` gives the same wrong path.

**Direction:** Let the resolver build its placeholder paths with the same function as the lint rules, with brackets for keys that are not identifiers. Better still, put the path on the error, so the linter need not parse it from the message.

### F125: ConfigurationFactory.getConfiguration(callback) returns the state from before the change, and throws when the callback returns nothing

- **Kind:** bug, low. **Checked by:** running it.
- **Where:** `eligius:src/configuration/api/configuration-factory.ts:342`, `eligius:src/configuration/api/action-creator-factory.ts:171`, `eligius:src/configuration/api/action-editor.ts:65`, `eligius:src/configuration/api/action-editor.ts:468`

The documentation says the method returns a copy of the current state and that the callback can return a changed version. The copy is made before the callback runs and is returned as it is, so a callback that returns a new object changes the factory but not the result. A callback without a return value makes syncInPlace throw a raw TypeError. The three sibling methods of the action and operation editors accept a callback that returns nothing.

**Case:** Run `.audit/2027-01-01/repro/eligius-config/v1.ts`: with containerSelector '#old', `factory.getConfiguration(c => ({...c, containerSelector: '#new'}))` returns '#old' while the factory now holds '#new'. `getConfiguration(c => { c.containerSelector = '#m' })` from JavaScript throws `TypeError: Cannot convert undefined or null to object`.

**Direction:** Skip the update when the callback returns nothing, as the sibling methods do, and return a copy that is made after the update.

### F126: A null entry in a list of the configuration gives a raw TypeError without a path

- **Kind:** bug, low. **Checked by:** running it.
- **Where:** `eligius:src/configuration/configuration-resolver.ts:614`, `eligius:src/configuration/configuration-resolver.ts:521`, `eligius:src/configuration/configuration-resolver.ts:114`

The resolver promises errors that name the JSON path. It checks that lists are arrays, but not that the entries are objects. A null entry in `timelines`, `actions` or `startOperations` is destructured or read at once. The linter then reports E001 with an empty path, so the user does not learn which entry is wrong.

**Case:** Run `.audit/2027-01-01/repro/eligius-config/v1.ts`: lintConfiguration with `startOperations: [null]` gives E001 at path '' with `Cannot destructure property 'systemName' of 'operationConfig' as it is null.` With `timelines: [null]` the message is `Cannot read properties of null (reading 'timelineActions')`, and with `actions: [null]` it is `(reading 'id')`.

**Direction:** Check that each entry of these lists is an object before it is read, and throw the usual `Invalid configuration at <path>` error.

### F127: The metadata generators for operations and controllers are two copies of one generator

- **Kind:** duplication, low. **Checked by:** reading the code.
- **Where:** `eligius:src/tools/code-generator/metadata-generator.ts:109`, `eligius:src/tools/code-generator/metadata-generator.ts:214`, `eligius:src/tools/code-generator/metadata-generator.ts:253`, `eligius:src/tools/code-generator/metadata-generator.ts:264`, `eligius:src/tools/code-generator/ctrls-metadata-generator.ts:108`, `eligius:src/tools/code-generator/ctrls-metadata-generator.ts:197`, `eligius:src/tools/code-generator/ctrls-metadata-generator.ts:236`, `eligius:src/tools/code-generator/ctrls-metadata-generator.ts:245`

The two scripts of about 300 lines each share their frame: writing the source file, collecting dependent, input and output properties, writing the index file, and the main loop with failed files. A diff shows more than 100 identical lines. They already differ in rules that are not about operations or controllers: only the operation version writes `erased`, and only it strips generics from the type name. A helper file, shared.ts, already exists for both.

**Case:** An `@erased` tag on a property of a controller's data type is dropped without a message, while the same tag on an operation ends up in the metadata. A fix in the index file or the property output of one script has to be made by hand in the other.

**Direction:** Move the source file frame, the property functions, the index writer and the main loop to shared.ts. Leave only the finding of the data type and the naming in each script.

### F128: htmlTagNames is used nowhere, and the list is wrong

- **Kind:** dead-code, low. **Checked by:** reading the code.
- **Where:** `eligius:src/tools/schema-tools/html-tag-names.ts:1`, `eligius:src/tools/schema-tools/html-tag-names.ts:40`

The file exports a list of HTML tag names that nothing imports. The list has the entry 'h1,' with a comma in it, and h2 to h6 are missing. Whoever starts to use it gets wrong results.

**Case:** Searched for `htmlTagNames` and `html-tag-names` in all .ts, .js, .mjs, .json and .md files of Eligius (without node_modules and dist), and in the packages' src, scripts and tools of Eligian. Only the definition and two texts under specs/ match. No package.json script names the file.

**Direction:** Delete the file.

### F130: The event action rules in LANGUAGE_SPEC and one curriculum page do not match the validator

- **Kind:** docs, low. **Checked by:** running it.
- **Where:** `LANGUAGE_SPEC.md:110`, `LANGUAGE_SPEC.md:1778`, `LANGUAGE_SPEC.md:1903`, `LANGUAGE_SPEC.md:1926`, `LANGUAGE_SPEC.md:1949`, `LANGUAGE_SPEC.md:2090`, `LANGUAGE_SPEC.md:2093`, `LANGUAGE_SPEC.md:2094`, `LANGUAGE_SPEC.md:2108`, `LANGUAGE_SPEC.md:2122`, `LANGUAGE_SPEC.md:2163`, `LANGUAGE_SPEC.md:2174`, `LANGUAGE_SPEC.md:2200`, `LANGUAGE_SPEC.md:2202`, `packages/cli/src/mcp/knowledge/curriculum/map-events-and-interactions.md:100`, `packages/language/src/validators/event-action-validator.ts:124`

The specification says every name outside the 34 Eligius events is a compile error, but an event that the program broadcasts itself is accepted, and an unknown name is only a warning when a host module may broadcast it. map-events-and-interactions.md has the same wrong rule, against map-event-actions.md. The installed Eligius 4.14 has 38 events; captions-change, captions-state-request, captions-toggle-request and message are missing. The specification also promises a warning when a handler has fewer parameters than the event, and says any warning blocks compilation; neither is true, and the quoted text for an empty name differs from the code. Section 5.11 names a function and a file that do not exist. This is F136 of the 2026-12-30 audit, which was left under 'Not checked'; it is still there.

**Case:** A program with `on event "my-own" action own() [ ... ]` and `broadcastEvent([1], "my-own")` gets no event diagnostic from `eligian check`. The 'Argument Count Mismatch' example (timeline-seek with two parameters) gives no warning. `eligian h.eligian -o h.json` on a program with four warnings prints 'Compiled' and exits 0. An agent or author who follows the documents avoids events of their own, or looks for an error that never comes.

**Direction:** Rewrite sections 5.1, 5.5, 5.6, 5.10 and 5.11 and the curriculum paragraph from the validator. Point to the generated event list, or check the count with a spec, so that an Eligius upgrade cannot leave it behind.

### F131: The docs promise inference of parameter types and a type `unknown`; neither works

- **Kind:** docs, low. **Checked by:** running it.
- **Where:** `README.md:90`, `README.md:198`, `README.md:361`, `README.md:630`, `README.md:674`, `README.md:683`, `AGENTS.md:128`, `packages/cli/src/mcp/knowledge/curriculum/what-is-eligian.md:86`, `LANGUAGE_SPEC.md:3973`

README says the compiler infers the types of action parameters from the operations that use them. AGENTS.md and what-is-eligian.md say the same and list `unknown` as a type to write. LANGUAGE_SPEC section 9.4 says a parameter without an annotation is not validated and calls inference a future feature, and that is what the code does. The grammar accepts only string, number, boolean, object and array. This is F137 of the 2026-12-30 audit, which was left under 'Not checked'; it is still there.

**Case:** `action f(selector) [ selectElement(selector) ]` with `at 0s..2s f(42)` gives 0 errors and 0 warnings in `eligian check`, where README says 'Infers selector: string'. `action f(x: unknown) [ log(x) ]` is a syntax error: Expected 'string', 'number', 'boolean', 'object' or 'array' here, but found 'unknown'.

**Direction:** Say everywhere that parameters without an annotation are not checked, and leave `unknown` out of the types an author can write.

### F132: LANGUAGE_SPEC has examples that do not parse and lists controllers that do not exist

- **Kind:** docs, low. **Checked by:** running it.
- **Where:** `LANGUAGE_SPEC.md:827`, `LANGUAGE_SPEC.md:837`, `LANGUAGE_SPEC.md:860`, `LANGUAGE_SPEC.md:876`, `LANGUAGE_SPEC.md:923`, `LANGUAGE_SPEC.md:980`, `LANGUAGE_SPEC.md:2217`, `LANGUAGE_SPEC.md:2249`, `LANGUAGE_SPEC.md:2252`, `LANGUAGE_SPEC.md:2253`, `LANGUAGE_SPEC.md:2255`, `LANGUAGE_SPEC.md:2256`

Every program example of the library import section declares `timeline "Demo" at 0s {`, without the required container and provider. Most of them also write `at 0s fadeIn(...)` without an end or a `for`. The label completion example of section 5.12 puts an operation with a block directly in a timeline. The same section lists VideoController, AudioController and CarouselController and a total of 18; Eligius has 16 controllers and none of those three, as section 8.1.1 says correctly. This is F135 of the 2026-12-30 audit, which was left under 'Not checked'; it is still there.

**Case:** Copy the example of section 3.3.1 and run `eligian check`: Expected 'in' here, but found 'at' (syntax-error) and timeline-provider-invalid. `at 0s fadeIn("#box")` in a correct timeline gives: Expected '..' or 'for' here, but found 'fadeIn'. `at 0s selectElement("#title") { ... }` gives a syntax error and operation-in-timeline-event.

**Direction:** Rewrite these examples and the controller list. A spec that parses the complete example programs of LANGUAGE_SPEC, as the curriculum probes already are, would keep them right.

### F133: Curriculum pages for agents contradict the tools on smoke, selectors and libraries

- **Kind:** docs, low. **Checked by:** running it.
- **Where:** `packages/cli/src/mcp/knowledge/curriculum/assets-and-host-modules.md:51`, `packages/cli/src/mcp/knowledge/curriculum/runtime-state-pitfalls.md:38`, `packages/cli/src/mcp/knowledge/curriculum/what-is-eligian.md:71`, `packages/cli/src/mcp/knowledge/curriculum/project-layout.md:63`, `packages/cli/src/mcp/knowledge/curriculum/not-eligian.md:34`, `packages/cli/src/mcp/knowledge/curriculum/map-imports-and-assets.md:48`, `packages/cli/src/mcp/knowledge/curriculum/diagnostics/library_invalid_content.md:5`, `LANGUAGE_SPEC.md:412`, `LANGUAGE_SPEC.md:426`, `LANGUAGE_SPEC.md:4557`

assets-and-host-modules.md says smoke skips media timelines; smoke plays them on a media clock, as verification-ladder.md says. runtime-state-pitfalls.md says a selector that is only in the CSS is not caught by default and that `--selector-not-in-layout` is opt-in, and LANGUAGE_SPEC gives `off` as the default; the default of `eligian check` is `ids`, only the editor setting is off. Five pages say a library holds only actions, although it can also declare messages, which is the pattern map-messages.md recommends. The library grammar in LANGUAGE_SPEC section 3.1.2 leaves out library imports, which Appendix A has.

**Case:** `eligian smoke --strict` on a `using video` timeline whose file does not exist reports '2 positions' and a selector miss, so it was played. `eligian check` without options on a selector that is in the CSS but not in the layout warns selector_not_in_layout. `eligian check` on a library with an `import { a }` line, a `message vote(answer: string)` and an action gives 0 errors. An agent that reads not-eligian.md puts the messages in the program, where a second program cannot import them.

**Direction:** Correct these sentences; name both defaults of the selector check, and say 'library imports, actions and messages' everywhere.

### F134: AGENTS.md, README, the package READMEs and LANGUAGE_SPEC name moved files, old versions and incomplete lists

- **Kind:** docs, low. **Checked by:** reading the code.
- **Where:** `AGENTS.md:32`, `AGENTS.md:46`, `AGENTS.md:113`, `AGENTS.md:159`, `README.md:129`, `README.md:332`, `packages/language/README.md:212`, `packages/cli/README.md:604`, `LANGUAGE_SPEC.md:4210`, `LANGUAGE_SPEC.md:4627`, `LANGUAGE_SPEC.md:4628`, `LANGUAGE_SPEC.md:4629`, `LANGUAGE_SPEC.md:4644`

AGENTS.md puts the message relay in `dev/message-relay.ts` (it is in packages/shared-utils/src) and gsap-not-installed in `check/review.ts` (it is packages/language/src/analysis/review.ts), gives Biome 2.5 (2.6.12 is installed), and lists nine of the twelve MCP tools (look, inspect and verify are missing). README says five packages (there are six: playground is missing) and its command hint leaves out project and present. The README of the language package gives Eligius 4.9 (4.14.0 is installed). The README of the CLI leaves `from` out of the `message` step of a smoke scenario, although the scenario code accepts it. LANGUAGE_SPEC names the command `Eligian: Open Preview` (it is `Eligian: Preview Timeline`), puts three CSS checks in eligian-validator.ts (they are in validators/), and cites operation-transformer.ts:132-145 for a rule that is not at those lines.

**Case:** Search the command palette of VS Code for 'Eligian: Open Preview': no result. Open packages/cli/src/dev/message-relay.ts or packages/cli/src/check/review.ts, as AGENTS.md says: neither file exists. An author who wants to test one vote per phone finds no way to give a sender in the scenario table of the CLI README.

**Direction:** Correct these places. Leave versions and line numbers out of the prose where package.json or a symbol name already says it.

### F139: The check whether a scroll container scrolls asks every name in the selector, not the element it ends at, so it stays silent for a container that cannot scroll

- **Kind:** duplication, low. **Checked by:** running it.
- **Where:** `packages/language/src/validators/timeline-validator.ts:541`, `packages/language/src/css/css-parser.ts:334`, `packages/language/src/a11y/markup.ts:38`, `packages/language/src/css/selector-parser.ts:111`

The stylesheet side records a rule with overflow only for the last compound of its selector, which is the element the rule is for. The timeline side takes all classes and ids of the container's selector from parseSelector and is satisfied when one of them scrolls, also when that is a parent. The accessibility check has a third version of 'the last compound of a selector'. Two halves of one comparison use different rules.

**Case:** Run, in .audit/2027-01-01/repro/dup-lang/c: the layout has `<div id="page" style="overflow:auto"><div class="box">` and the stylesheet `.box { overflow: hidden }`. `timeline "T" in "#app" using scroll "#page .box" duration 5s` passes `eligian check` without scroll_container_not_scrollable, although .box does not scroll and the timeline never moves.

**Direction:** Put 'the subject of a selector' in css/selector-parser.ts and use it in css-parser.ts, in checkScrollContainer and in a11y/markup.ts.

### F141: The compiler and the editor each walk a timeline to compute its times

- **Kind:** duplication, low. **Checked by:** reading the code.
- **Where:** `packages/language/src/compiler/transformers/timeline-transformer.ts:94`, `packages/language/src/compiler/transformers/timeline-transformer.ts:674`, `packages/language/src/compiler/transformers/time-resolver.ts:103`, `packages/language/src/compiler/transformers/time-resolver.ts:214`

buildTimelineConfig and the transformers it calls decide which event is the base of relative times, what an open range leaves alone, which labels and marks exist and what counts for the duration. resolveTimelineTimes makes the same decisions again for the validators, outline, code lenses, hover, routes and timeline view. They share the evaluator and the functions for spans since the last audit, but the order and the rules between events are written twice. I found no input on which they disagree today.

**Case:** Read, not run: a new rule, such as another base after a stagger or a new kind of event, that is only added to one of them makes the outline, the route times and the check for late events show other times than the compiled config plays. Routes in the config come from the resolver and events from the compiler, so one config could even hold both.

**Direction:** Let the compiler take its spans, labels and duration from resolveTimelineTimes, and only evaluate a time itself to find the reason when one is not resolved.

### F145: render, look and a11y each set up the same browser session by hand

- **Kind:** duplication, low. **Checked by:** reading the code.
- **Where:** `packages/cli/src/render/render.ts:96`, `packages/cli/src/render/render.ts:187`, `packages/cli/src/render/look.ts:75`, `packages/cli/src/render/look.ts:110`, `packages/cli/src/render/a11y.ts:269`

The three commands repeat the same steps: abort check, undo stack, temporary directory, bundle, choice of timeline and language, static server, browser, reporter, opening the page, starting the engine, and cleaning up in reverse order. That is about 35 to 45 lines in each, about 110 in total. render and look also have the same loop that waits until the browser shows the page, with its own copy of the 30 s limit. The helpers are shared already, the order and the clean-up are not.

**Case:** A change of the session has to be made three times: a new choice such as another option for the language, a limit on starting the browser, or another order of cleaning up. The order differs already: render and look start the server before the browser, a11y the browser before the server.

**Direction:** One function `withPresentation(entry, options, use)` that makes and cleans up the session and gives the bundle, the chosen language, the browser, the site and the reporter. Put the wait for the first picture beside it, with the test for the cover colour as a parameter.

### F146: The list of what a host module can register, and the code that picks it from the exports, is written out in five places

- **Kind:** duplication, low. **Checked by:** reading the code.
- **Where:** `packages/cli/src/dev/host-module.ts:92`, `packages/extension/media/host-registrations.ts:45`, `packages/extension/media/host-registrations.ts:114`, `packages/extension/src/extension/preview/PreviewPanel.ts:760`, `packages/cli/src/bundler/runtime-bundler.ts:129`, `packages/cli/src/smoke/smoke-runner.ts:557`

registrationsOf (smoke) and hostRegistrations (preview, playground) are the same code: pick the declared operations, controllers, functions, renderers and choreographies, note the missing ones as `kind.name`, and check that `setup` is a function. The bundle generates a third version as text. The preview's payload and its stand-ins list the five kinds again. Together it is about 100 lines that follow one concept.

**Case:** Renderers and choreographies were each added later, in all of these places. When Eligius gets another kind of resource and one place is forgotten, the program works in the bundle and its name is unknown in smoke or in the preview. Nothing in the types catches it, because every place lists the kinds itself.

**Direction:** One module without Node or VS Code imports (in shared-utils) with the list of kinds and the function that picks and reports. Smoke and the preview import it; the payload, the stand-ins and the generated entry go over the same list.

### F147: eligian_smoke and eligian_look each have their own code to run the CLI as a child process

- **Kind:** duplication, low. **Checked by:** reading the code.
- **Where:** `packages/cli/src/mcp/tools/smoke.ts:326`, `packages/cli/src/mcp/tools/smoke.ts:284`, `packages/cli/src/mcp/tools/look.ts:146`

spawnSmoke and spawnWithBrowser have the same lifecycle: start node with the CLI, collect both streams, pass stderr on with a prefix, stop after a timeout, turn a start error into a tool error, clear the timer on every way out, and kill and wait when the call is interrupted. Only the handling of stdout (lines or one text) and the environment differ. It is about 90 lines in two places.

**Case:** The subtle parts are in both: what happens after a timeout, and no process left behind after an interruption. A repair in one, for example for a child that ignores the kill signal or for its own child processes on Windows, leaves the other as it was. eligian_verify uses both at once, so it would then behave differently per step.

**Direction:** One `runCli(args, { cwd, env, timeoutMs, onSpawn, onLine? })` in the mcp directory that gives exit code, timedOut, stdout and stderr. smoke reads its lines through the callback, look and a11y use the text.

### F148: dev, present and render each resolve a request to a file below their directory in their own way

- **Kind:** duplication, low. **Checked by:** running it.
- **Where:** `packages/cli/src/dev/dev-server.ts:479`, `packages/cli/src/render/render.ts:275`, `packages/cli/src/present/present-server.ts:266`, `packages/cli/src/present/present-server.ts:389`

Decoding the path, adding index.html and refusing what lies outside the directory is a security rule, and it is written three times with three tests: a prefix with separator (dev), path.relative that starts with '..' (render), and a prefix plus a test for a NUL byte (present). serveFile, listen and readBody are shared already; this step is not. The copies already answer differently.

**Case:** By reading: a request for `/%E0` gets 400 from render and present, and 500 with the text of the exception from dev, whose decodeURIComponent is not guarded. render also answers 403 for a file whose own name starts with two dots, which the two others serve (present only under assets/). A hole found in one test would have to be closed in three places.

**Direction:** One `fileBelow(directory, requestUrl)` beside serveFile, that gives the file or the status to answer. present keeps its allow-list on top of it.

### F149: Which operations need GSAP is listed five times, and two of the lists differ

- **Kind:** duplication, low. **Checked by:** reading the code.
- **Where:** `packages/language/src/analysis/review.ts:650`, `packages/language/src/compiler/transformers/gsap-init.ts:13`, `packages/extension/src/extension/preview/PreviewPanel.ts:61`, `packages/extension/src/extension/preview/PreviewPanel.ts:64`, `packages/playground/src/page/gsap.ts:36`, `packages/cli/src/smoke/smoke-runner.ts:554`

The review, the preview and the playground each have the list tween, loadGsap, runChoreography, and the last two also their own search through the compiled config. The compiler has the two without loadGsap, which is right there, because it adds loadGsap itself. Smoke has a related regular expression for the operations that follow the motion option (animate, tween, runChoreography).

**Case:** When Eligius gets another GSAP operation: if the preview's list is not extended, the preview does not bundle the project's GSAP and the operation fails only there; if the list of gsap-init.ts is forgotten, no init-gsap action is made; if the one of the review is forgotten, gsap-not-installed stays silent; if the one of smoke is forgotten, the run with reduced motion is left out.

**Direction:** Export one list and one `usesGsap(config)` over operationLists from the language package, in a module without Node imports so that the playground page can use it. Better still: let the metadata of Eligius say which operations need GSAP and which follow motion, and read it from the generated registry.

### F154: Did-you-mean suggestions follow one rule in Eligius and several in Eligian, which give unrelated names for short typos and none for long ones

- **Kind:** duplication, low. **Checked by:** running it.
- **Where:** `packages/language/src/compiler/utils/string-similarity.ts:24`, `packages/language/src/css/levenshtein.ts:20`, `packages/language/src/css/levenshtein.ts:93`, `packages/language/src/lsp/timeline-symbols.ts:202`, `packages/language/src/utils/dom-events.ts:63`, `packages/language/src/validators/operation-call/action-resolution.ts:39`, `packages/language/src/validators/route-references.ts:124`, `eligius:src/util/find-closest-names.ts:12`

Eligius allows max(2, a third of the length) edits and ignores case. Eligian has a fixed 3 without case (routes, parameter targets), a fixed 2 with case (events, classes, DOM events), the rule of Eligius but with case (timelines), and 1, 2 or 3 by length (calls). So the same typo gets a hint from the engine and none from the checker, or the other way round. This is F161 of the 2026-12-30 report, listed there as not checked; it is still open.

**Case:** Run in this session: routes `end` and `map`, and `navigateToRoute("faq")`. `eligian check` says "Unknown route 'faq'. Did you mean: 'map', 'end'?"; the rule of Eligius allows 2 edits here and leaves out `end`, which shares no letter with `faq`. And `on event "timeline-playtoggle-req"` gets no suggestion, although `timeline-playtoggle-request` is 4 edits away and the rule of Eligius allows 7.

**Direction:** Export findClosestNames from a DOM-free entry of Eligius and use it for all names, with one stricter limit for names of three letters or fewer.

### F155: The table of operation fields in which the engine resolves property chains is copied by hand, and no test compares the copies

- **Kind:** duplication, low. **Checked by:** reading the code.
- **Where:** `packages/language/src/compiler/transformers/runtime-values.ts:102`, `packages/language/src/compiler/transformers/runtime-values.ts:124`, `eligius:src/lint/resolving-fields.ts:11`

Eligius keeps a table of the operations that resolve `$operationdata`, `$scope` and `$globaldata` chains in some of their fields themselves. Eligian's SELF_RESOLVED is a copy, and the compiler decides with it whether it has to resolve a chain before the operation. Both agree for 4.14.0. Eligius tests its table against its operations; for the copy I found only a comment, no spec in packages/language that compares it. This is F159 of the 2026-12-30 report, listed there as not checked; it is still open.

**Case:** Eligius lets an operation resolve one more field, or stops resolving one, and updates its own table. Eligian keeps compiling for the old behaviour: in the second case the operation receives the text `$operationdata.name` instead of its value, and no check or test of Eligian reports it on the upgrade.

**Direction:** Export RESOLVING_FIELDS from `eligius/metadata` and derive SELF_RESOLVED from it, with the deliberate extra entries (setData, setOperationData, when, otherwise) in Eligian.

### F156: The key names and the shortcut parser of KeyboardController are written again in Eligian

- **Kind:** duplication, low. **Checked by:** reading the code.
- **Where:** `packages/language/src/utils/key-names.ts:14`, `packages/language/src/utils/key-names.ts:67`, `packages/language/src/utils/key-names.ts:100`, `packages/language/src/utils/key-names.ts:116`, `eligius:src/util/keyboard-input-registry.ts:17`, `eligius:src/util/keyboard-input-registry.ts:85`

`on key` checks its text with a copy of the key list of hotkeys-js, its modifiers and the way Eligius splits shortcuts. Eligius has the same check in findInvalidKeyName and reads the names from hotkeys-js itself. I compared the lists with the installed hotkeys-js 4.1.5: only `+` is missing, which neither parser can reach, so they agree now. This is F160 of the 2026-12-30 report, listed there as not checked; it is still open.

**Case:** Eligius upgrades hotkeys-js to a version with a further key name. The engine then accepts it, and `eligian check` reports an unknown key for a program that works. If a name is removed, the check passes and the controller fails when it starts.

**Direction:** Export the list of valid key names and findInvalidKeyName from a DOM-free entry of Eligius; Eligian keeps only the descriptions for completion.

### F157: Whether a text is a runtime property chain is tested in five places in Eligian with two rules, and three differ from the engine on upper case

- **Kind:** duplication, low. **Checked by:** reading the code.
- **Where:** `packages/language/src/compiler/config-files.ts:51`, `packages/language/src/a11y/program-effects.ts:21`, `packages/language/src/analysis/review.ts:71`, `packages/language/src/compiler/transformers/runtime-values.ts:124`, `packages/language/src/validators/operation-call/set-data-validator.ts:18`, `eligius:src/operation/helper/chain-cache.ts:216`

The engine reads the prefixes `$operationdata.`, `$globaldata.` and `$scope.` without regard to case. The compiler's CHAIN_PREFIXES and the setData validator do the same. The file list, the accessibility check and the review each have the same regular expression, which does regard case and matches anywhere in the text. So a chain in another case is a value to the compiler and a literal to these three.

**Case:** An operation argument written by hand as `"$OperationData.picture"` is resolved by the engine, but config-files.ts:51 takes it for the address of a file with that name. The other way round, a literal file name that contains `$scope.` in the middle is taken for a computed value. Derived from reading the code, not run; a new prefix in Eligius would need all five changed.

**Direction:** Export the prefix test from `eligius/metadata` and use that one function in all five places.

### F167: Several tests cannot fail for what their names say

- **Kind:** bug, low. **Checked by:** running it.
- **Where:** `packages/language/src/__tests__/controller-hover.spec.ts:224`, `packages/language/src/__tests__/controller-hover.spec.ts:261`, `packages/language/src/__tests__/controller-hover.spec.ts:296`, `packages/language/src/__tests__/error-type-checking.spec.ts:470`, `packages/language/src/__tests__/error-type-checking.spec.ts:495`, `packages/language/src/__tests__/error-type-checking.spec.ts:513`, `packages/language/src/__tests__/no-duplicate-definitions.spec.ts:24`, `packages/language/src/__tests__/no-duplicate-definitions.spec.ts:35`, `packages/language/src/__tests__/validation.spec.ts:1512`, `packages/language/src/__tests__/validation.spec.ts:1558`, `packages/language/src/__tests__/hover-provider.spec.ts:273`, `packages/language/src/compiler/__tests__/type-checker.spec.ts:113`

The tests 'No hover if label ID invalid' and 'No hover if no labels imported' accept any hover that does not contain `translations`, but the real text is `**Translations:**` with a capital, so a wrong hover passes. The parameter hover test checks only that a hover, if there is one, is not empty. In error-type-checking.spec.ts three narrowing tests have every expect inside nested ifs. The test for several definitions of AssetError in no-duplicate-definitions.spec.ts only asks for more than zero. Two tests in validation.spec.ts have an empty body and count as passed; type-checker.spec.ts has eight empty skipped ones, and hover-provider.spec.ts:273 is skipped with syntax that does not exist.

**Case:** With `MUT=label vitest run --config .audit/2027-01-01/repro/tests/mut.config.mts controller-hover`, every label, also `invalid.label` and `any.label`, gets a hover with 'Translations: 7'; both 'No hover' tests still pass. With `MUT=guards`, where `isEligianError` always returns false, the three 'narrows type' tests still pass (type-guards.spec.ts does catch that one).

**Direction:** Assert that the hover is undefined in the two label tests and say what the parameter hover must contain. Put the guards themselves in an expect, expect exactly one definition, and delete the empty and outdated tests.

### F168: Language specs define their own parse, validate and codeOf helpers next to the shared ones

- **Kind:** duplication, low. **Checked by:** reading the code.
- **Where:** `packages/language/src/__tests__/test-helpers.ts:90`, `packages/language/src/utils/diagnostic-record.ts:16`, `packages/language/src/__tests__/integration/constant-folding.spec.ts:26`, `packages/language/src/__tests__/integration/unified-action-syntax.spec.ts:25`, `packages/language/src/compiler/__tests__/action-scoped-constants.spec.ts:27`, `packages/language/src/compiler/__tests__/transformer.spec.ts:22`, `packages/language/src/compiler/__tests__/navigate.spec.ts:51`, `packages/language/src/compiler/__tests__/operator-folding-audit.spec.ts:40`, `packages/language/src/compiler/__tests__/unary-negation.spec.ts:27`, `packages/language/src/compiler/__tests__/library-compilation.spec.ts:67`, `packages/language/src/compiler/__tests__/library-merging.spec.ts:81`, `packages/language/src/__tests__/typir-constant-validation.spec.ts:23`, `packages/language/src/__tests__/typir-control-flow.spec.ts:22`, `packages/language/src/__tests__/typir-event-validation.spec.ts:27`, `packages/language/src/__tests__/typir-timeline-config.spec.ts:24`, `packages/language/src/type-system-typir/validation/__tests__/control-flow-validation.spec.ts:23`, `packages/language/src/type-system-typir/validation/__tests__/import-validation.spec.ts:24`, `packages/language/src/__tests__/did-you-mean-data.spec.ts:27`, `packages/language/src/dataflow/__tests__/operation-dataflow.spec.ts:31`, `packages/language/src/__tests__/shader-imports.spec.ts:40`, `packages/language/src/__tests__/shader-imports-assets.spec.ts:26`, `packages/language/src/__tests__/route-declaration.spec.ts:202`, `packages/language/src/__tests__/route-declaration.spec.ts:306`, `packages/language/src/__tests__/route-validation.spec.ts:30`, `packages/language/src/__tests__/route-navigation-reruns.spec.ts:206`, `packages/language/src/__tests__/host-renderers.spec.ts:52`, `packages/language/src/__tests__/host-renderers-library.spec.ts:25`, `packages/language/src/__tests__/host-choreographies.spec.ts:21`, `packages/language/src/__tests__/canvas-controller-placement.spec.ts:35`, `packages/language/src/__tests__/action-event-validators-low.spec.ts:20`, `packages/language/src/compiler/__tests__/interactions.spec.ts:154`

`parseDSL`, which parses and throws on a syntax error, is written out in nine specs, seven times with the same lines. Six specs write their own `parseAndValidate`, although the test context has one; four of these already use that context. `codeOf`, the code of a diagnostic, is defined fourteen times in specs, while the product code has it in utils/diagnostic-record.ts. Together this is well over 200 lines. The parse part was F174 in the previous report, listed there as not checked.

**Case:** The copies of codeOf disagree: for a diagnostic with `code: 'a'` and `data.code: 'b'`, did-you-mean-data.spec.ts says 'b' and the others and the product say 'a'. No diagnostic with two different codes was found today. When the place of the code changes, as it did from data.code to code, every copy has to follow.

**Direction:** Add `parseOrThrow` to the test context, use its `parseAndValidate`, and import `codeOf` from utils/diagnostic-record.ts in the specs.

### F169: Four LANGUAGE_SPEC specs each have their own Markdown reader, with two rules for where a section ends

- **Kind:** duplication, low. **Checked by:** reading the code.
- **Where:** `packages/language/src/__tests__/language-spec-canvas.spec.ts:16`, `packages/language/src/__tests__/language-spec-canvas.spec.ts:28`, `packages/language/src/__tests__/language-spec-canvas.spec.ts:57`, `packages/language/src/__tests__/language-spec-canvas.spec.ts:76`, `packages/language/src/__tests__/language-spec-canvas.spec.ts:85`, `packages/language/src/__tests__/language-spec-canvas-blocks.spec.ts:20`, `packages/language/src/__tests__/language-spec-canvas-blocks.spec.ts:27`, `packages/language/src/__tests__/language-spec-canvas-blocks.spec.ts:39`, `packages/language/src/__tests__/language-spec-canvas-blocks.spec.ts:56`, `packages/language/src/__tests__/language-spec-routes.spec.ts:13`, `packages/language/src/__tests__/language-spec-routes.spec.ts:25`, `packages/language/src/__tests__/language-spec-routes.spec.ts:54`, `packages/language/src/__tests__/language-spec-routes.spec.ts:73`, `packages/language/src/__tests__/language-spec-routes-blocks.spec.ts:18`, `packages/language/src/__tests__/language-spec-routes-blocks.spec.ts:28`, `packages/language/src/__tests__/language-spec-routes-blocks.spec.ts:39`

Loading LANGUAGE_SPEC.md, finding a section and reading its code blocks is written four times, about 180 lines in total; canvas and routes are the same for 60 lines. Three copies of `sectionOf` know that a line inside a code block is not a heading, the one in language-spec-canvas-blocks.spec.ts does not. There are also three ways to read the code blocks. This was F175 in the previous report, listed there as not checked.

**Case:** Add a shell block with a comment line `# install` before the program of section 8.1.2: language-spec-canvas-blocks.spec.ts ends the section there and no longer finds the program, while language-spec-canvas.spec.ts still reads it all. In 3.2.2, 3.2.5, 3.2.6 or 8.1.3 a program after such a line would silently no longer be checked. None of these sections has such a line today (checked with a script).

**Direction:** One helper file with the text of the specification, `sectionOf`, `fencesOf`, `paragraphOf` and `isProgram`, with the rule that respects code blocks; the four specs import it.

## Refuted

### The roles of action parameters are computed again for every argument at every level: validation time grows exponentially with nested actions

- **Status:** Refuted
- **Reason:** The growth is real in the synthetic script (268 ms at depth 3, 2871 ms at depth 4), but no realistic program comes near it: the deepest action nesting in examples/ is 2, and all role computations take 4 ms of a 346 ms update in eligian-tour and 0.9 ms in quiz (F023/tour.ts). Below the threshold for a performance finding.

### invalid-pinned-label-anchor refuses points made of constants and arithmetic that the compiler folds to numbers

- **Status:** Refuted
- **Reason:** The behaviour is real but it was decided: specs/060-canvas-rendering phase 1 spec.md FR-007 (decided 2026-12-20, Q5) says that only a const whose value is a number literal, optionally negated, is accepted, that any other value 'or an expression' is one error, and that anything else in the array is an error.

## Coverage

Agents without a result: none.

Files not read:

- lang-core: packages/language/vitest.config.ts (only the first 40 lines)
- lang-core: packages/language/tsconfig.json, tsconfig.src.json, tsconfig.test.json
- lang-types: packages/language/src/errors/compiler-errors.ts (only the list of exports)
- lang-types: packages/language/src/errors/asset-errors.ts (only the list of exports)
- lang-utils: packages/language/src/compiler/operations/types.ts lines 1-99 (type declarations)
- lang-utils: packages/language/src/compiler/operations/validation/errors.ts (error types)
- lang-utils: packages/language/src/utils/program-helpers.ts, packages/language/src/utils/message-text.ts and the other files of the area were read in full
- cli-render: packages/cli/KNOWN_ISSUES.md (searched only)
- cli-render: packages/cli/README.md (only the sections on render, look and a11y)
- cli-render: packages/cli/scripts/diagnostic-code-ranking.json
- cli-render: packages/cli/scripts/operation-ranking.json
- cli-render: packages/cli/server.json
- cli-render: packages/cli/tsconfig.json
- cli-render: packages/cli/tsconfig.test.json
- cli-render: packages/cli/src/render/a11y-codes.ts
- cli-mcp: packages/cli/src/mcp/knowledge/curriculum/**/*.md (the texts of the docs)
- cli-mcp: packages/cli/src/mcp/knowledge/curriculum probe assets
- cli-evals: evals/mcp/cases/*/brief.md (15 fixtures in the format of BRIEF.md)
- cli-evals: evals/mcp/cases/*.scenario.json (only the end of the output was visible)
- cli-evals: evals/mcp/cases: audio-lyrics, bike-teaser, canvas-labels, deep-links, host-module, library-reuse, port-from-json, scrollytelling, three-chapters, title-card, typewriter-counter and video-subtitles .json (output cut off; only their assertion kinds and model were extracted)
- cli-evals: evals/mcp/cases/fix-dataflow/start/layout.html, evals/mcp/cases/fix-selectors/start/layout.html, styles.css and extra.css
- ext-core: packages/extension/README.md (only searched)
- ext-core: packages/extension/TESTING.md (only the first 80 lines)
- ext-core: packages/extension/src/extension/preview/templates/preview.html lines 31-229 (CSS)
- ext-webview: packages/extension/src/extension/locale-editor/templates/locale-editor.html lines 31-376 (styles)
- devtools: packages/devtools/store/*.png
- devtools: packages/devtools/public/icon/*.png
- infra-web: website/engine/machine/box.ts, chapters.ts, workshop.ts, yard.ts, tubes.ts, clocks.ts, cabinet.ts, neighbour.ts, pose.ts (only an outline of their functions)
- infra-web: website/engine/panels.mjs from line 150 and website/engine/record.mjs from line 440 (partly)
- infra-web: website/engine/index.eligian, specimen.eligian, layout.html, page.json, recording.json, styles.css
- infra-web: website/layout.html, website/locales.json and the stylesheets, fonts and static files of the website
- infra-web: examples/**: the programs, layouts, stylesheets and data files (the host modules only as an outline), examples/gsap-animations/flip-jumps.ts
- infra-web: scripts/ci-scope.test.mjs and scripts/generate-extension-icon.mjs (only seen in part)
- infra-web: README.md, CONTRIBUTING.md, LANGUAGE_SPEC.md, CHANGELOG.md, TEST_SUITE_ANALYSIS.md
- infra-web: pnpm-lock.yaml, LICENSE
- eligius-engine: eligius:src/types.ts (only parts; interfaces and their documentation)
- eligius-engine: eligius:src/action/types.ts
- eligius-engine: eligius:src/eventbus/types.ts
- eligius-engine: eligius:src/eventbus/events/*.ts (type declarations of single events)
- eligius-engine: eligius:src/eventbus/events/metadata/types.ts
- eligius-engine: eligius:src/timelineproviders/types.ts (only the type guards)
- eligius-engine: eligius:src/devtools-types.ts (only the list of declarations)
- eligius-engine: eligius:src/engine-services.ts:1-199 (interface documentation)
- eligius-engine: eligius:src/eligius-engine.ts:1-59 (imports)
- eligius-engine: eligius:src/action/action.ts:1-59
- eligius-engine: eligius:src/engine-factory.ts:1-59 (imports)
- eligius-engine: eligius:src/adapters/route-history-adapter.ts:1-39
- eligius-engine: eligius:src/importer/eligius-resource-importer.ts:1-59
- eligius-engine: eligius:src/timelineproviders/position-sources/video-position-source.ts:1-99
- eligius-engine: eligius:src/timelineproviders/position-sources/base-position-source.ts:1-59, raf-position-source.ts:1-59, keyboard-step-source.ts:1-59, scroll-position-source.ts:1-29 (imports, settings types and documentation)
- eligius-engine: eligius:src/vitest.config.ts
- eligius-engine: eligius:src/vitest.published.config.ts
- eligius-engine: eligius:src/adapters/index.ts, src/adapters/types.ts, src/action/index.ts, src/eventbus/index.ts, src/importer/index.ts
- eligius-operations: eligius:src/operation/README.md (only the first lines: a list of links to the operations)
- eligius-operations: eligius:src/controllers/README.md (only the first 20 lines, cut off: a list of links to the controllers)
- eligius-operations: eligius:src/operation/metadata/*.ts and eligius:src/controllers/metadata/*.ts, the generated metadata, except types.ts, parameter-types.ts and get-element-dimensions.ts
- docs: packages/cli/src/mcp/knowledge/curriculum/operations/*.md, except selectElement, forEach, broadcastEvent and wait (sample)
- docs: packages/cli/src/mcp/knowledge/curriculum/diagnostics/*.md, except a sample of seven
- docs: packages/cli/src/mcp/knowledge/curriculum/controllers/MutationObserverController.md, NavigationController.md, PinnedLabelController.md, PlayToggleController.md, PositionTextController.md, ProgressbarController.md, ScrubberController.md, SubtitlesController.md, and the end of LottieController.md
- docs: packages/cli/README.md: the part between about line 1180 and the end was only partly read
- docs: packages/language/src/type-system-typir/README.md (searched only)
- compare-language: packages/language/src/analysis/duplicates.ts
- compare-language: packages/language/src/analysis/structure.ts
- compare-language: packages/language/src/analysis/complexity.ts
- compare-language: packages/language/src/css/css-completion.ts
- compare-language: packages/language/src/css/context-detection.ts
- compare-language: packages/language/src/css/css-registry.ts
- compare-language: packages/language/src/html/context-detection.ts
- compare-language: packages/language/src/completion/context.ts
- compare-language: packages/language/src/lsp/timeline-edit.ts
- compare-language: packages/language/src/lsp/timeline-gantt.ts
- compare-language: packages/language/src/lsp/move-to-init-fix.ts
- compare-language: packages/language/src/hover/hover-builders.ts (only the import part read)
- compare-language: packages/language/src/labels/ (inventory only)
- compare-language: packages/language/src/locales/ (inventory only)
- compare-language: packages/language/src/asset-loading/ (only the import type function read)
- compare-language: packages/language/src/compiler/eligian-map.ts (inventory only)
- compare-language: packages/language/src/compiler/transformers/erased-parameters.ts (inventory only)
- compare-language: packages/language/src/validators/route-validator.ts (inventory only)
- compare-runtime: Read only through the inventories, not in the source: packages/cli/src/main.ts, packages/cli/src/project.ts, packages/cli/src/agents.ts, packages/cli/src/init.ts
- compare-runtime: packages/cli/src/bundler/asset-collector.ts, css-imports.ts, css-processor.ts, html-generator.ts against packages/extension/src/extension/webview-css-injector.ts and css-loader.ts (how stylesheets are put together): inventories only
- compare-runtime: packages/cli/src/render/browser.ts, clock.ts, media.ts, sound.ts, encoder.ts
- compare-runtime: packages/cli/src/dev/inspect-client.ts, page-agent.ts, runtime-reports.ts
- compare-runtime: packages/extension/src/language/main.ts, import-processor.ts, asset-update-handlers.ts; packages/extension/src/extension/base-watcher-manager.ts
- compare-runtime: The inventories lang-*, compiler-*, devtools and eligius-* were at most skimmed (the first lines of lang-core), the others not opened
- compare-eligius: The inventories lang-validators, lang-css-a11y, lang-core, lang-types, ext-*, infra-web and cli-* were read only in part, because the output was cut; the three eligius-* inventories were read completely
- compare-structure: .audit/2027-01-01/inventory/infra-web.md (beginning only)
- compare-structure: .audit/2027-01-01/inventory/devtools.md (beginning only)
- compare-structure: .audit/2027-01-01/inventory/eligius-operations.md (beginning only)
- compare-structure: eligius:src/eligius-engine.ts (in part; the Eligius side was judged mainly from the inventories)
- compare-structure: eligius: canvas-controller.ts (in part)
- compare-structure: packages/cli/src/mcp/evals/assert.ts (in part)
- compare-structure: packages/cli/src/mcp/brief/ engine, tree and brief-file (in part)
- compare-structure: packages/extension/media/timeline-view.ts (in part)
- compare-structure: packages/language/src/dataflow/operation-dataflow.ts (in part)
- compare-structure: packages/language/src/eligian-document-builder.ts (only lines 200-290)
- compare-tests: Most of the 612 test files: only the jscpd clusters, the shared helpers and the specs named in the findings were opened, many of them in part
- compare-tests: jscpd clusters seen only in the list, not opened: controller-validation.spec.ts, css-ide-features/code-actions.spec.ts, import-processor.spec.ts, library-scoping.spec.ts, event-action-parsing.spec.ts, controller-completion.spec.ts, library-completion.spec.ts, library-compilation.spec.ts (beyond its parse helper), cli-library.spec.ts, operation-validation.spec.ts, eligian-map.spec.ts (language), pipeline-errors-audit.spec.ts, css-service-url-rewrite*.spec.ts, else-if / runtime-concatenation specs
- compare-tests: The 151 tests whose expects are all inside a loop (found with a script): only the list was seen, not each test checked for an empty list
- compare-tests: vscode mocks in analysis-diagnostics, generate-jsdoc-command, activate-client-failure, jsdoc-auto-close, render-video, preview-manager (partly), playhead-decoration and media/locale-editor specs
- compare-tests: packages/language/src/__tests__/mock-file-system.ts
- compare-tests: packages/language/src/__tests__/mock-asset-loader.ts
- compare-tests: packages/language/src/compiler/__tests__/operation-inputs.ts
- compare-tests: packages/language/src/compiler/__tests__/config-baseline.ts (first half only)
- compare-tests: packages/cli/src/__tests__/mcp-solutions-harness.ts
- compare-tests: packages/cli/src/__tests__/mcp-soak-harness.ts
- compare-tests: packages/cli/src/__tests__/mcp-tool-mix.ts
- compare-tests: packages/cli/src/__tests__/hook-cases.ts
- compare-tests: packages/cli/src/__tests__/error-details-cases.ts
- compare-tests: packages/cli/src/__tests__/brief-persona-driver.ts
- compare-tests: packages/cli/src/__tests__/brief-helpers.ts and render-helpers.ts (only the list of exports)
- compare-tests: packages/cli/src/__tests__/bundler/config-fixtures.ts and entry-point-golden-inputs.ts
- compare-tests: packages/devtools/src/__tests__/engine-fixture.ts and the other tests of devtools
- compare-tests: packages/playground/src/__tests__/page-in-browser.ts
- compare-tests: evals/, scripts/ and tools/ tests
- compare-tests: .audit/2027-01-01/inventory/*.md
- compare-tests: the tests of Eligius (../eligius)

Settled by an earlier report: none.

Notes:

- Step 2: no uncommitted changes to tracked files. Eligius version is 4.14.0 in both ../eligius and node_modules, so no difference.
- Step 3: pnpm build exited 0. git status --porcelain was still empty after steps 3 to 5.
- Step 4: both jscpd runs exited 0 and wrote jscpd-report.json. jscpd reported that it used the repository's .jscpd.json in addition to the command-line options. Source: 49 clones, 609 duplicated lines (0.49%), 639 files, in /home/user/eligian/.audit/2027-01-01/jscpd-source/. Tests: 91 clones, 1840 duplicated lines (1.18%), 612 files, in /home/user/eligian/.audit/2027-01-01/jscpd-tests/.
- Step 5: 69 files are covered by no area: packages/cli/src/present, packages/cli/src/speaker, packages/language/src/analysis, packages/playground, and two files in packages/language/__test-fixtures-constant-folder-html__ (these look like test fixtures that the exclusion filter does not match; inferred from the directory name).

The tests were read only where jscpd found copies.
