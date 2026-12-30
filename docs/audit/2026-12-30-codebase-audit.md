# Eligian codebase audit — 2026-12-30

## Summary

Audited: Eligian 750e659, Eligius 666095d.
Confirmed 108 (high: 10, medium: 75, low: 23; performance: 3, bug: 76, duplication: 19, architecture: 7, docs: 2, security: 1). Not proven 3. Refuted 1. Not checked 40. Agents: 40.

The five findings that matter most:

- F162: an event that ends before it starts can be dropped from the compiled presentation while `check` and the compile report no error.
- F048: a parameter with the same name as an operation's own input is overwritten before it is read, so a program that compiles cleanly fails or does the wrong thing when it runs.
- F031: translation keys from a referenced (`$ref`) locale file are reported as errors, so a documented setup does not compile.
- F096: a presentation with its own `#controls` or `#scrubber` takes over the preview's controls, and the preview's playback bar does not work.
- F001: every file change makes the language server check nearly every program in the workspace again.

## Fix plan

108 findings: 36 ordinary batches in Eligian, 3 in Eligius, 8 that break something and need a decision. Nothing here has been implemented. Sizes: S is under 200 changed lines, M under 800, L more; they are estimates from the size of the files involved.

**Order.** Batches 1 to 8 have the high findings that break nothing, together with the shared code they need. Batch 9 repairs specs that later refactors rely on. The rest is in a sensible order, but only these dependencies are real:

| Batch | Needs first | Why |
| --- | --- | --- |
| 3 | 2 | the same functions in `operation-transformer.ts` |
| 8 | 7 | the walker uses the address rules and the url() reader |
| 15 | 14 | the selection in force uses the table of paired lists |
| 17 | 16 | the same completion code; 16 is the small fix |
| 30 | 6 | the key search belongs to the locale editor; clean that up first |
| 31 | 7, 30 | uses the url() reader and the tokenizer |
| 32 | 31 | uses its list of module endings |
| 33 | 5, 8, 31 | needs the kept playhead, the walker and the list of files |
| 34 | 8 | `mapConfigAssetRefs` moves in 8 |
| 35 | 30 | both change `mcp/evals/assert.ts` |
| B1 | 12 | builds on the one evaluator |
| B2 | 6 | the label groups are out of the editor by then |
| B3 | 4 | removes the copy that 4 keeps in step |
| B5 | 9, 18 | the repaired parity spec and one operation table |
| B6 | 14, release of Eligius | needs the walk and the new export |
| B7 | 3 | compiles the same loop again |
| B8 | 8 | needs the walker's base directory |

Everything else can be done in any order, also next to each other. The Eligius batches wait for nothing and can start at once.

**For every batch.** The checks of AGENTS.md: `pnpm build`, `pnpm typecheck:tests`, `pnpm check`, `pnpm test`, and `pnpm effect:check` for the compiler and the bundler. "Examples" below means `pnpm run check:examples`, `smoke:examples` and `smoke:examples:determinism`. Each finding file names a reproduction in `.audit/2026-12-30/repro/`; turn it into a spec that fails before the fix.

### Batch 1: Language server builds only what changed

- **F001** Every change of a file relinks and revalidates nearly every program in the workspace, because calls of built-in operations count as linking errors
- **F092** A change of a shared stylesheet, layout or locales file starts one unlocked build per importing document, which costs far more than one build

- **Changes:** `shouldRelink` in `eligian-document-builder.ts` ignores the linking error of an unresolved `OperationCall.operationName` and keeps the index check and the two import checks. `triggerRevalidation` in the extension's `language/main.ts` does one `update` for all loaded importers inside `WorkspaceLock.write`, with its cancellation token, and handles a rejection.
- **Must keep working:** a program is validated again when an action appears in, disappears from or changes in a library it imports, and when its stylesheet, layout or locales file changes. `on-demand-library-loading.spec.ts`, `transitive-import-scoping.spec.ts`, `asset-update-handlers.spec.ts`; new: a spec that counts the validated documents after a change of an unrelated file.
- **Risk:** medium: too little relinking gives stale errors in the editor. **Size:** S.

### Batch 2: Parameters survive the operations the compiler generates

- **F048** A parameter named like the operation's own input is overwritten before it is read in `with selector`, `for (x in collection)` and `if (expression)`
- **F051** Parameters are still lost or changed by operations the compiler generates: const with a runtime value, string concatenation, setOperationData

- **Changes:** one function in `compiler/transformers/` that builds the operation data of an operation and applies the same-name rule of `transformOperationCall`; also used for `with`, `for` and `if` (for `when` the parameter is copied to a private key first). `preserveErasedParameters` also runs for `const`, counts a parameter `result` as a use of `result`, and saves `properties` in another way than `setOperationData`.
- **Must keep working:** the output for programs without such names. `config-baseline.spec.ts`, `transformer-golden.spec.ts`, `erased-parameters.spec.ts` (one expectation there is the bug itself), `erased-parameters-engine.spec.ts`, examples. New: one engine test over every property name that generated operations use.
- **Risk:** medium: this is the output of nearly every program. **Size:** M.

### Batch 3: Loop variables in nested loops and in stagger

- **F049** Conditions in an inline stagger block never see the item: @@item and @@loopIndex inside `if` are not baked in
- **F050** In nested loops the variable of the outer loop is undefined, without a diagnostic

- **Changes:** `scope.ts` gets a stack of loop variables instead of one name. A stagger item, its index and the length are compile-time values in that stack, so conditions and call arguments fold them; the step in `timeline-transformer.ts` that replaces whole strings afterwards can go. An outer item used in an inner loop is saved in a private variable.
- **Must keep working:** single loops, `break` / `continue`, stagger in block and call form. `config-baseline.spec.ts`, `when-condition.spec.ts`, `if-when-expression.spec.ts`, examples; new engine tests from the F049 and F050 programs.
- **Decide in review:** report an unknown `@@name` as a warning first. As an error it would reject programs that compile now.
- **Risk:** medium. **Size:** M. **After:** 2.

### Batch 4: Translation keys of referenced and removed locales

- **F031** Translation keys from a `$ref` locale are reported as unknown or 'no locales imported', which blocks compilation
- **F027** In a long-running process a removed `locales` import keeps validating translation keys

- **Changes:** one function in `packages/language/src/locales/` that reads a locales file with its `$ref` files and returns the keys and whether the set is complete. All five callers of `extractTranslationKeys` use it: `asset-import-validator.ts`, `label-parameter-validator.ts`, the extension's `language/main.ts` and `asset-update-handlers.ts`, and `mcp/tools/project.ts`. An incomplete set gives no unknown-key errors; "no locales imported" depends on the import. `withLoadedDocuments` clears the label registry as it clears the CSS registry, `initializedLabelDocuments` included.
- **Must keep working:** a mistyped key in a complete file is still an error with a suggestion. `translation-key-extractor.spec.ts`, `locale-import-validator.spec.ts`, `with-loaded-documents.spec.ts`, `mcp-check.spec.ts`; new: three `eligian_check` calls in one server (F027).
- **Note:** F031 and F027 can be fixed without F028, which breaks something. This batch leaves the three loaders and their codes in place and only gives them the same reader.
- **Risk:** low. **Size:** M.

### Batch 5: The preview page keeps its own controls and its position

- **F096** The preview finds its own controls by id in the whole page, so a presentation with #controls or #scrubber takes them over and the preview's playback bar never appears
- **F099** The preview loses its position after a compile error, although 'Keep position on reload' is on

- **Changes:** prefixed ids for the preview's elements in `media/preview.ts`, `templates/preview.html` and its CSS; event targets are compared with those elements. `showError` captures the playhead before it destroys the engine and keeps it until the next successful initialization.
- **Must keep working:** playback, scrubber, timeline and language pickers, Debug button. `preview-dom.spec.ts`, `preview-controls.spec.ts`, `preview-messages.spec.ts`; new: a layout with its own `#controls` and `#scrubber`. By hand in VS Code: `examples/languages` and the tour.
- **Risk:** low. **Size:** M.

### Batch 6: Locale editor without the legacy format, and showing what it does

- **F098** Locale editor: a file in the legacy label format opens as an empty editor, because nothing shows the legacy panels
- **F097** Locale editor: a key or locale added with '+ Key' or '+ Locale' does not appear in the editor
- **F100** Locale editor: the validation errors of the current locale format are never shown
- **F018** The language-code pattern is written out seven times, and the locale editor's 'add locale' check is stricter

- **Changes:** first the dead legacy panels, messages and state go out of the webview, handler, template and README, with a clear message for an old file. Then `add-key`, `add-locale` and `rename-key` post a reload and select the new key, and validation errors reach `displayLocaleValidationErrors`. The language-code pattern moves to `packages/shared-utils`, in a module with an export path of its own: the package root imports `node:fs`, which the webview cannot. The compiler, brief, editor and webview use it; a test ties the JSON schema to it.
- **Must keep working:** editing, undo, saving and the file watcher of a current-format file. The specs in `locale-editor/__tests__/` and `media/__tests__/locale-editor*.spec.ts` (those of the legacy format go), `build-output.spec.ts`; new: one message followed through both halves.
- **Decide in review:** whether an empty translation should still stop a save, since adding a key creates one per locale.
- **Risk:** medium: much is deleted. **Size:** L.

### Batch 7: One set of rules for addresses, url() and media types

- **F019** The url() pattern, copied three times, goes wrong on quotes and parentheses inside a quoted URL: valid SVG data URIs stop --bundle and break the preview
- **F149** Reading url() and @import from CSS is written three times, and the class check does not decode addresses that the bundler does
- **F150** Six tables of media extensions and MIME types disagree: .m4v is not resolved in the preview, a small .ogv is inlined as octet-stream
- **F046** A video or audio timeline that plays a web address is reported as a missing file

- **Changes:** the rules of the bundler's `url-utils.ts` (local or not, split off the suffix, decode, resolve) move to `packages/language`, with one url() / `@import` reader that reads a quoted string to its own closing quote and skips comments. Used by `css-parser.ts`, `css-service.ts`, `asset-collector.ts`, `css-processor.ts`, `css-imports.ts`, `timeline-review.ts` and `media-length.ts`. One table in shared-utils maps an extension to MIME type and kind; the caller says whether `.ogg` is sound or video.
- **Must keep working:** query, fragment, percent-encoding and `#id` references, which an earlier audit settled. `css-url-parsing.spec.ts`, `css-processor.spec.ts`, `css-imports.spec.ts`, `asset-collector.spec.ts`, `timeline-review.spec.ts`, `media-resolver.spec.ts`; the bundles of the examples before and after should have the same files.
- **Risk:** medium. **Size:** M.

### Batch 8: One walker for the local files of a config

- **F146** Bundle and preview each have their own rules for which files a config refers to: layout images and loadJson files are not resolved in the preview, images in operation data are missing in the bundle
- **F163** The preview renames the uri of a video or audio timeline but not the navigation to it, so the click does nothing
- **F056** The bundler finds references in layout HTML and CSS with regular expressions that fail on valid input, and collecting and rewriting use different ones

- **Changes:** `mapConfigAssetRefs` moves to `packages/language` and also covers the layout HTML, read and rewritten in one htmlparser2 pass (already a dependency there), with `<track src>`, SVG `<image href>`, `srcset` and `poster`. Interface: give it a config, a base directory and a callback, get a copy with every local reference replaced. The bundler maps to output paths, the preview's `MediaResolver` to webview addresses. `timeline.uri` stays as it is, so the uri map in `PreviewPanel.ts` goes.
- **Decide first:** whether an image address in operation data (`setElementAttributes({ src: … })`) is bundled or gets a warning in `check`. The preview supports it now and must not lose it.
- **Keep the program's directory as the base** for the layout, in both callers. Changing it is F057, in the breaking section.
- **Must keep working:** `asset-collector.spec.ts`, `html-generator.spec.ts`, `bundler-index.spec.ts`, `base64-overhead.spec.ts`, `media-resolver.spec.ts`, `resource-roots.spec.ts`, `render-video.spec.ts`; captions as data URIs; new: the same config through both callers. By hand: a click that navigates to a video timeline in the VS Code preview.
- **Risk:** high: bundle, dev, render and preview all go through it. **Size:** L. **After:** 7.

### Batch 9: Tests and CI that check what they claim

- **F170** The IDE-compiler parity spec compares the IDE path with a copy of itself, and its three regression tests are inside one comment line
- **F171** Specs for CSS state isolation and CSS reload errors cannot fail for what they claim to test
- **F108** A change of only CHANGELOG.md runs no CI tests, although a CLI test and the packed-tarball step read that file

- **Changes:** the compiler side of the parity spec calls `checkFiles` on real files; its three commented-out tests come back. `css-state-isolation.spec.ts` gets valid programs, the simulated catch-block tests go. `CHANGELOG.md` gets its own rule with the part `cli` in `scripts/ci-scope.mjs`.
- **Must keep working:** `node --test scripts/ci-scope.test.mjs`. Show that each rewritten spec fails with the mutations in `.audit/2026-12-30/repro/F170/mutate.config.mts`.
- **Why here:** the severity is low, but batch 14 and B5 change validators, and the parity spec should be able to catch a mistake in them. It may find new differences; report those apart from this batch.
- **Risk:** low. **Size:** M.

### Batch 10: Half-typed programs do not make validators throw

- **F003** A missing name or condition in a half-typed program makes validators and editor features throw, with up to 22 'An error occurred during validation' errors

- **Changes:** `getOperationCallName` returns an empty name for a missing reference; the direct readers of `.operationName.ref` and `.action.$refText` use optional access; the two control-flow rules return early.
- **Must keep working:** one syntax error stays one error. `partial-ast-scope.spec.ts`, `parser-error-messages.spec.ts`; new: a test that deletes tokens and accepts no `validation-exception`.
- **Risk:** low. **Size:** S.

### Batch 11: What a timeline call and a constant may be, in the validator and the docs

- **F026** An operation called directly as a sequence item or in `stagger … with` is accepted and compiles to a config that fails
- **F132** The docs teach built-in operations directly under `at`, in `sequence` and in `stagger … with`; the compiler refuses or breaks them
- **F134** The docs say a constant can be read as `$globaldata.<name>` or `$scope.variables.<name>`; a constant the compiler can compute is not there

- **Changes:** `isDirectTimelineCall` also returns true for the `actionCall` of a sequence item or stagger, so `operation-in-timeline-event` applies. LANGUAGE_SPEC, AGENTS.md, `map-actions-and-calls.md` and `not-eligian.md` say that such a call must be an action and that `@name` reads a constant, with working examples. The two comments in `eligian.langium` change too, so run `pnpm langium:generate`.
- **Must keep working:** operations in inline blocks. `event-stagger-operation-sequence.spec.ts`, `typir-time-units.spec.ts` and `stagger-validation.spec.ts` use operations in this place and need an action; `grammar-doc-examples.spec.ts`, `mcp-knowledge.spec.ts`.
- **Note for the changelog:** `compile` now refuses what already failed when it played.
- **Risk:** low. **Size:** M.

### Batch 12: One evaluator for times

- **F053** Four evaluators for time arithmetic; they disagree on division by zero, and compile then writes `null` times
- **F009** The timeline hover computes the duration with its own, weaker model than the compiler and the inlay hint
- **F038** Validating event-time references is quadratic: isLabelBefore walks the AST of the whole timeline for each reference

- **Changes:** one evaluator in `packages/language/src/utils/` that returns seconds or a reason. The compiler's `time-transformer.ts` makes a located error of the reason, `time-resolver.ts` "not known", `time-constants.ts` its own message. Division by zero is an error everywhere. The hover uses `resolveTimelineTimes` and `formatSeconds`. `isLabelBefore` climbs `$container`, and label scopes are built once per timeline.
- **Leave for the breaking section:** `time-expression.ts` and the range rules (F162).
- **Must keep working:** compiled times to the last digit. `time-resolver.spec.ts`, `timeline-time-rounding.spec.ts`, `config-baseline.spec.ts`, `hover-provider.spec.ts`; `open-ranges-ide.spec.ts` moves to the hover; examples.
- **Risk:** medium. **Size:** M.

### Batch 13: Constants and broadcast names are followed where they lead

- **F043** A const that refers to a later const is not folded, so arithmetic on it is rejected and the editor shows no error
- **F030** `on event` with a custom event is an error when a library action or a constant broadcasts it

- **Changes:** one resolver evaluates constants in the order of their dependencies, with a guard for cycles; `constant-folder.ts` and `constantsReferencedBy` share it. `event-action-validator.ts` collects broadcast names with `constantString` from the program and the library actions it calls, and warns instead of failing when a name cannot be known or the program has an `extensions` import.
- **Must keep working:** an unknown event name in a program without such a broadcast is still an error. `constant-folder.spec.ts`, `expression-evaluator.spec.ts`, `globaldata-init.spec.ts`, `typir-constant-validation.spec.ts`, `event-action-validation.spec.ts`. A constant that refers to a later one now becomes inline data in the compiled JSON.
- **Risk:** medium. **Size:** M.

### Batch 14: One description of the operation lists in the AST

- **F166** Every tree walk lists the nested operation blocks by hand, and the walks for recursion and block pairing miss with
- **F034** The dataflow analysis drops what a for body erases, so a certain runtime crash passes the check

- **Changes:** one module in `packages/language/src/utils/` with a table of the operation lists of every AST node (owner, property, start or end, paired list), a walk over calls and one over lists. The recursion check, dataflow, automatic lists, scope provider and placement validators use it. A test compares the table with the grammar's `OperationStatement[]` properties. In the dataflow, the state after a `for` body is merged with the state before it, and the body is walked a second time; spec 047 is corrected.
- **One part waits:** the recursion check visits `with` here. The *pairing* check does not yet: an unclosed `when` inside a `with` plays today and would be rejected. F039 records that as breaking, so it goes with F039 (B6); F166 is then closed completely.
- **Must keep working:** all diagnostics on the examples. `operation-dataflow.spec.ts`, `dataflow-tables.spec.ts`, `erased-property-access.spec.ts`, `action-validator-audit.spec.ts`, `canvas-controller-placement.spec.ts`, `frame-parameter-validation.spec.ts`. The new dataflow errors belong in the changelog.
- **Risk:** medium. **Size:** L; if it is too much for one review, F034 can go first by itself.

### Batch 15: Quick fixes use the selection that is in force

- **F007** Quick fix 'Move to init' attaches the canvas to the wrong element when the selection comes from a constant
- **F144** Two quick fixes guess the selection in force with different rules; Insert selectElement inserts an empty selector in stagger and sequence blocks

- **Changes:** one function in `lsp/` that gives the selection in force at a call as source text, or says that it cannot be moved, with the paired lists of batch 14. *Move to init* and *Insert selectElement* use it; the latter keeps its fallback on a parameter name. The wording of spec 060 FR-025 is corrected.
- **Must keep working:** both fixes on literals in ordinary events; new cases from the F007 and F144 reproductions.
- **Risk:** low. **Size:** S. **After:** 14.

### Batch 16: Completion inside a string replaces the right text

- **F008** Completing a timeline or route name inside an existing string with spaces leaves the rest of the old name behind
- **F014** Completion inside the quotes of `on event "..."` and `topic "..."` never offers an event or a topic
- **F020** Accepting a class or id completion in the middle of a selector deletes the rest of the selector

- **Changes:** timeline and route names take the end of a complete string from the CST; event and topic names are handled in `getCompletion` with the real cursor offset; a selector edit ends at the end of the identifier. An event with a body gets only its name replaced.
- **Must keep working:** completion in an unclosed string. `route-completion.spec.ts`, `navigate-to-route-completion.spec.ts`, `css-ide-features/completion.spec.ts`, `event-name-completion.spec.ts` (now skipped; enable it).
- **Risk:** low. **Size:** M.

### Batch 17: Hover, completion and validation agree on class and selector strings

- **F023** Three models of where a class or selector string stands: hover and completion disagree with Go to Definition and validation
- **F141** The container selector check is a second copy of reportSelectorIssues, and its quick fix writes a broken selector

- **Changes:** one function gives the role (class, selector, none) of the string under the cursor, also when it is half typed; completion uses it, and hover uses `cssUseAt` and the rule's own file. `hover-detection.ts` goes. The container check calls `reportSelectorIssues`, and the quick fix reads its suggestions from the diagnostic's data.
- **Must keep working:** `css-ide-features/hover.spec.ts`, `css-completion-classname.spec.ts`, `timeline-container-css-validation.spec.ts`, `did-you-mean-data.spec.ts`; `hover-detection.spec.ts` goes with its file.
- **Risk:** medium. **Size:** M. **After:** 16.

### Batch 18: One generated table of operations and controllers

- **F168** The language package has two generated tables of the Eligius operations with different rules, so completion shows parameters in an order the call does not have
- **F154** Eligian's own table of which literals fit a ParameterType misses dimensionsModifier, so getElementDimensions("+10h") does not compile

- **Changes:** `compiler/operations/generate-registry.ts` writes operations and controllers in call order; completion, hover, validators, accessibility check and host operations read that table, and completion leaves out the loop operations itself. The operation and controller parts of `completion/generate-metadata.ts` and `registry.ts` go. `dimensionsModifier` becomes a string type, with a test that every `PARAMETER_TYPES` entry is classified.
- **Must keep working:** `registry.spec.ts`, `generate-metadata.spec.ts`, `completion.spec.ts`, `controller-completion.spec.ts`, `controller-hover.spec.ts`, `mcp-operations.spec.ts`; the parameter order the compiler uses must not change.
- **Risk:** medium. **Size:** M.

### Batch 19: False and misplaced CSS findings

- **F022** css-invalid-value says that browsers ignore relative colors such as rgb(from red r g b / 50%), which they support
- **F024** In a stylesheet with a byte order mark, the accessibility findings are one character off and the quick fix leaves broken CSS

- **Changes:** `css-check.ts` skips colour functions that start with `from`, `attr()` and `calc-size()`, or teaches css-tree their syntax. The accessibility check takes positions from the same text as PostCSS.
- **Must keep working:** real mistakes in the same functions without `from` are still reported. `check-css.spec.ts`, `check-a11y.spec.ts`, `check:examples`.
- **Risk:** low. **Size:** S.

### Batch 20: Compiles that overlap wait for each other

- **F044** Overlapping compiles that import the same library fail with false errors in the extension

- **Changes:** one permit in the compiler pipeline of `packages/language` around parse, transform and release, and around `checkFiles`. The MCP server keeps its own, separate lock for its queue.
- **Must keep working:** no deadlock when the MCP lock is held around it or one entry calls the other. `with-loaded-documents.spec.ts`, `library-loading.spec.ts`, `mcp-compiler-lock.spec.ts`, `mcp-concurrency.spec.ts`, `compilation-service.spec.ts`; `test:soak` by hand.
- **Risk:** medium. **Size:** S.

### Batch 21: Errors show their own hint

- **F045** The CLI and the Compile command drop an error's own hint and guess one from words in the message

- **Changes:** remove the placeholder hints (`parser.ts:310`) first. Then one formatter uses `error.hint`, for the CLI, the Compile command and the preview; the guesses by words and the unused `formatErrorWithSnippet` go.
- **Must keep working:** location and snippet in the output. `error-reporter.spec.ts`, `cli-library-errors.spec.ts`, `compilation-error-consistency.spec.ts`, `error-message-consistency.spec.ts`.
- **Risk:** low. **Size:** M.

### Batch 22: CLI commands finish their output and handle their arguments

- **F054** Output over 64 KB is cut off when stdout is a pipe, because the commands call process.exit right after console.log
- **F058** expandPatterns: a directory with parentheses in its name matches nothing, and a glob returns files that are not .eligian, which crash check
- **F070** `eligian a11y` crashes and loses the results of all programs when the browser stops or a page expression throws

- **Changes:** one helper in `packages/cli` writes a report, waits until stdout is flushed and then exits; every command uses it. `expandPatterns` gives a directory to tinyglobby as cwd, keeps only `.eligian` files and refuses a literal other file with exit 2. One helper for "an error to show the user" (`RenderError`, `BrowserError`) for render, look and a11y.
- **Must keep working:** exit codes and formats. `cli.spec.ts`, `check-command.spec.ts`, `smoke-ndjson.spec.ts`, `fmt-files.spec.ts`; new: more than 64 KB of JSON through a pipe to a slow reader.
- **Risk:** low. **Size:** M.

### Batch 23: `fmt` and `init` write correct files

- **F010** eligian fmt writes mixed line endings into a file with CRLF
- **F015** A presentation title with a double quote or a backslash makes `eligian init` write a wrong program

- **Changes:** `formatSource` applies the line ending of the source; `eolOf` and `withEol` move from `agents.ts` to shared-utils. The three starters write the title as an escaped DSL string.
- **Must keep working:** `fmt.spec.ts`, `mcp-fmt.spec.ts`, `agents.spec.ts`, `starters.spec.ts`, `init.spec.ts`, `pnpm run fmt:examples`.
- **Risk:** low. **Size:** S.

### Batch 24: Smoke survives odd values, names timelines correctly and starts clean

- **F060** `eligian smoke` crashes on a promise rejected without a reason, and reports a false error when a host module logs a circular object
- **F063** Smoke's walk names a video or audio timeline by its file, so a failing one is shown as ok and its name cannot be given to --timeline
- **F065** Smoke's "fresh" engines start with what the walk left on <body>, so scenario and domEquals results are wrong

- **Changes:** one function that turns any value into text without throwing, with the same guard in the copy of `dev/client-runtime.ts`. Reports use the source name of a timeline; only calls to the engine use the uri. One reset function restores the attributes of `html` and `body` and the content of `head`.
- **Must keep working:** `smoke.spec.ts`, `smoke-determinism.spec.ts`, `smoke-teardown.spec.ts`, `dev-client.spec.ts`; `smoke-media.spec.ts` finds a timeline by its file and changes. In the JSON output a media timeline gets its real name: put that in the changelog.
- **Risk:** low. **Size:** M.

### Batch 25: `eligian dev` stays up and its pages stay current

- **F061** `eligian dev --open` crashes the dev server when the program that opens the browser is not installed
- **F062** A page of `eligian dev` whose engine has not finished starting does not reload after a rebuild
- **F064** A browser tab that stays open while `eligian dev` is restarted keeps the old build, and its errors are dropped

- **Changes:** listen for the `error` event of the browser process; the reload does not wait for an engine that is not ready; the url of the event stream carries the build id, and an old one is answered with `reload`.
- **Must keep working:** the playhead is kept on an ordinary reload, and no reload loop. `dev-server.spec.ts`, `dev-client.spec.ts`, and the two browser scripts of F062 and F064.
- **Risk:** low. **Size:** S.

### Batch 26: Render, look and a11y show what a browser shows

- **F066** Smooth scrolls run in real time, so `eligian render` and `eligian look` show them at the wrong speed and differently on every run
- **F067** `outside-the-page` is not reported when the page cannot scroll but something overflows it (`body { overflow: hidden }`)
- **F068** A page that waits with `await setTimeout(0)` in a loop hangs render, look and a11y
- **F069** Console errors from the start of the page are lost in render, look and a11y
- **F157** --language of render, look and a11y picks another regional variant than the page does for the same short code

- **Changes:** `look` passes `instantScroll`; in `render` smooth scrolls move with `clock.step`, or become instant with a note. The clock always moves on after a number of rounds. `openPresentation` takes the console listener and adds it before the navigation. `canBeReached` uses the overflow of the viewport and the direction. `chooseLanguage` tries the default language first.
- **Must keep working:** `render-clock.spec.ts`, `render-video.spec.ts`, `render-options.spec.ts`, `look.spec.ts`, `a11y-page.spec.ts`, `pnpm run a11y:examples`. Console errors that were lost will now appear, so run the examples first.
- **Risk:** medium: the clock. **Size:** M.

### Batch 27: An approved brief stays approved

- **F072** Creating a missing asset file invalidates a signed brief, so the hook blocks the approved program
- **F075** An approved brief reads as "open" when its directory has its own record from eligian init

- **Changes:** A1 and A2 of a confirmed brief are judged by the asset states of the signing; the hook accepts a program that the record lists; R3 no longer depends on the root of the reader. Spec 059 phase 1 FR-040 and phase 3 FR-017 change with it.
- **Must keep working:** a changed answer still invalidates the signature, and every brief that is signed now stays valid. `brief-signature.spec.ts`, `brief-signoff.spec.ts`, `brief-gate.spec.ts`, `brief-hook-gate.spec.ts`, `cli-brief-warning.spec.ts`; add a fixture signed by the present version.
- **Risk:** high: a gate that opens too easily is worse than one that closes too often. **Size:** M.

### Batch 28: The brief asks what it needs to know

- **F073** A host-module addition for a choreography never asks H5
- **F074** Adoption records "none" for transport controls and reactions that the program has as controllers or in init

- **Changes:** H5 joins the host-module scope, and `sectionTreeVersion` keeps additions approved without it. Adoption reads controllers and the `init` block, or leaves I1 and V6 open when it cannot tell.
- **Must keep working:** `brief-scoped.spec.ts` (pins the old list), `brief-tool-tree-version.spec.ts`, `mcp-brief-additions.spec.ts`, `mcp-brief-adopt.spec.ts`; new: every question of branch H is in the scope.
- **Risk:** medium. **Size:** M.

### Batch 29: MCP answers about unfinished programs, ids and updates

- **F078** eligian_project fails for a program with an unfinished import, and one such file fails a whole directory
- **F079** eligian_compile's fragment view silently drops `id` values that the author wrote
- **F082** The update advice has its own package manager detection, which disagrees with findPackageManager

- **Changes:** `eligian_project` leaves out imports without a path and reports a program it cannot inspect as a problem. The fragment view removes only the ids of the config format and copies `operationData` as it is; 058 phase 2 FR-013 changes. `versions.ts` uses `findPackageManager`.
- **Must keep working:** `mcp-project.spec.ts`, `mcp-compile.spec.ts`, `config-fragment.spec.ts`, `mcp-versions.spec.ts`, `mcp-knowledge.spec.ts` (the generated docs use the fragment).
- **Risk:** low. **Size:** M.

### Batch 30: Tools read source with one tokenizer

- **F167** Tools read Eligian source with their own regular expressions instead of the parser or the existing tokenizer, and get valid programs wrong
- **F081** eligian_verify fails on a shared STORYBOARD.md when only one of the programs is verified

- **Changes:** the tokenizer and `scanProgram` move from `mcp/brief/known-programs.ts` to a module without dependencies in `packages/language`, where batch 31 can use it too. Interface: give it a source text, get whether it is a library, its timelines, layout and imports. Used by `check/files.ts`, `verify.ts`, `verify-accessibility.ts`, `render/a11y.ts`, `assert.ts`, the baseline script, the brief and init. The locale editor's key search becomes a request to the language server. The storyboard step reads the timelines of every program in its directory.
- **Must keep working:** `brief-known-programs.spec.ts`, `check-command.spec.ts`, `mcp-verify.spec.ts`, `storyboard.spec.ts`, `LocaleUsageTracker.spec.ts`, `timeline-location.spec.ts`.
- **Risk:** medium. **Size:** L; the language server request can be a second pull request. **After:** 6.

### Batch 31: One answer to which files a program uses

- **F148** Several pieces of code follow the files a program names, each with another regular expression: dev misses changes and check gives a false css-unused-class

- **Changes:** one function in `packages/language`: give it a program, get its files, following imports, CSS, HTML and code, also when the program does not parse. The callers filter the result: `outside-files.ts`, `unused-classes.ts`, `verify-accessibility.ts`, `render/a11y.ts`, `project.ts`.
- **Must keep working:** `outside-files.spec.ts`, `dev-server.spec.ts`, `check-css.spec.ts`, `mcp-project.spec.ts`; `css-unused-class` on the examples. Compare the time of `check:examples` before and after.
- **Risk:** medium. **Size:** M. **After:** 7 and 30.

### Batch 32: The preview resolves host modules as the CLI does

- **F147** The preview has its own module resolver for host modules, which refuses modules that bundle, dev and smoke accept

- **Changes:** the worker's resolver learns `.js` for `.ts` / `.tsx` and the `import`, `module` and `browser` conditions of package exports; the list of module endings is shared with batch 31.
- **Must keep working:** the one GSAP copy of the project, and stand-ins in an untrusted workspace. `host-bundler.spec.ts`, `host-module.spec.ts`; new: one set of module cases through both bundlers.
- **Risk:** low. **Size:** S. **After:** 31 (only for the shared list; the two rules can go earlier).

### Batch 33: The preview follows every file it depends on

- **F094** Saving the layout, a library or the locales file does not update the preview, although the documentation says it does
- **F095** CSS hot reload in the preview stops after the stylesheet is deleted and created again

- **Changes:** after each compile the preview takes the program's files from batch 31, watches them on disk and recompiles with the kept playhead. Files given to `startWatching` stay tracked after a delete. `packages/extension/AGENTS.md` says what really happens.
- **Must keep working:** CSS alone still reloads without a restart; watchers are released with the panel. `preview-panel-lifecycle.spec.ts`, `watcher-lifecycle.spec.ts`, `css-watcher-mapping-cleanup.spec.ts`, `base-watcher-multi-root.spec.ts`.
- **Risk:** medium: too many recompiles; debounce them. **Size:** M. **After:** 5, 8 and 31.

### Batch 34: One walk over the operation lists of a config

- **F155** The walk over all operation lists of a configuration is written about ten times, and the copy in selectorLocation forgets event actions

- **Changes:** `selectorLocation` gets `eventActions` first. Then one helper in `packages/language` gives every list with its action, phase and kind; the places in the finding use it, except `program-effects.ts` where it leaves out named actions on purpose. It is written in Eligian: `eligius/lint` is too large for the package root.
- **Must keep working:** `engine-error-format.spec.ts`, `eligian-map.spec.ts`, `controller-balance.spec.ts`, `review.spec.ts`, `runtime-bundler.spec.ts`, `mcp-compile.spec.ts`.
- **Risk:** low. **Size:** M. **After:** 8.

### Batch 35: The evals judge correct runs correctly

- **F084** The eval metrics and the promotion evidence do not see diagnostics that eligian_verify reported
- **F085** storyboard.beatsCovered rejects a route menu attached in init, and every key with a modifier
- **F086** The CSS assertions read only the top stylesheets: @import is ignored, and a class in a comment counts as defined
- **F087** The simulated user is built and started twice, and the hook gives its model the script that the harness leaves out

- **Changes:** `transcript.ts` says once which tools check a program. The storyboard assertion also takes menus from `init` and compares whole shortcuts. The CSS assertions use `programStylesheets` and PostCSS. The harness writes the persona sheet without its script for the hook; arguments and start of `claude` go in one `.cjs` module.
- **Must keep working:** `evals-transcript.spec.ts`, `mcp-promotion-evidence.spec.ts`, `mcp-evals-assert.spec.ts`, `evals-interview.spec.ts`, `evals-harness.spec.ts`, `mcp-solutions-*.spec.ts`. Results from before and after are not comparable on these points.
- **Risk:** low. **Size:** M. **After:** 30.

### Batch 36: DevTools source links stay on this computer

- **F102** The check that keeps source links on this computer is bypassed by `.` or `..` parts in the path

- **Changes:** `editorLink` refuses a path with an empty, `.` or `..` part after the root or drive.
- **Must keep working:** ordinary Windows and POSIX paths. `source-link.spec.ts` with the inputs of the finding. Users get it only with a release of DevTools.
- **Risk:** low. **Size:** S.

### Eligius first

All three batches fit in **one minor release**, 4.11.0. They do not depend on each other. That release should also carry what Eligian wants to import later, in batch E3:

- `findFlowControlProblems` from an entry without the resolver. It is in `eligius/lint` now, which costs about 87 KB; the function itself only needs the operation names. F039 waits for this.
- The table from `ParameterType` to a basic type, from `eligius/metadata`, with `dimensionsModifier` corrected to string, in the JSON schema too (the Eligius half of F154).
- The function that matches a short language code with the available languages (F157).

Then one Eligian pull request raises the exact versions in the root, `packages/cli` and `packages/devtools`, runs `pnpm build` and the examples, and runs `node website/engine/record.mjs`. After it, `parameter-types.ts` and `chooseLanguage` can use the imports in place of their own copies.

### Batch E1: Engine: seek, pause, navigate and destroy at the edges

- **F114** A seek made when a timeline reaches its end is lost, and on a looping RAF timeline the position goes negative
- **F117** A looping RAF timeline ignores a pause or stop made at its end
- **F115** Navigating to a route at 0 of a scroll timeline that was left scrolled ends at the old scroll position
- **F116** `pause()` or `stop()` during init does not cancel a `start()` that is waiting
- **F118** `destroy()` waits for start operations that are still running

- **Changes:** the RAF and video sources check after the end boundary whether a callback moved them or changed their state. A navigation always seeks the source. `pause()` and `stop()` raise `_playToken` before their early return. `destroy()` stops waiting for running start operations, runs the end operations and stops the rest of the abandoned list.
- **Must keep working:** a synchronous `engine.seek` on an idle engine; `stop()` and `start()` of a scroll timeline continue where it was scrolled. `raf-position-source.spec.ts`, `video-position-source.spec.ts`, `scroll-position-source.spec.ts`, `eligius-engine-navigate.spec.ts`, `eligius-engine-transport.spec.ts`, `end-in-correct-order.spec.ts`; in Eligian `smoke:examples:determinism`.
- **Risk:** high, mostly F118. If its review takes long, let it go separately so that the rest is not held up. **Size:** M.

### Batch E2: Operations that lose or change data

- **F120** Controllers of a selection of several elements share one list, and an existing list is overwritten
- **F121** animateWithClass ends too early with several animations and never ends with includeDescendants when nothing animates
- **F122** formatDate prints the day before for a date-only text west of UTC
- **F123** createElement silently drops attributes with the value 0 or an empty text, and aria attributes with false
- **F124** setData writes an indexed target such as $scope.variables.items[0] to a property named 'items[0]'
- **F125** clearStorage clears the persistent storage for an unknown storageType, which loadFromStorage and saveToStorage refuse

- **Changes:** each element has its own controller list; `animateWithClass` waits for the longest animation and looks at the subtree; one helper reads a date-only text as a local date, for `formatDate` and `compareDate`; `createElement` leaves out only `undefined` and `null`; `setData` expands the target before it splits it; one helper chooses the storage.
- **Must keep working:** `attach-controller-to-element.spec.ts`, `detach-controllers-within.spec.ts`, `animate-with-class.spec.ts`, `format-date.spec.ts`, `set-data.spec.ts`, `clear-storage.spec.ts`; the check for forbidden segments in `setData` runs on the expanded path.
- **Note for the changelog:** `createElement` now writes `alt=""`, `tabindex="0"` and the like, and dates shift for visitors west of UTC.
- **Risk:** medium. **Size:** M.

### Batch E3: Lint, subtitles and locale files, and the new exports

- **F126** eligius/lint reports certain errors for operation fields that hold a `json:` or `config:` placeholder
- **F127** eligius/lint reports E001 for a list, number or duration that comes from a `json:` placeholder whose value it does not know
- **F128** SubtitleImporter throws away the frames of AVID timecodes, so short captions get length zero
- **F129** A locale file whose whole content is a `$ref` is not followed

- **Changes:** one test in the lint for "this value is a literal", used by every rule; an unknown `json:` value gives no resolver errors. AVID frames count, with a frame rate the caller can set. A `$ref` at the root of a locale file is followed. Plus the exports listed above.
- **Must keep working:** a wrong literal is still reported, and the lint and the resolver agree on known values. `lint-configuration.spec.ts`, `lint-entry.spec.ts`, `resolver-parity.spec.ts`, `subtitle-converter.spec.ts`, `locale-loader.spec.ts`, `generate-schemas.spec.ts`.
- **Risk:** low. **Size:** M.

### Breaking changes (your decision)

None of these is needed for the batches above. If you want several, put them in one release, so that projects meet new errors once. Whether that is a major version is part of the decision: the Claude Code plugin's hook runs `eligian@^1.2`, so a 2.0 needs that range changed too.

My advice: do B1 and B2 first, since both are high; do B5 last, after a trial run.

### Batch B1: Time ranges are checked with the real times

- **F162** Event ranges are checked with a second time model that knows no labels, marks or previous end, so the optimizer silently drops an event that ends before it starts
- **F032** A relative duration or delay in sequence and stagger is accepted and compiles to absurd times

- **Changes:** the rules of `event-validation.ts` move to the timeline validator, on the spans of `resolveTimelineTimes`; a relative duration or delay in `sequence` and `stagger` is an error, as in `at … for`. `time-expression.ts` goes; its other users (`timeline-events.ts`, `time-range-actions.ts`, `event-inference.ts`, `timeline-validator.ts`, both transformers) move to the resolver or to `utils/`. The optimizer drops nothing that was not reported.
- **Breaks:** programs with an event that ends before it starts, or starts before 0, through a label, mark or relative time: they compile now and lose that event without a word. Also `sequence { f() for +2s }`, which happens to be right only for the first item of a sequence that starts at 0 s.
- **Worth:** high. The author now sees nothing happen and has no lead. Nearly every program it rejects is already wrong.
- **Checks:** `typir-event-validation.spec.ts`, `typir-time-units.spec.ts`, `optimizer.spec.ts`, `time-resolver.spec.ts`, `time-range-single-rule.spec.ts`, examples.
- **Risk:** medium. **Size:** M. **After:** 12.

### Batch B2: One model of a locales file

- **F164** The old labels array is still a second model of a locales file: the quick fix Create labels file writes a file that the compiler rejects

- **Changes:** *Create labels file* writes an object per language code. One module for the format, free of Node, holds parsing, validation and access by dotted key; the quick fix, `label-entry-creator.ts`, the editor and the webview use it. The array format is gone, at most with a conversion of an old file.
- **Breaks:** whoever still has a file in the old array format and edits it with the extension. No program can import such a file. Correcting only the content that the quick fix writes breaks nobody: if you decide against the rest, still do that part, in a small pull request.
- **Worth:** high for the quick fix, which now replaces one error by another; medium for the rest.
- **Checks:** `label-file-creator.spec.ts`, `label-entry-creator.spec.ts`, `label-entry-generator.spec.ts`, `locale-prototype-pollution.spec.ts`; new: the file the fix writes passes `check`.
- **Risk:** medium. **Size:** L. **After:** 6.

### Batch B3: Locales are loaded once

- **F028** The locales file is loaded by three pieces of code that report the same fault twice and disagree

- **Changes:** one place loads, validates and registers the locales and reports each fault once. `ensureLabelsImportsRegistered` goes, and a broken file no longer also gives `no_labels_import`. `missing_labels_file` keeps its code and data.
- **Breaks:** scripts and CI filters that match on the codes that disappear (`locales-parse-failed`, and a doubled `locales-import-error`). Programs are accepted or rejected as before.
- **Worth:** medium: one clear message instead of up to three, one of them untrue, and one loader to maintain.
- **Checks:** `asset-import-validator-codes.spec.ts`, `locale-import-validator.spec.ts`, `diagnostic-code-registry.spec.ts`, `mcp-diagnostics.spec.ts`.
- **Risk:** low. **Size:** M. **After:** 4.

### Batch B4: The languages block is checked once

- **F035** The languages block is validated twice, by Typir and by Langium, so every mistake gives two errors with different codes

- **Changes:** `languages-validation.ts` goes, with its registration, three codes and their docs. The Langium rule marks the extra entry when there are several markers.
- **Breaks:** whoever matches on `languages-duplicate-code`, `languages-missing-default` or `languages-multiple-defaults`. Programs are accepted or rejected as before.
- **Worth:** low to medium: one error per mistake, about 120 lines less, three codes fewer in the docs for agents.
- **Checks:** `diagnostic-codes.spec.ts`, `diagnostic-code-registry.spec.ts`, `mcp-knowledge.spec.ts`.
- **Risk:** low. **Size:** S. Can be done at any time, best in one release with the locales above.

### Batch B5: Argument types are checked the same way everywhere

- **F140** Two type checkers for call arguments: the same wrong argument is an error or accepted depending on where the call stands and on whether it is a constant
- **F165** Typir and the Langium validators share the rules without a border: mistakes in the languages block are reported twice, and argument types of an action call are checked in some places only

- **Changes:** the operation-call validator checks the arguments of operations and actions wherever the call stands, with the Typir inference and one table of basic types. A parameter without an annotation that is passed on counts as unknown. The dead `validateDefaultImports` and the second table of file extensions go. (The languages rules, which F165 also names, are in B4.)
- **Breaks:** programs that pass a wrong type through a constant, such as `selectElement(@n)` with a number, or in a call inside a block or an action body. Some may work today because the engine converts the value.
- **Worth:** medium: annotations are only useful when they hold everywhere. It is also the change most likely to give false errors, so start with warnings, run it over the examples and the eval solutions, and make them errors in a later release.
- **Checks:** `type-checker.spec.ts`, `error-type-checking.spec.ts`, `action-type-validation.spec.ts`, `controller-argument-types.spec.ts`, `asset-type-inferrer.spec.ts`, `ide-compiler-parity.spec.ts`, examples.
- **Risk:** high. **Size:** L. **After:** 9 and 18.

### Batch B6: Crossed and unclosed blocks do not compile

- **F039** validateControlFlowPairing is a weaker copy of Eligius' findFlowControlProblems: crossed blocks and a second otherwise compile without an error

- **Changes:** `checkList` calls Eligius' `findFlowControlProblems` and puts each problem on its call; the pairing check also visits `with`, which completes F166. The copy in `control-flow.ts` goes.
- **Breaks:** programs with a second `otherwise`, or with an unclosed `when` inside a `with`: they play today. Crossed blocks and an `otherwise` in a `forEach` already fail when they play.
- **Worth:** medium: `eligian check` reports all of this through the lint already; the gain is that the compiler says it too. Eligius announces an error for these in its next major version, so it has to happen by then.
- **Checks:** `action-event-validators-low.spec.ts`, `event-stagger-operation-sequence.spec.ts`, `init-block.spec.ts`; the size of the main language bundle before and after.
- **Risk:** low. **Size:** S. **After:** 14 and the release of Eligius.

### Batch B7: Endable actions in a loop event end

- **F052** An endable action called in an `at ... for {}` or `at ... if {}` event is started but never ended

- **Changes:** `at … for (…) { hi(@@x) }` compiles the loop a second time as end operations with only the endAction calls. For `at … if`, whose condition can have changed, the call gets a warning that points to the block form. LANGUAGE_SPEC 6.2 and `runtime-scheduling.md` say so.
- **Breaks:** presentations that, by accident or on purpose, rely on the effect staying after the range.
- **Worth:** medium: `at 0s..2s hi("#b")` does end, so the loop form surprises. If you decide against it, a warning for both forms breaks nothing and is still useful.
- **Checks:** `transformer.spec.ts`, `config-baseline.spec.ts`, `eligian-map.spec.ts`, engine tests from the F052 program, examples.
- **Risk:** medium. **Size:** M. **After:** 3.

### Batch B8: Images in a layout are relative to the layout

- **F057** Images in a layout that is in another directory are resolved against the .eligian file, while the docs say they are relative to layout.html

- **Changes:** the compile result carries the real path of the layout; the bundler and the preview give its directory to the walker of batch 8 as the base.
- **Breaks:** programs with a layout in another directory whose images are written relative to the program. Those bundle now and would fail with "Asset not found".
- **Worth:** medium: it is what the documentation says and how CSS already works, and the present rule can put the wrong picture in a bundle without a message. If the program's directory is the base you want, correct the two documentation pages instead; that is size S and breaks nothing.
- **Checks:** `asset-collector.spec.ts`, `bundler-index.spec.ts`, `media-resolver.spec.ts`, the bundles of examples that share a layout.
- **Risk:** medium. **Size:** S. **After:** 8.

### Not worth it

None. Every confirmed finding has a fix that is worth its size; the low ones go along with a batch in the same files. If time is short, leave these for last: 34, 35 and B4.

## Confirmed findings

### Every change of a file relinks and revalidates nearly every program in the workspace, because calls of built-in operations count as linking errors

- **Status:** Fixed (6f50325)
- **Id:** F001
- **Location:** [packages/language/src/eligian-document-builder.ts:150](../../packages/language/src/eligian-document-builder.ts#L150), [packages/language/src/eligian-document-validator.ts:145](../../packages/language/src/eligian-document-validator.ts#L145), [packages/extension/src/language/program-checks.ts:71](../../packages/extension/src/language/program-checks.ts#L71)
- **Category:** performance, high
- **Description:** `shouldRelink` first asks Langium's own `shouldRelink`, which is true for every document that has a reference with an error. In Eligian every call of a built-in operation is an unresolved `operationName` reference. The document validator hides those errors on purpose, but the builder does not leave them out. So practically every loaded .eligian file is linked and validated again on each change of any file. Each validation also schedules the delayed program checks of that file, which compile it in memory.
- **Failure scenario:** In a workspace with the 28 example files, each change costs more than half a second of language server time, whatever file is edited, and the delayed checks come on top.
- **Proof:** `.audit/2026-12-30/repro/F001/relink.ts` and `checks.ts` (`pnpm exec tsx`, from the root): the 28 example files are loaded, then `DocumentBuilder.update` is called for an unrelated file with one action. 26 documents are validated each time, in 585 to 739 ms, also with the default update options. With `shouldRelink` changed in the script to ignore errors on `OperationCall.operationName`: 2 documents, 2 to 6 ms. The delayed checks were not run in the server; one in-memory compile of the 13 example programs that compile takes another 80 to 150 ms (`checks.ts`).
- **Direction:** Do not call `super.shouldRelink` as it is: test for linking errors other than an unresolved `OperationCall.operationName`, and keep the index check. `importsAny` and `importedByChangedProgram` already cover actions that appear or disappear in an imported library.

### Translation keys from a `$ref` locale are reported as unknown or 'no locales imported', which blocks compilation

- **Status:** Fixed (6f50325)
- **Id:** F031
- **Location:** [packages/language/src/type-system-typir/validation/label-id-validation.ts:55](../../packages/language/src/type-system-typir/validation/label-id-validation.ts#L55), [packages/language/src/type-system-typir/validation/label-id-validation.ts:64](../../packages/language/src/type-system-typir/validation/label-id-validation.ts#L64), [packages/language/src/locales/translation-key-extractor.ts:46](../../packages/language/src/locales/translation-key-extractor.ts#L46), [packages/language/src/validators/operation-call/label-parameter-validator.ts:161](../../packages/language/src/validators/operation-call/label-parameter-validator.ts#L161), [packages/language/src/validators/operation-call/label-parameter-validator.ts:239](../../packages/language/src/validators/operation-call/label-parameter-validator.ts#L239), [packages/language/src/validators/operation-call/label-parameter-validator.ts:389](../../packages/language/src/validators/operation-call/label-parameter-validator.ts#L389), [packages/language/src/validators/operation-call/label-parameter-validator.ts:406](../../packages/language/src/validators/operation-call/label-parameter-validator.ts#L406), [LANGUAGE_SPEC.md:548](../../LANGUAGE_SPEC.md#L548)
- **Category:** bug, high
- **Description:** LANGUAGE_SPEC documents that a locale may be `{ "$ref": "./other.json" }`, the schema accepts it, the compiler emits it and Eligius loads it. The key extractor skips every `$ref` entry, so the registry never has the keys of the referenced file. `validateLabelID` reads an empty key set as "nothing imported" and any other missing key as unknown, both as errors.
- **Failure scenario:** locales.json is `{"en-US":{"$ref":"./loc/en.json"}}` and loc/en.json has `title`. A program that imports it and has `addController("LabelController", "title")` does not compile: `Translation key parameter used but no locales imported`.
- **Proof:** `node packages/cli/bin/cli.js check` and a compile in .audit/2026-12-30/repro/lang-types: loc-ref.eligian gives `no_labels_import`; loc-mix2.eligian (an inline nl-NL next to the `$ref`) gives `unknown_label_id` for a key that only the referenced file has; both fail to compile. loc-ref2.eligian, the same program without the controller, compiles and its config has the `$ref`.
- **Direction:** Read the referenced files when the keys are collected. When one cannot be read (a URL, for example), mark the key set as incomplete and stay silent about unknown keys. Decide "no locales imported" from whether there is an import, not from an empty key set. Best done together with F028, which brings the loading into one place.

### A parameter named like the operation's own input is overwritten before it is read in `with selector`, `for (x in collection)` and `if (expression)`

- **Status:** Fixed (28ae944)
- **Id:** F048
- **Location:** [packages/language/src/compiler/transformers/operation-transformer.ts:141](../../packages/language/src/compiler/transformers/operation-transformer.ts#L141), [packages/language/src/compiler/transformers/operation-transformer.ts:389](../../packages/language/src/compiler/transformers/operation-transformer.ts#L389), [packages/language/src/compiler/transformers/operation-transformer.ts:397](../../packages/language/src/compiler/transformers/operation-transformer.ts#L397), [packages/language/src/compiler/transformers/operation-transformer.ts:556](../../packages/language/src/compiler/transformers/operation-transformer.ts#L556), [packages/language/src/compiler/transformers/operation-transformer.ts:653](../../packages/language/src/compiler/transformers/operation-transformer.ts#L653)
- **Category:** bug, high
- **Description:** Eligius puts the configured data of an operation over the current operation data before it runs. `selector: "$operationdata.selector"` therefore overwrites the parameter with that text. `transformOperationCall` leaves such a property out (line 141), but `with`, `for` and `if` build their operation data by hand and do not. `selector` is the usual name for such a parameter. erased-parameters.spec.ts has `withBlock(selector) [ with selector { ... } ]`, and even expects this output, but never runs it on the engine.
- **Failure scenario:** `action mark(selector: string) [ with selector { addClass("on") } ]` fails at runtime with a clean compile. `action cond(expression: boolean) [ ... if (expression) { setElementContent("yes") } ]` called with false shows 'yes', without any error.
- **Proof:** In `.audit/2026-12-30/repro/F048/`: check has 0 errors on all. Smoke of `w1` fails with 'Syntax error, unrecognized expression: $operationdata.selector', of `w2` (`for (x in collection)`) with 'Expected resolved collection property to be array type'. Smoke of `y2` is ok, and `pnpm exec tsx run.ts y2.json 1` (the real engine, times in seconds) shows 'yes' in #a. `control.eligian`, the same actions with other parameter names, works.
- **Direction:** Apply the rule of `transformOperationCall` in one shared place, also for the operations built for `with`, `for` and `if`. `selector` and `collection` can be left out; for `when`, copy the parameter to a private key first. Run these cases on the engine in a test.

### Conditions in an inline stagger block never see the item: @@item and @@loopIndex inside `if` are not baked in

- **Status:** Fixed (28ae944)
- **Id:** F049
- **Location:** [packages/language/src/compiler/transformers/timeline-transformer.ts:622](../../packages/language/src/compiler/transformers/timeline-transformer.ts#L622), [packages/language/src/compiler/transformers/timeline-transformer.ts:718](../../packages/language/src/compiler/transformers/timeline-transformer.ts#L718), [packages/language/src/compiler/transformers/timeline-transformer.ts:744](../../packages/language/src/compiler/transformers/timeline-transformer.ts#L744), [packages/language/src/compiler/transformers/timeline-transformer.ts:751](../../packages/language/src/compiler/transformers/timeline-transformer.ts#L751)
- **Category:** bug, high
- **Description:** An inline stagger has no loop at runtime, so the compiler replaces `$scope.currentItem`, `$scope.loopIndex` and `$scope.loopLength` by the values of the item, but only in a string that is exactly such a chain. A condition is one string, `$scope.currentItem == '#a'`, and stays as it is. It then compares undefined. The arguments of the call form, `stagger ... with foo(@@loopIndex)`, are not replaced at all. No check or smoke reports either.
- **Failure scenario:** `stagger 1s ["#a","#b"] for 2s [ selectElement(@@item) if (@@item == "#a") { addClass("on") } else { addClass("two") } ]` gives both elements the class `two`. An `if (@@loopIndex == 0)` is never true. `foo(@@loopIndex)` gets nothing.
- **Proof:** In `.audit/2026-12-30/repro/F049/`: check has 0 errors and smoke says ok for both. `pnpm exec tsx run.ts w5.json 0.5 1.5 4` shows `it two` on #a and #b and no text 'first'; the compiled `when` still has `$scope.currentItem == '#a'`. `w8.json` leaves both elements empty; its actionOperationData has `"n":"$scope.loopIndex"`.
- **Direction:** Give the item, index and length to the scope as compile-time values while the block is transformed, so that expressions and conditions fold them. Do the same for the arguments of the call form.

### In nested loops the variable of the outer loop is undefined, without a diagnostic

- **Status:** Fixed (28ae944)
- **Id:** F050
- **Location:** [packages/language/src/compiler/transformers/operation-transformer.ts:668](../../packages/language/src/compiler/transformers/operation-transformer.ts#L668), [packages/language/src/compiler/transformers/scope.ts:27](../../packages/language/src/compiler/transformers/scope.ts#L27), [packages/language/src/compiler/transformers/expression-transformer.ts:142](../../packages/language/src/compiler/transformers/expression-transformer.ts#L142), [packages/language/src/compiler/transformers/timeline-transformer.ts:789](../../packages/language/src/compiler/transformers/timeline-transformer.ts#L789)
- **Category:** bug, high
- **Description:** The scope has one `loopVariableName`, and an inner `for` replaces it. Inside the inner loop `@@outer` compiles to `$scope.outer`, which Eligius never sets. The same happens to `@@item` of an inline stagger inside a `for`; the step that bakes in the item skips loop bodies. Check reports nothing.
- **Failure scenario:** `for (x in ["#a","#b"]) { for (y in ["on","two"]) { selectElement(@@x) addClass(@@y) } }` fails at runtime: 'selectElement: selector is either empty or not defined'. An operation that accepts undefined would give a wrong result without an error (not tried).
- **Proof:** In `.audit/2026-12-30/repro/F050/`: `w9.eligian` (nested `for`) and `y3.eligian` (a `for` in a stagger) have 0 errors and 0 warnings in check; smoke fails on both with the message above, and on the engine (`pnpm exec tsx run.ts w9.json 1`) no element gets a class.
- **Direction:** Keep a stack of loop variables in the scope. When an inner loop uses an outer variable, save the outer item in a private variable at the start of the outer body and refer to that; for a stagger item use the compile-time value. Report an `@@name` that is no loop variable and no known scope property.

### The preview finds its own controls by id in the whole page, so a presentation with #controls or #scrubber takes them over and the preview's playback bar never appears

- **Status:** Fixed (ef94404)
- **Id:** F096
- **Location:** [packages/extension/media/preview.ts:843](../../packages/extension/media/preview.ts#L843), [packages/extension/media/preview.ts:852](../../packages/extension/media/preview.ts#L852), [packages/extension/media/preview.ts:253](../../packages/extension/media/preview.ts#L253), [packages/extension/media/preview.ts:343](../../packages/extension/media/preview.ts#L343), [packages/extension/media/preview.ts:132](../../packages/extension/media/preview.ts#L132), [packages/extension/media/preview.ts:972](../../packages/extension/media/preview.ts#L972), [packages/extension/media/preview.ts:981](../../packages/extension/media/preview.ts#L981), [packages/extension/src/extension/preview/templates/preview.html:85](../../packages/extension/src/extension/preview/templates/preview.html#L85), [packages/extension/src/extension/preview/templates/preview.html:134](../../packages/extension/src/extension/preview/templates/preview.html#L134), [examples/languages/layout.html:14](../../examples/languages/layout.html#L14), [examples/eligian-tour/layout.html:1585](../../examples/eligian-tour/layout.html#L1585)
- **Category:** bug, high
- **Description:** The layout of the presentation goes into `#eligius-container`, which comes before the preview's own controls in the same document. The script finds its elements with `getElementById`, so it gets the presentation's element when that has the same id. The preview's own `#controls` then stays hidden. The CSS of the template for `#controls` and `#scrubber` also applies to the presentation, and the change listener reacts to any element with the id `scrubber`, `timeline-select` or `language-select`. The names are ordinary: five example folders with one program and the five layouts of `examples/race` have a `#controls`, and the tour has a `#scrubber`.
- **Failure scenario:** Preview `examples/languages/main.eligian`: there is no Play button, scrubber, timeline picker or Debug button. With an `<input id="scrubber">` in the layout, the scrubber of the preview stands still and the slider of the presentation gets its maximum and value.
- **Proof:** `.audit/2026-12-30/repro/F096/run.cjs`: the real preview.html and built preview.js in Chrome, with compiled examples. languages: the presentation's `#controls` is `display: block; position: fixed`, the preview's is `display: none`, the Play button is not visible; quiz, without that id, shows it. `F096/scrubber.cjs`, a small program with its own `#scrubber`: after a seek to 7 s the presentation's slider has max 20 and value 7, the preview's max 0 and value 0; a change of the presentation's slider to 2 seeks the preview to 2.0 s.
- **Direction:** Give the elements of the preview ids with a prefix of their own, in the script, the template and its CSS, or keep references to them taken before the first engine starts. Compare event targets with those elements instead of with an id.

### Locale editor: a key or locale added with '+ Key' or '+ Locale' does not appear in the editor

- **Status:** Fixed (ef94404)
- **Id:** F097
- **Location:** [packages/extension/src/extension/locale-editor/locale-message-handler.ts:159](../../packages/extension/src/extension/locale-editor/locale-message-handler.ts#L159), [packages/extension/src/extension/locale-editor/locale-message-handler.ts:200](../../packages/extension/src/extension/locale-editor/locale-message-handler.ts#L200), [packages/extension/src/extension/locale-editor/LocaleEditorProvider.ts:216](../../packages/extension/src/extension/locale-editor/LocaleEditorProvider.ts#L216), [packages/extension/src/extension/locale-editor/LocaleEditorProvider.ts:261](../../packages/extension/src/extension/locale-editor/LocaleEditorProvider.ts#L261), [packages/extension/src/extension/locale-editor/LocaleEditorProvider.ts:276](../../packages/extension/src/extension/locale-editor/LocaleEditorProvider.ts#L276), [packages/extension/media/locale-editor.ts:1573](../../packages/extension/media/locale-editor.ts#L1573), [packages/extension/media/locale-editor.ts:1636](../../packages/extension/media/locale-editor.ts#L1636)
- **Category:** bug, high
- **Description:** The webview only sends `add-key` or `add-locale` and closes the dialog. The handler changes the document but posts nothing back. The document change is marked as the webview's own edit, so the change listener skips it, and the file watcher skips it because the text is already recorded as synced. The functions that would update the view, `addKeyToTree` and `addLocaleToState`, are used only by tests.
- **Failure scenario:** Open a locales.json with `{"en-US": {"a": "x"}}`, add the key `b` and the locale `nl-NL`. The JSON gets both, but the tree still shows only `a` and the table only en-US. The new key cannot be translated until the editor is closed and opened again; the view is kept while hidden, so switching tabs does not help.
- **Proof:** Both halves were run. `.audit/2026-12-30/repro/F097/host.ts` (built like F094; the real `LocaleEditorProvider` with a stubbed `vscode`): the document becomes `{"en-US":{"a":"x","b":""},"nl-NL":{}}`, and nothing is posted to the webview, not after a save either. `F097/webview.cjs` (the built locale-editor.js in Chrome): both messages are sent, and the tree stays `a` and the columns `Key, en-US`.
- **Direction:** After `add-key` and `add-locale` (and `rename-key`), let the handler post a reload with the new tree and locales, and select the new key. Add a test that follows one message through both halves.

### Bundle and preview each have their own rules for which files a config refers to: layout images and loadJson files are not resolved in the preview, images in operation data are missing in the bundle

- **Status:** Fixed (76cebec)
- **Id:** F146
- **Location:** [packages/cli/src/bundler/asset-collector.ts:197](../../packages/cli/src/bundler/asset-collector.ts#L197), [packages/cli/src/bundler/asset-collector.ts:240](../../packages/cli/src/bundler/asset-collector.ts#L240), [packages/cli/src/bundler/asset-collector.ts:305](../../packages/cli/src/bundler/asset-collector.ts#L305), [packages/cli/src/bundler/asset-collector.ts:340](../../packages/cli/src/bundler/asset-collector.ts#L340), [packages/extension/src/extension/preview/MediaResolver.ts:24](../../packages/extension/src/extension/preview/MediaResolver.ts#L24), [packages/extension/src/extension/preview/MediaResolver.ts:35](../../packages/extension/src/extension/preview/MediaResolver.ts#L35), [packages/extension/src/extension/preview/MediaResolver.ts:127](../../packages/extension/src/extension/preview/MediaResolver.ts#L127), [packages/extension/src/extension/preview/PreviewPanel.ts:426](../../packages/extension/src/extension/preview/PreviewPanel.ts#L426), [packages/extension/src/extension/preview/templates/preview.html:6](../../packages/extension/src/extension/preview/templates/preview.html#L6)
- **Category:** duplication, high
- **Description:** The bundler goes by place in the config: provider settings, the sources and tracks of a position source, the `url` of `loadJson`, and `src` / `poster` / `srcset` in the layout HTML. The preview goes by property name and media extension at any depth, and never looks inside `layoutTemplate`. Each of them therefore leaves references that the other handles as they are written. The preview page has no `<base>`, so such an address does not point at the directory of the program. Nothing reports it: `getMissingFiles` stays empty, and `eligian check` is silent about the image that the bundle leaves out.
- **Failure scenario:** An image in the layout, as in `examples/canvas-globe/layout.html`, and a local file of `loadJson` cannot load in the preview. An image set with `setElementAttributes({src: "./assets/q.png"})` is missing in the bundle, and so in what `eligian look` shows.
- **Proof:** `.audit/2026-12-30/repro/F146/m.eligian` has all three. `eligian check`: 0 errors, 0 warnings. `eligian --bundle` writes `assets/d.json` but no `q.png`, and `bundle.js` keeps `"src": "./assets/q.png"`. `eligian look m.eligian --at 1` reports `image-not-loaded` for `#q` in a real browser. The real MediaResolver on the compiled config (`node .audit/2026-12-30/repro/F146/build.mjs`, then `node .audit/2026-12-30/repro/F146/mr.out.cjs <path>/m.json`) rewrites only `q.png`; the layout keeps `src="./assets/p.svg"`, `loadJson` keeps `./d.json`, and `getMissingFiles()` is `[]`. The failing load inside a VS Code webview was not seen; it follows from the unresolved addresses.
- **Direction:** One walker in `packages/language` over the local file references of a config, the layout HTML included, with a callback that maps each reference: the bundler to output paths, the preview to webview addresses. `mapConfigAssetRefs` is a good start, and it needs nothing from the CLI but the address rules of `url-utils.ts`. Decide once whether image addresses in operation data count: support them in the bundle, or warn in `check`. Fix together with F163.

### Event ranges are checked with a second time model that knows no labels, marks or previous end, so the optimizer silently drops an event that ends before it starts

- **Status:** Fixed (424f928)
- **Id:** F162
- **Location:** [packages/language/src/type-system-typir/utils/time-expression.ts:36](../../packages/language/src/type-system-typir/utils/time-expression.ts#L36), [packages/language/src/type-system-typir/validation/event-validation.ts:63](../../packages/language/src/type-system-typir/validation/event-validation.ts#L63), [packages/language/src/compiler/transformers/time-resolver.ts:80](../../packages/language/src/compiler/transformers/time-resolver.ts#L80), [packages/language/src/compiler/transformers/time-transformer.ts:47](../../packages/language/src/compiler/transformers/time-transformer.ts#L47), [packages/language/src/compiler/transformers/time-transformer.ts:158](../../packages/language/src/compiler/transformers/time-transformer.ts#L158), [packages/language/src/compiler/optimizer.ts:68](../../packages/language/src/compiler/optimizer.ts#L68), [packages/language/src/compiler/optimizer.ts:74](../../packages/language/src/compiler/optimizer.ts#L74), [packages/language/src/completion/timeline-events.ts:25](../../packages/language/src/completion/timeline-events.ts#L25), [packages/language/src/hover/timeline-hover.ts:18](../../packages/language/src/hover/timeline-hover.ts#L18)
- **Category:** architecture, high
- **Description:** A time is evaluated by three models: the compiler (`time-transformer.ts`), the editor's resolver (`time-resolver.ts`) and a symbolic one in the Typir folder (`time-expression.ts`). The rules 'the end comes after the start' and 'no negative start' use the symbolic one, which does not know labels, marks, or a range that mixes an absolute and a relative time, and are then skipped. The compiler does know the times, and its optimizer removes each action with `end <= start` or `start < 0` without a message. The hover and the snippet completion build a weaker duration and previous end on the same symbolic model. The models also differ on division by zero.
- **Failure scenario:** An event disappears from the presentation, and `check` and the compile both say that all is well. The author sees nothing happen and has no lead.
- **Proof:** Programs in `.audit/2026-12-30/repro/F162/`. `lbl.eligian`: `at 5s..8s as intro …` and then `at intro.end..6s …` gives 0 errors, and the compiled JSON has only the action 5..8. `mark.eligian` (`mark later at 9s`, `at later..6s`) and `neg.eligian` (`at a.start - 3s..6s`, with `a` at 1s) lose their event the same way, with 0 errors and 0 warnings. `mixed.eligian` (`at +1s..5s` after an end at 8s) loses it with a warning about something else. `abs.eligian` (`at 8s..6s`) is the error `event-end-not-after-start`. `div.eligian` (`at 1s..(8s / 0s)`) compiles to `"end": null`; only the Eligius lint in `check` reports it. `pnpm exec tsx .audit/2026-12-30/repro/F162/h.ts`: for a sequence of 2s and 3s the resolver gives 5 seconds, the hover gives no duration.
- **Direction:** Make `time-resolver.ts` the one evaluator for the editor and the rules: move the rules of `event-validation.ts` to the timeline validator, which already uses `resolveTimelineTimes`, and let the hover and the completion use it too. Then `time-expression.ts` can go, and the compiler can share the evaluation. The optimizer must not drop an event silently: what it drops should have been an error before. Programs that lost an event until now will get an error.

### The old labels array is still a second model of a locales file: the quick fix Create labels file writes a file that the compiler rejects

- **Status:** Fixed (15ba9ba)
- **Id:** F164
- **Location:** [packages/language/src/eligian-code-action-provider.ts:256](../../packages/language/src/eligian-code-action-provider.ts#L256), [packages/language/src/eligian-code-action-provider.ts:271](../../packages/language/src/eligian-code-action-provider.ts#L271), [packages/language/src/schemas/locales-schema.json:6](../../packages/language/src/schemas/locales-schema.json#L6), [packages/language/src/labels/label-entry-generator.ts:68](../../packages/language/src/labels/label-entry-generator.ts#L68), [packages/extension/src/extension/locale-editor/LocaleEditorProvider.ts:134](../../packages/extension/src/extension/locale-editor/LocaleEditorProvider.ts#L134), [packages/extension/src/extension/locale-editor/locale-message-handler.ts:272](../../packages/extension/src/extension/locale-editor/locale-message-handler.ts#L272), [packages/extension/src/extension/locale-editor/locale-config-validation.ts:27](../../packages/extension/src/extension/locale-editor/locale-config-validation.ts#L27), [packages/extension/src/extension/locale-editor/LocaleValidation.ts:190](../../packages/extension/src/extension/locale-editor/LocaleValidation.ts#L190), [packages/extension/src/extension/locale-editor/locale-editor-utils.ts:133](../../packages/extension/src/extension/locale-editor/locale-editor-utils.ts#L133), [packages/extension/src/extension/label-entry-creator.ts:147](../../packages/extension/src/extension/label-entry-creator.ts#L147), [packages/extension/media/locale-editor-core.ts:16](../../packages/extension/media/locale-editor-core.ts#L16), [packages/extension/media/locale-editor-core.ts:538](../../packages/extension/media/locale-editor-core.ts#L538), [packages/extension/media/locale-editor.ts:77](../../packages/extension/media/locale-editor.ts#L77)
- **Category:** architecture, high
- **Description:** A locales file is an object per language code with nested keys, and the schema accepts nothing else. The former format, an array of label groups, lives on in the quick fix that creates a file, and as a second protocol, state, validation and user interface in the locale editor (`packages/extension/README.md` documents it as 'Legacy Format'). The editor opens and saves such a file, although no program can import it. The current format has three separate sets of helpers for a dotted key. The webview's check of a new language code allows two letters only, the schema two or three.
- **Failure scenario:** The quick fix for a missing locales file replaces that error by another one, and the key it offers as an example does not exist. The locale editor refuses the valid code `fil-PH`.
- **Proof:** `pnpm exec tsx .audit/2026-12-30/repro/F164/t.ts` asks the code action provider for the fixes on `.audit/2026-12-30/repro/F164/m.eligian` (with `languages { "en-US" "English" }`, and `x.json` missing) and writes the content that the fix would write: `[{"id": "example.label", "labels": […]}]`. `eligian check` then says `Property "root" must be a object` (`locales-import-error`) and `Unknown translation key: 'example.label'`, and the program does not compile. The same script calls the webview's `validateLocaleCode('fil-PH')`: `Locale must be in format xx-XX`. Without a `languages` block the fix is not offered at all (`u.ts`), so its `[]` branch is never reached.
- **Direction:** Let the quick fix write `{"en-US": {"example": {"label": "…"}}}` at once. Then one module for the format in `packages/language` or `shared-utils`: parse, validate, language code, and read / write / delete of a dotted key, free of Node so that the webview can use it. Remove the label groups from the editor and the webview; at most keep a conversion of an old file.

### The url() pattern, copied three times, goes wrong on quotes and parentheses inside a quoted URL: valid SVG data URIs stop --bundle and break the preview

- **Status:** Fixed (8701f74)
- **Id:** F019
- **Location:** [packages/cli/src/bundler/asset-collector.ts:64](../../packages/cli/src/bundler/asset-collector.ts#L64), [packages/cli/src/bundler/asset-collector.ts:112](../../packages/cli/src/bundler/asset-collector.ts#L112), [packages/cli/src/bundler/asset-collector.ts:147](../../packages/cli/src/bundler/asset-collector.ts#L147), [packages/cli/src/bundler/css-processor.ts:45](../../packages/cli/src/bundler/css-processor.ts#L45), [packages/cli/src/bundler/css-processor.ts:64](../../packages/cli/src/bundler/css-processor.ts#L64), [packages/language/src/css/css-service.ts:148](../../packages/language/src/css/css-service.ts#L148), [packages/language/src/css/css-service.ts:155](../../packages/language/src/css/css-service.ts#L155)
- **Category:** bug, medium
- **Description:** All three places use `/url\(\s*(['"]?)([^'")]+)\1\s*\)/g`. It cannot match a quoted url() that contains the other quote or a parenthesis. In a quoted SVG data URI it skips the outer url() and matches a `url(%23g)` inside the SVG, which is then taken for a file. A quoted file name with parentheses is not matched at all. `eligian check` reports nothing in either case. The settled findings about `#id` and percent-encoding were other causes, and those stay fixed.
- **Failure scenario:** (1) `background: url('data:image/svg+xml,… fill="url(%23g)" …')`, an SVG with a gradient: `--bundle` stops, and in the preview the background is gone. (2) `url("photo (1).png")`: the bundle succeeds without the picture.
- **Proof:** In `.audit/2026-12-30/repro/F019/svg`: `check` is clean, `compile main.eligian --bundle -o out` ends with 'Asset collection failed: Asset not found: …/svg/#g', exit 1. In `F019/par`: exit 0, but `out/` has only index.html and bundle.js, and the CSS still says `photo (1).png`. `F019/preview.mjs.ts` runs `rewriteUrls` on (1) and loads both texts in Chromium: the source has a background image, the rewritten CSS has `none`.
- **Direction:** Write one reader of url() that reads a quoted string to its own closing quote (with escapes) and skips other strings and comments. Use it in the collector, the bundle's rewriter and the preview's `rewriteUrls`, with one shared rule for which references are not files. The language package can hold it: the CLI imports that package already.

### Output over 64 KB is cut off when stdout is a pipe, because the commands call process.exit right after console.log

- **Status:** Fixed (0a715fd)
- **Id:** F054
- **Location:** [packages/cli/src/main.ts:434](../../packages/cli/src/main.ts#L434), [packages/cli/src/main.ts:436](../../packages/cli/src/main.ts#L436), [packages/cli/src/main.ts:517](../../packages/cli/src/main.ts#L517), [packages/cli/src/main.ts:538](../../packages/cli/src/main.ts#L538), [packages/cli/src/main.ts:620](../../packages/cli/src/main.ts#L620), [packages/cli/src/main.ts:623](../../packages/cli/src/main.ts#L623), [packages/cli/src/main.ts:724](../../packages/cli/src/main.ts#L724), [packages/cli/src/render/a11y-command.ts:136](../../packages/cli/src/render/a11y-command.ts#L136)
- **Category:** bug, medium
- **Description:** The commands print their report with console.log and then call process.exit. On a pipe only the first part goes out at once; process.exit drops the rest. Only the ndjson path of smoke flushes first. The exit code looks normal. init and agents use the same pattern, but their output is short. The MCP tools eligian_look and eligian_verify read the JSON of a child process through a pipe too; a large accessibility report can be lost in the same way (not tried).
- **Failure scenario:** A project with a hundred or more findings pipes `eligian check --format json` or `sarif` into another program and gets invalid JSON. A step of GitHub Actions reads stdout through a pipe as well, so annotations can be missing.
- **Proof:** In .audit/2026-12-30/repro/clicore, on Linux with Node 22: `check many.eligian --format json > file` writes 667629 bytes; the same into `wc -c` gives 65536, with a slow reader 131072. `--format sarif` into a JSON parser: "Unterminated string in JSON at position 131072". `eligian fmt` on a file with 2500 unformatted lines: 185749 bytes into a file, 131072 into a pipe. All examples together stay under 11 KB, so the CI of this repository does not meet it.
- **Direction:** Write every report through one helper that waits until stdout is flushed before the exit, as the ndjson path does, or set process.exitCode and let the process end.

### Smooth scrolls run in real time, so `eligian render` and `eligian look` show them at the wrong speed and differently on every run

- **Status:** Fixed (4875263)
- **Id:** F066
- **Location:** [packages/cli/src/render/page/render-page.ts:19](../../packages/cli/src/render/page/render-page.ts#L19), [packages/cli/src/render/page/render-page.ts:129](../../packages/cli/src/render/page/render-page.ts#L129), [packages/cli/src/render/page/clock.ts:222](../../packages/cli/src/render/page/clock.ts#L222), [packages/cli/src/render/look.ts:97](../../packages/cli/src/render/look.ts#L97), [packages/cli/src/render/render.ts:142](../../packages/cli/src/render/render.ts#L142), [packages/cli/src/render/a11y.ts:311](../../packages/cli/src/render/a11y.ts#L311)
- **Category:** bug, medium
- **Description:** The clock of the page is replaced, but the browser runs a smooth scroll itself, in real time. The code knows this (the comment on `instantScroll`), but only `eligian a11y` passes the option. In a video the scroll is too fast or too slow, and `look` takes its picture in the middle of it. The CLI README says that the video does not depend on the speed of the computer, and there is no warning. The scroll does end in the right place. `scrollToElement("smooth", …)` is a built-in operation; `examples/eligian-tour/presentation.eligian` uses it twice.
- **Failure scenario:** A program scrolls a pane smoothly to the next block. The scroll in the video has another speed than in the browser and changes with `--fps` and the load of the computer. Three pictures of one position differ.
- **Proof:** `.audit/2026-12-30/repro/F066/smooth` scrolls a box by 3000 px and logs scrollTop on the timers of the page. `node packages/cli/bin/cli.js` `render smooth/main.eligian --size 160x90 --fps 10`, two runs: 71 and 233 px after 200 ms, 621 and 1289 px after 400 ms. With `--fps 60`: 2797 and 2772 px after 200 ms. The same scroll in Chrome (`F066/ref.mjs`): 830 px after 200 ms, 2417 px after 400 ms. `look smoothlook/main.eligian --at 1.5,1.5,1.5` writes three pictures with three different checksums.
- **Direction:** In `look`, pass `instantScroll`. In `render`, replace a smooth scroll by one that `clock.step` moves along, or at least make it instant and say so. `scrollAtOnce` covers scripted scrolls only through the methods; an assignment to `scrollTop` under CSS `scroll-behavior: smooth` needs care too.

### Creating a missing asset file invalidates a signed brief, so the hook blocks the approved program

- **Status:** Fixed (8553fad)
- **Id:** F072
- **Location:** [packages/cli/src/mcp/brief/engine.ts:882](../../packages/cli/src/mcp/brief/engine.ts#L882), [packages/cli/src/mcp/brief/engine.ts:471](../../packages/cli/src/mcp/brief/engine.ts#L471), [packages/cli/src/mcp/brief/references.ts:180](../../packages/cli/src/mcp/brief/references.ts#L180), [packages/cli/src/mcp/brief/tree.ts:698](../../packages/cli/src/mcp/brief/tree.ts#L698), [packages/cli/src/mcp/brief/tree.ts:709](../../packages/cli/src/mcp/brief/tree.ts#L709), [packages/cli/src/mcp/brief/gate.ts:789](../../packages/cli/src/mcp/brief/gate.ts#L789), [packages/cli/src/mcp/brief/hook-gate.ts:210](../../packages/cli/src/mcp/brief/hook-gate.ts#L210)
- **Category:** bug, medium
- **Description:** The signature covers only the answers that apply when the brief is evaluated, and A1 and A2 apply only while an asset file is missing on disk. When the files arrive, or the agent makes the placeholders that A2 allows, A1 and A2 leave the signed list and the signature no longer matches. When only one of several files arrives, the rows of A1 no longer match and A1 is stale. No answer was changed. The mechanism is written down (spec 059 phase 1, FR-039 and FR-040), from before there was a gate; what it does to an approved build is not. The server lets the program run through its record entry, but the plugin hook judges a new file without that entry (also as specified, phase 3 FR-017).
- **Failure scenario:** A brief is approved with two missing files and placeholders allowed. The agent makes the placeholders first and then writes main.eligian: the hook blocks the write and asks for a new confirmation of a brief in which nothing changed. If the files arrive between the confirmation and the storyboard approval, the approval is refused. A new sign-off gets the user out of it.
- **Proof:** `pnpm exec tsx .audit/2026-12-30/repro/cli-brief/assets.ts`: both files give state `complete`, confirmation `invalid`, 0 changed answers and a blocked Write (`brief-not-confirmed`); one file gives `open` and `brief-incomplete`; files between the two sign-offs give `brief-not-confirmed` on `approve-storyboard`. `pnpm exec tsx .audit/2026-12-30/repro/v-brief/f072.ts`: the record already lists main.eligian, the hook allows the write before the files exist and blocks it after.
- **Direction:** Do not let the file system decide what was signed: evaluate A1 and A2 of a confirmed brief against the asset states of the signing, or sign all recorded answers. Also let the hook accept a program that the record already lists. Change FR-040 and phase 3 FR-017 with it, and keep briefs that are signed now valid.

### A seek made when a timeline reaches its end is lost, and on a looping RAF timeline the position goes negative

- **Status:** Fixed (Eligius 4.11.0, 7121519)
- **Id:** F114
- **Location:** eligius:src/eligius-engine.ts:1246, eligius:src/eligius-engine.ts:1262, eligius:src/eligius-engine.ts:2494, eligius:src/timelineproviders/position-sources/raf-position-source.ts:294, eligius:src/timelineproviders/position-sources/raf-position-source.ts:301, eligius:src/timelineproviders/position-sources/video-position-source.ts:955
- **Category:** bug, medium
- **Description:** On an idle engine `engine.seek` runs at once. A seek by a listener of `timeline-complete` therefore moves the RAF source and starts a new clock session inside `emitBoundary('end')`. When the callback returns, `_onTick` goes on with the old session: with `loop` it puts the old elapsed time and position 0 on the new session, without `loop` it deactivates the source. The video source has the same order: it goes back to 0 or stops after the callback, but does not go negative.
- **Failure scenario:** In Eligian: `on event "timeline-complete" action again() [ broadcastEvent([5], "timeline-seek-request") ]`, which `eligian check` accepts. On a `loop` timeline nothing plays for almost a whole duration, and it gets worse at every end. Without `loop` the presentation stops at 0.
- **Proof:** `pnpm exec tsx .audit/2026-12-30/repro/eligius-engine/r.ts seekend` (Eligius 4.10.1, 1 s timeline, seek to 0.5 at the end). With `loop` the positions after 1 are 0, -0.9, -0.8 … -0.1, 0, 0.1, and after the next end -1.9. Without: `stopped`, position 0. The media source in Chromium, `node .audit/2026-12-30/repro/verify-b/web/engine.mjs` (2 s of audio, seek to 1 at the end): with `loop` it plays on from 0, without it stands `stopped` at 0.
- **Direction:** Let the RAF and video sources stop their end handling when a callback moved them or changed their state (for RAF: when the session is another one). That keeps `engine.seek` synchronous on an idle engine. Deferring the seek by a microtask, as `navigate` does, would change that for every caller, and a source without `loop` would already have stopped. Fix together with F117.

### The preview renames the uri of a video or audio timeline but not the navigation to it, so the click does nothing

- **Status:** Fixed (76cebec)
- **Id:** F163
- **Location:** [packages/extension/src/extension/preview/MediaResolver.ts:35](../../packages/extension/src/extension/preview/MediaResolver.ts#L35), [packages/extension/src/extension/preview/MediaResolver.ts:127](../../packages/extension/src/extension/preview/MediaResolver.ts#L127), [packages/extension/src/extension/preview/PreviewPanel.ts:512](../../packages/extension/src/extension/preview/PreviewPanel.ts#L512), [packages/cli/src/bundler/asset-collector.ts:340](../../packages/cli/src/bundler/asset-collector.ts#L340), [packages/language/src/compiler/transformers/navigate-operations.ts:131](../../packages/language/src/compiler/transformers/navigate-operations.ts#L131)
- **Category:** architecture, medium
- **Description:** The bundler has an exact list of the places in a config that hold a file, and says on purpose that `timeline.uri` is an identifier and not a file. The preview guesses by property name and extension, and its list of names contains `uri`. It replaces the uri of a timeline `from "./intro.webm"` by a webview address, while the generated navigate action still broadcasts the original path in `eventArgs`. `PreviewPanel` already keeps a map between the two uris to repair *Preview from here*. (What else the two models do not share, images and `loadJson`, is F146.)
- **Failure scenario:** `on click "#box" navigate "film"`, with `film` a video or audio timeline, works in the bundle and in `eligian dev`, and does nothing in the preview.
- **Proof:** `.audit/2026-12-30/repro/F163/v.eligian`. The real MediaResolver on its compiled config (`node .audit/2026-12-30/repro/F146/mr.out.cjs <path>/v.json`) gives the timeline the uri `webview:///…/intro.webm`; the action keeps `["./intro.webm",0]`. To see what the engine does with that, I built the bundle, changed only this uri in a copy, and clicked in Chromium (`node .audit/2026-12-30/repro/F163/click.cjs`). The bundle as built goes to `./intro.webm`. The copy stays on `home` and logs `EligiusEngine.switchTimeline('./intro.webm'): unknown timeline URI`. It was not run in VS Code itself.
- **Direction:** Do not touch `timeline.uri` in the preview: Eligius plays from `positionSource.sources`, which is mapped separately. Then the uri map in `PreviewPanel` is not needed any more. Best done with the shared walker of F146.

### Every tree walk lists the nested operation blocks by hand, and the walks for recursion and block pairing miss with

- **Status:** Open
- **Id:** F166
- **Location:** [packages/language/src/validators/action-validator.ts:209](../../packages/language/src/validators/action-validator.ts#L209), [packages/language/src/validators/control-flow-pairing.ts:46](../../packages/language/src/validators/control-flow-pairing.ts#L46), [packages/language/src/eligian.langium:435](../../packages/language/src/eligian.langium#L435), [packages/language/src/dataflow/operation-dataflow.ts:329](../../packages/language/src/dataflow/operation-dataflow.ts#L329), [packages/language/src/utils/automatic-lists.ts:148](../../packages/language/src/utils/automatic-lists.ts#L148), [packages/language/src/utils/operation-list-owner.ts:14](../../packages/language/src/utils/operation-list-owner.ts#L14), [packages/language/src/validators/operation-call/canvas-placement-validator.ts:22](../../packages/language/src/validators/operation-call/canvas-placement-validator.ts#L22), [packages/language/src/validators/operation-call/frame-parameter-validator.ts:57](../../packages/language/src/validators/operation-call/frame-parameter-validator.ts#L57), [packages/language/src/lsp/move-to-init-fix.ts:84](../../packages/language/src/lsp/move-to-init-fix.ts#L84), [packages/language/src/eligian-scope-provider.ts:578](../../packages/language/src/eligian-scope-provider.ts#L578)
- **Category:** architecture, medium
- **Description:** Which statements hold operations (`if`, `else`, `for`, `with`), and which lists belong to an action, event, sequence item, stagger or lifecycle block, is written out again in each validator, quick fix and analysis. When `with` was added, the dataflow and the owner lookup learned it; the recursion check and the pairing check did not. The earlier audit fixed the pairing check once before, for `if` and `for`, by adding those two cases.
- **Failure scenario:** Two actions that call each other inside `with` pass `check` and compile, and the presentation fails with a stack overflow. An unclosed `when` inside `with` gets no `control_flow` error from the validator or the compiler; only the Eligius lint reports it, as `eligius-E101`.
- **Proof:** Programs in `.audit/2026-12-30/repro/F166/`. `with.eligian` (`action a() [ with "#box" { b() } ]`, `action b() [ with "#box" { a() } ]`): `eligian check` gives 0 errors, it compiles, and `eligian smoke` fails with `Maximum call stack size exceeded`. `nowith.eligian`, without `with`: the error `recursive_action_call`. `when.eligian` (`with "#box" { when("1 == 1") addClass("on") }`): it compiles, and `check --no-lint` gives 0 errors. `when2.eligian`, without `with`: the error `control_flow`.
- **Direction:** Add `with` to both walks at once. Then one module that describes the operation lists of the AST nodes (owner, property, start or end, nested statements) and offers a walk over the calls and one over the lists. The validators, dataflow, scope provider and quick fixes use it. A test compares its table with the grammar's properties of type `OperationStatement[]`, so that a new block cannot be forgotten.

### A missing name or condition in a half-typed program makes validators and editor features throw, with up to 22 'An error occurred during validation' errors

- **Status:** Fixed (b1a435b)
- **Id:** F003
- **Location:** [packages/language/src/utils/operation-call-utils.ts:21](../../packages/language/src/utils/operation-call-utils.ts#L21), [packages/language/src/utils/action-scope.ts:91](../../packages/language/src/utils/action-scope.ts#L91), [packages/language/src/utils/library-host-names.ts:88](../../packages/language/src/utils/library-host-names.ts#L88), [packages/language/src/dataflow/operation-dataflow.ts:565](../../packages/language/src/dataflow/operation-dataflow.ts#L565), [packages/language/src/type-system-typir/eligian-type-system.ts:469](../../packages/language/src/type-system-typir/eligian-type-system.ts#L469), [packages/language/src/lsp/call-signature.ts:82](../../packages/language/src/lsp/call-signature.ts#L82), [packages/language/src/type-system-typir/validation/control-flow-validation.ts:74](../../packages/language/src/type-system-typir/validation/control-flow-validation.ts#L74), [packages/language/src/type-system-typir/validation/control-flow-validation.ts:135](../../packages/language/src/type-system-typir/validation/control-flow-validation.ts#L135)
- **Category:** bug, medium
- **Description:** After a syntax error the parser can return a call without `operationName`, an import entry without `action`, and an `if` or `for` without condition or collection. The generated types say these are always there, so the code reads them without a guard. Every check that does so throws and becomes a `validation-exception` diagnostic next to the one useful syntax error. For the import entry the scope itself throws, so no call in the file resolves.
- **Failure scenario:** (1) Delete the action name in `on click "#t" run show("#t")` to type another: 22 extra errors, and outline, inlay hints, hover, completion and Go to Definition throw. The same with `stagger 1s ["#t"] with ("#t") for 1s`. (2) `import { as x } from "./lib.eligian"`: 14 extra errors over the whole file. (3) `if` or `for` at the end of an action body, or `if () { }`: one extra error with an empty reason.
- **Proof:** `node packages/cli/bin/cli.js check` on `.audit/2026-12-30/repro/F003/run.eligian`: one syntax error and 22 'Cannot read properties of undefined'; on `importas.eligian`: one and 14. `.audit/2026-12-30/repro/F003/count.ts` shows the features that throw for (1) and the errors of (3); `refs.ts` shows `selectElement`, `addClass` and `one` failing with the same TypeError for (2).
- **Direction:** Let `getOperationCallName` return an empty string when the reference is missing, use optional access in the readers of `.operationName.ref` and `.action.$refText`, and skip calls and import entries without a name. Return early in the two control-flow rules when the condition or collection is missing. A test that deletes tokens from a program can require that no `validation-exception` appears.

### Quick fix 'Move to init' attaches the canvas to the wrong element when the selection comes from a constant

- **Status:** Fixed (09812a6)
- **Id:** F007
- **Location:** [packages/language/src/lsp/move-to-init-fix.ts:115](../../packages/language/src/lsp/move-to-init-fix.ts#L115), [packages/language/src/lsp/move-to-init-fix.ts:186](../../packages/language/src/lsp/move-to-init-fix.ts#L186), [packages/language/src/lsp/move-to-init-fix.ts:198](../../packages/language/src/lsp/move-to-init-fix.ts#L198), [packages/language/src/lsp/move-to-init-fix.ts:205](../../packages/language/src/lsp/move-to-init-fix.ts#L205)
- **Category:** bug, medium
- **Description:** `selectionAt` only looks at `selectElement` calls with a string literal. A nearer `selectElement(@stage)` is skipped, and the fix takes an older literal or the literal of the end block. The fix is marked as preferred. Spec 060 FR-025 (phase 2) allows a program-level constant as the selector and says that a name local to the event makes the call not movable; neither is done for `selectElement`. Step 3 of the same FR speaks of the nearest *literal*, so its wording needs the correction too.
- **Failure scenario:** With `const stage = "#stage"`, the event `at 0s..5s [ selectElement(@stage) addController("CanvasController", "R", "t") ] [ selectElement("#other") removeClass("x") ]` becomes `init [ selectElement("#other") addController(…) ]`. Nothing tells the author that the canvas moved to another element.
- **Proof:** `node_modules/.bin/tsx .audit/2026-12-30/repro/F007/fix.ts` applies the fix to three programs. Selected element after the fix: `#other` instead of `@stage`; `#first` instead of `@stage`; `#first` where a local `const` was selected (no fix should be offered there).
- **Direction:** Take the nearest earlier `selectElement`, whatever its argument is. Use its source text when it is a literal or a program-level constant, and offer no fix otherwise. Do the same for the sibling list.

### Completing a timeline or route name inside an existing string with spaces leaves the rest of the old name behind

- **Status:** Fixed (31994ff)
- **Id:** F008
- **Location:** [packages/language/src/lsp/timeline-symbols.ts:129](../../packages/language/src/lsp/timeline-symbols.ts#L129), [packages/language/src/lsp/timeline-symbols.ts:136](../../packages/language/src/lsp/timeline-symbols.ts#L136), [packages/language/src/lsp/timeline-symbols.ts:161](../../packages/language/src/lsp/timeline-symbols.ts#L161), [packages/language/src/completion/route-name-completion.ts:37](../../packages/language/src/completion/route-name-completion.ts#L37), [packages/language/src/completion/route-name-completion.ts:53](../../packages/language/src/completion/route-name-completion.ts#L53)
- **Category:** bug, medium
- **Description:** `stringTokenRange` looks for the closing quote with `[^"\s]*"`, which stops at a space. When the text after the cursor has a space, only the text before the cursor is replaced. Route names use the same helper.
- **Failure scenario:** With the cursor right after the opening quote in `navigate "My Chapter One"`, accepting `My Chapter One` gives `navigate "My Chapter One"My Chapter One"`, a syntax error.
- **Proof:** `node_modules/.bin/tsx .audit/2026-12-30/repro/F008/provider.ts` asks the real completion provider and applies its edit. Results: `navigate "My Chapter One"My Chapter One"`, `navigate "My Chapter One"Chapter One"` (cursor in the middle), `navigate to route "part two"part two"` and `navigateToRoute("part two"part two")`, each with 4 to 6 parser errors. A one-word name is replaced correctly.
- **Direction:** Take the end from the string token in the CST when the cursor is in a complete string. Keep the text rule only for a quote that is not closed.

### eligian fmt writes mixed line endings into a file with CRLF

- **Status:** Fixed (0a715fd)
- **Id:** F010
- **Location:** [packages/language/src/lsp/format-source.ts:44](../../packages/language/src/lsp/format-source.ts#L44), [packages/language/src/lsp/format-source.ts:49](../../packages/language/src/lsp/format-source.ts#L49), [packages/cli/src/fmt.ts:116](../../packages/cli/src/fmt.ts#L116), [packages/cli/src/fmt.ts:122](../../packages/cli/src/fmt.ts#L122)
- **Category:** bug, medium
- **Description:** The edits of the formatter contain `\n`, and `formatSource` applies them to the source as they are. In a CRLF file the changed lines get LF and the others keep CRLF. An editor normalises edits to the line ending of the document; `eligian fmt --write` writes the text to disk directly.
- **Failure scenario:** A Windows project without an `eol` rule in `.gitattributes` gets files with mixed line endings after `eligian fmt --write`. A second run reports them as formatted, so they stay mixed.
- **Proof:** .audit/2026-12-30/repro/F010/a.eligian is `action f()   [\r\n  fadeIn(1)\r\n      fadeOut(2)\r\n]\r\n`. After `node packages/cli/bin/cli.js fmt --write` on a copy (b.eligian), `od -c` shows `action f() [\r\n  fadeIn(1)\n  fadeOut(2)\r\n]\r\n`. `fmt --check` then says `All 1 file formatted`.
- **Direction:** Apply the line ending of the source to the formatted text in `formatSource`, so the MCP tool gets it too. `packages/cli/src/agents.ts` (`eolOf`, `withEol`) has the logic, but the language package cannot import from the CLI: move the two helpers to shared-utils, or write the two lines there.

### Completion inside the quotes of `on event "..."` and `topic "..."` never offers an event or a topic

- **Status:** Fixed (31994ff)
- **Id:** F014
- **Location:** [packages/language/src/eligian-completion-provider.ts:251](../../packages/language/src/eligian-completion-provider.ts#L251), [packages/language/src/completion/context.ts:319](../../packages/language/src/completion/context.ts#L319), [packages/language/src/completion/event-completion-handler.ts:41](../../packages/language/src/completion/event-completion-handler.ts#L41), [packages/language/src/completion/event-completion-handler.ts:153](../../packages/language/src/completion/event-completion-handler.ts#L153), [packages/language/src/__tests__/event-action-integration/event-name-completion.spec.ts:20](../../packages/language/src/__tests__/event-action-integration/event-name-completion.spec.ts#L20), [LANGUAGE_SPEC.md:2131](../../LANGUAGE_SPEC.md#L2131)
- **Category:** bug, medium
- **Description:** The provider calls `detectContext` with the start of the token, which is the opening quote. `isInEventNameString` needs an offset after that quote, so it is false in a real request. The branch for 'after on event' runs instead, and Langium drops its items because it matches the typed text with its quote (`"lang`) against `language-change`. The branch for inside the string is therefore not reached; its integration spec is `describe.skip`. LANGUAGE_SPEC section 5.11 shows `on event "|"` as the way to use it.
- **Failure scenario:** Type `on event "` (the editor closes the quote) and press Ctrl+Space: no events. The same for a topic. Without a quote it works.
- **Proof:** `.audit/2026-12-30/repro/F014/ev.ts` (`pnpm exec tsx`) asks the real completion provider: 0 items for `on event "|"`, `on event "lang|"` (with and without an action after it) and `on event "a" topic "na|" action h() [ … ]`. An unclosed `on event "|` gives 85 items that start with operations (`addClass`). `on event lang|` gives `language-change`. The log of the matcher shows `"lang` against `language-change`: false.
- **Direction:** Handle both strings in `getCompletion` with the real cursor offset, as route names and key names are, and enable the skipped spec. The branch that becomes reachable replaces the whole definition: when it already has a body, replace only the name.

### A presentation title with a double quote or a backslash makes `eligian init` write a wrong program

- **Status:** Fixed (0a715fd)
- **Id:** F015
- **Location:** [packages/language/src/starters/starters.ts:257](../../packages/language/src/starters/starters.ts#L257), [packages/language/src/starters/starters.ts:525](../../packages/language/src/starters/starters.ts#L525), [packages/language/src/starters/starters.ts:604](../../packages/language/src/starters/starters.ts#L604)
- **Category:** bug, medium
- **Description:** The blank, video and library starters put the title into `timeline "${title}"` without escaping. The same code serves `eligian init --title`, the MCP tool `eligian_init` and the extension's *New Presentation* command, where the title is free text. The command reports success. The chapters starter is not affected.
- **Failure scenario:** `eligian init demo --template blank --title 'Say "Hi"'` writes a program that does not parse. A title with `\n` in it, such as `C:\new`, passes the check, but the timeline's name then has a line break in it.
- **Proof:** Run in `.audit/2026-12-30/repro/F015/` with `node packages/cli/bin/cli.js`. `check` after `init --title 'Say "Hi"'`: 14 errors for blank, 17 for video, 11 for library, the first `Expected 'in' here, but found 'Hi'`; chapters is clean. Title `Say \`: 16 errors. Title `C:\new`: clean, and the compiled config has `"uri": "C:\new"`, which is a line break in JSON.
- **Direction:** Write the title as an escaped DSL string in these three templates, and add a title with a quote and a backslash to `starters.spec.ts` and `init.spec.ts`.

### Accepting a class or id completion in the middle of a selector deletes the rest of the selector

- **Status:** Fixed (31994ff)
- **Id:** F020
- **Location:** [packages/language/src/css/css-completion.ts:190](../../packages/language/src/css/css-completion.ts#L190), [packages/language/src/css/css-completion.ts:196](../../packages/language/src/css/css-completion.ts#L196)
- **Category:** bug, medium
- **Description:** `provideSelectorCompletions` starts the edit after the last `.` or `#` before the cursor and ends it at the closing quote of the whole string. That is only right when the name is the last thing in the selector. What is left is often a valid selector that matches other elements, so no warning follows.
- **Failure scenario:** In `selectElement("#he|ro .btn")`, accepting `hero` gives `selectElement("#hero")`. The same for `selectElement("#| .btn")`, when somebody puts an id in front of an existing selector.
- **Proof:** `.audit/2026-12-30/repro/F020/lsp.ts` (`pnpm exec tsx`) asks the real completion provider and applies the text edit: both inputs become `selectElement("#hero")`.
- **Direction:** End the edit at the end of the identifier under the cursor (the span from `parseSelectorIdentifiers`, or the next character that is not a name character).

### css-invalid-value says that browsers ignore relative colors such as rgb(from red r g b / 50%), which they support

- **Status:** Fixed (0a715fd)
- **Id:** F022
- **Location:** [packages/language/src/css/css-check.ts:151](../../packages/language/src/css/css-check.ts#L151), [packages/language/src/css/css-check.ts:154](../../packages/language/src/css/css-check.ts#L154)
- **Category:** bug, medium
- **Description:** The header of css-check.ts promises that what may be right is left alone, because css-tree is behind the newest browsers. The only guard on values is for functions css-tree does not know by name. A known function with newer syntax is matched against the old syntax and fails. Typed `attr()` and `calc-size()` go the same way.
- **Failure scenario:** An author or a coding agent that follows the warning removes CSS that works. With `--max-warnings 0` the check fails on it.
- **Proof:** `node packages/cli/bin/cli.js check` on `.audit/2026-12-30/repro/F022/rel/main.eligian`: two warnings, 'Invalid value 'rgb(from red r g b/50%)' for 'color': browsers ignore it. It takes: <color>.' and one for `hsl(from teal h s l / 0.5)`. `.audit/2026-12-30/repro/F022/check.ts` gives the same for `oklch(from red l c h)`, `width: calc-size(auto, size)` and `width: attr(data-w px)`. `.audit/2026-12-30/repro/F022/chrome.mjs`: Chromium 159 supports all five and computes the colors. It does not support `white-space: collapse balance`, which the finding first named too, so that warning is right. Other browsers were not run.
- **Direction:** Extend css-tree's lexer (`fork` with own types and properties) for the syntax it lacks, first of all relative colors. Until then, skip a value with a color function that starts with `from`, and `attr()` and `calc-size()`.

### Three models of where a class or selector string stands: hover and completion disagree with Go to Definition and validation

- **Status:** Fixed (caf93f1)
- **Id:** F023
- **Location:** [packages/language/src/css/hover-detection.ts:48](../../packages/language/src/css/hover-detection.ts#L48), [packages/language/src/css/context-detection.ts:47](../../packages/language/src/css/context-detection.ts#L47), [packages/language/src/lsp/css-navigation.ts:67](../../packages/language/src/lsp/css-navigation.ts#L67), [packages/language/src/lsp/css-navigation.ts:145](../../packages/language/src/lsp/css-navigation.ts#L145), [packages/language/src/css/css-hover.ts:166](../../packages/language/src/css/css-hover.ts#L166), [packages/language/src/css/parameter-roles.ts:63](../../packages/language/src/css/parameter-roles.ts#L63), [packages/language/src/css/css-operations.ts:35](../../packages/language/src/css/css-operations.ts#L35)
- **Category:** duplication, medium
- **Description:** `cssUses` in css-navigation.ts knows every position: arguments by role, `with`, `target`, interactions and timeline containers. hover-detection.ts decides the same by operation name only. context-detection.ts does it a third way: by role for action calls, by operation name for operations, and nothing outside a call. The place of the rule is also looked up twice: Go to Definition uses the rule's own file, hover shows the importing stylesheet with the line number of the imported one.
- **Failure scenario:** (1) No CSS hover on `btn` in `with "#hero .btn" { }` or on `hero` in `show("#hero")`, where Go to Definition works. (2) No class or id completion in `with "#he|"` and `target "#he|"`, although validation says 'Did you mean: hero?' there. (3) Hover names a line that the file does not have.
- **Proof:** `.audit/2026-12-30/repro/F023/def.ts` runs hover and `cssDefinitions` on the same positions. `.btn` is on line 3 of theme.css, which main.css (2 lines) imports: definition `theme.css:3`, hover `main.css:3`. In `with`: definition `theme.css:3`, hover undefined. In `show("#hero")`: definition `theme.css:4`, hover only the signature of `show`. `.audit/2026-12-30/repro/F020/lsp.ts` shows (2): no CSS items, and the diagnostic.
- **Direction:** Build hover on `cssUseAt` and on the registry's rule location with its `filePath`, and let completion ask one shared function for the role of the string under the cursor. It has to work on a half-typed string too, so share the decision about the role, not `cssUses` as it is. Then hover-detection.ts and the two sets of operation names can go where the role covers them.

### An operation called directly as a sequence item or in `stagger … with` is accepted and compiles to a config that fails

- **Status:** Fixed (b4afb63)
- **Id:** F026
- **Location:** [packages/language/src/validators/operation-call/operation-existence-validator.ts:148](../../packages/language/src/validators/operation-call/operation-existence-validator.ts#L148), [packages/language/src/validators/operation-call/operation-existence-validator.ts:39](../../packages/language/src/validators/operation-call/operation-existence-validator.ts#L39), [packages/language/src/validators/operation-call/operation-existence-validator.ts:85](../../packages/language/src/validators/operation-call/operation-existence-validator.ts#L85), [packages/language/src/eligian.langium:783](../../packages/language/src/eligian.langium#L783), [packages/language/src/compiler/transformers/timeline-transformer.ts:444](../../packages/language/src/compiler/transformers/timeline-transformer.ts#L444)
- **Category:** bug, medium
- **Description:** Only actions can be called directly in a timeline, and `operation-in-timeline-event` says so for `at … selectElement()`. `isDirectTimelineCall` knows only the call of a `TimedEvent`, not that of a sequence item or a stagger. There a built-in operation passes, and the compiler emits a `requestAction` for an action with the operation's name, which does not exist.
- **Failure scenario:** `sequence { selectElement("#b") for 2s }` compiles with exit code 0. Nothing is selected when it plays, only an engine error.
- **Proof:** In .audit/2026-12-30/repro/validators, stag.eligian (sequence) and stagop.eligian (stagger and sequence): `check --no-lint` 0 errors, the compile succeeds, `smoke` fails with `requestAction: could not retrieve action 'selectElement'`. A normal `check` does fail, with `eligius-E310`, whose text is about config paths and `actions[].name`.
- **Direction:** Let `isDirectTimelineCall` also return true for a call that is the `actionCall` of a `SequenceItem` or `StaggerBlock` (not for calls in their inline blocks). The existing error and suggestions then apply. Several specs use operations in this place for brevity (`typir-time-units.spec.ts:95`), so expect to adjust tests.

### In a long-running process a removed `locales` import keeps validating translation keys

- **Status:** Fixed (6f50325)
- **Id:** F027
- **Location:** [packages/language/src/validators/program/asset-import-validator.ts:264](../../packages/language/src/validators/program/asset-import-validator.ts#L264), [packages/language/src/validators/program/asset-import-validator.ts:332](../../packages/language/src/validators/program/asset-import-validator.ts#L332), [packages/language/src/validators/operation-call/label-parameter-validator.ts:39](../../packages/language/src/validators/operation-call/label-parameter-validator.ts#L39), [packages/language/src/validators/operation-call/label-parameter-validator.ts:271](../../packages/language/src/validators/operation-call/label-parameter-validator.ts#L271), [packages/language/src/compiler/pipeline/check.ts:250](../../packages/language/src/compiler/pipeline/check.ts#L250), [packages/language/src/compiler/pipeline/check.ts:261](../../packages/language/src/compiler/pipeline/check.ts#L261)
- **Category:** bug, medium
- **Description:** `checkLocalesImports` registers the locales file of a document in the label registry, but returns early when there is no import and never removes the registration. `withLoadedDocuments` clears the CSS registry per document before and after a check, not the label registry. The services live across calls, so in `eligian mcp` a later check of the same file uses the locales of an earlier version. The language server clears the import itself (packages/extension/src/language/main.ts:190).
- **Failure scenario:** An agent removes the `locales` import and calls `eligian_check` again. It is told `ok: true`, while `eligian check` on the same file gives an error and the program does not compile.
- **Proof:** `node .audit/2026-12-30/repro/F027/mcp.mjs` calls `eligian_check` three times in one `eligian mcp` process on the same file: without the import `ok: false`, `no_labels_import`; with it `ok: true`; without it again `ok: true`, 0 errors. `eligian check` in a new process gives `no_labels_import` for that text. `.audit/2026-12-30/repro/validators/stale.ts` shows the same with `checkFiles`.
- **Direction:** Clear the document's entry in the label registry where `withLoadedDocuments` clears the CSS registry. Clear the validator's `initializedLabelDocuments` with it, or remove that set (F028).

### The locales file is loaded by three pieces of code that report the same fault twice and disagree

- **Status:** Fixed (15ba9ba)
- **Id:** F028
- **Location:** [packages/language/src/validators/program/asset-import-validator.ts:252](../../packages/language/src/validators/program/asset-import-validator.ts#L252), [packages/language/src/validators/program/asset-import-validator.ts:110](../../packages/language/src/validators/program/asset-import-validator.ts#L110), [packages/language/src/validators/operation-call/label-parameter-validator.ts:265](../../packages/language/src/validators/operation-call/label-parameter-validator.ts#L265), [packages/language/src/asset-loading/compiler-integration.ts:228](../../packages/language/src/asset-loading/compiler-integration.ts#L228)
- **Category:** duplication, medium
- **Description:** `checkAssetLoading` checks that the file exists, parses it and validates its schema. `checkLocalesImports` does the first two again with its own codes and without the schema. `ensureLabelsImportsRegistered` is a third, synchronous copy that swallows every error. Its reason, that validators run in any order, does not hold: Langium goes through the nodes from the root and awaits each check, so the checks of the Program are done before those of the calls below it.
- **Failure scenario:** One broken file gives two diagnostics with different codes, plus the untrue message that no locales are imported. For a file with the locale code `xx` the copies disagree: the asset loader rejects it, and the label check still suggests keys from it.
- **Proof:** `node packages/cli/bin/cli.js check` in .audit/2026-12-30/repro/validators. loc_missing.eligian: `locales-import-error`, `missing_labels_file` and `no_labels_import`. loc_bad.eligian (invalid JSON): the error `locales-import-error`, the warning `locales-parse-failed` with the same text, and `no_labels_import`. loc_schema.eligian: `locales-import-error` for `xx`, and `Unknown translation key: 'nav.c'. Did you mean: 'nav.a'?` from that same file.
- **Direction:** Load, validate and register the locales in one place and report each fault once. Keep the code `missing_labels_file` and its data, which the quick fix needs. Remove `ensureLabelsImportsRegistered`, and do not report `no_labels_import` when there is an import whose file is broken. Codes disappear from the output, so this is a breaking change for who matches on them. Do it together with F031 and F027.

### `on event` with a custom event is an error when a library action or a constant broadcasts it

- **Status:** Fixed (5905915)
- **Id:** F030
- **Location:** [packages/language/src/validators/event-action-validator.ts:151](../../packages/language/src/validators/event-action-validator.ts#L151), [packages/language/src/validators/event-action-validator.ts:183](../../packages/language/src/validators/event-action-validator.ts#L183), [packages/language/src/utils/automatic-lists.ts:112](../../packages/language/src/utils/automatic-lists.ts#L112), [packages/language/src/validators/route-references.ts:63](../../packages/language/src/validators/route-references.ts#L63), [packages/language/src/eligian-scope-provider.ts:254](../../packages/language/src/eligian-scope-provider.ts#L254)
- **Category:** bug, medium
- **Description:** A custom event name is accepted only when the same document has a `broadcastEvent` with that name as a string literal. A broadcast in an imported library action, or with a constant as the name, is not seen, and a program that works gets a blocking error. A host module can broadcast on the eventbus too, and nothing can declare that. A comment in the code states the limit to literals, but an error for what the check cannot know is still wrong.
- **Failure scenario:** The library has `action shout() [ broadcastEvent([], "my-done") ]`, the program calls `shout` and has `on event "my-done" action done() [ … ]`. It does not compile: `Unknown event name: 'my-done'`. The way around it is a dummy action with a literal broadcast.
- **Proof:** `check` on libevent.eligian and constevent.eligian in .audit/2026-12-30/repro/validators gives `unknown_event_name` for both. That these programs do work: probe.eligian and probe-const.eligian in .audit/2026-12-30/repro/F030 add an action that is never called, with a literal broadcast, and `smoke` then shows the handler running (`Error in eventbus listener for "my-done": HANDLER RAN`, thrown on purpose by the handler). probe-without.eligian has an `extensions` import but not that action, and is rejected.
- **Direction:** Collect the broadcast names with `constantString` over the program and the library calls it reaches (`getLibraryCalls`). Report a warning instead of an error when a broadcast name cannot be known or the program has an `extensions` import, as unknown DOM events already do.

### A relative duration or delay in sequence and stagger is accepted and compiles to absurd times

- **Status:** Fixed (424f928)
- **Id:** F032
- **Location:** [packages/language/src/type-system-typir/validation/event-validation.ts:133](../../packages/language/src/type-system-typir/validation/event-validation.ts#L133), [packages/language/src/type-system-typir/validation/event-validation.ts:163](../../packages/language/src/type-system-typir/validation/event-validation.ts#L163), [packages/language/src/type-system-typir/validation/event-validation.ts:164](../../packages/language/src/type-system-typir/validation/event-validation.ts#L164), [packages/language/src/type-system-typir/validation/event-validation.ts:79](../../packages/language/src/type-system-typir/validation/event-validation.ts#L79), [packages/language/src/compiler/transformers/timeline-transformer.ts:393](../../packages/language/src/compiler/transformers/timeline-transformer.ts#L393), [packages/language/src/compiler/transformers/timeline-transformer.ts:553](../../packages/language/src/compiler/transformers/timeline-transformer.ts#L553), [packages/language/src/compiler/transformers/timeline-transformer.ts:560](../../packages/language/src/compiler/transformers/timeline-transformer.ts#L560)
- **Category:** bug, medium
- **Description:** `at 10s for +2s` is the error `event-duration-relative`. For the duration of a sequence item, and for the delay and duration of a stagger, the rule skips a relative time silently. The compiler then adds the current time to the literal, so the length becomes start + 2s.
- **Failure scenario:** After `at 0s..10s`, `sequence { show("#a") for +2s show("#a") for +2s }` runs 10..22 and 22..46 instead of 10..12 and 12..14.
- **Proof:** .audit/2026-12-30/repro/lang-types/rel.eligian: `check` gives 0 errors and the compiled ranges are 0..10, 10..22, 22..46, 46..93 and 92.2..139.2 (the last two from `stagger +200ms ["#a", "#app"] with show() for +1s`). .audit/2026-12-30/repro/F032/at.eligian, with `at 10s for +2s`, gives the error.
- **Direction:** Use `containsRelativeTime` for these three times and report the error of `at … for`, in the validator and in the compiler. Tests to adjust: `typir-time-units.spec.ts:95` expects silence, `time-resolver.spec.ts:47` resolves such a sequence, and `formatter.spec.ts:131` only formats one. A sequence that starts at 0s happens to compile to the right first item today, so this rejects some programs that work.

### The dataflow analysis drops what a for body erases, so a certain runtime crash passes the check

- **Status:** Fixed (09812a6)
- **Id:** F034
- **Location:** [packages/language/src/dataflow/operation-dataflow.ts:345](../../packages/language/src/dataflow/operation-dataflow.ts#L345), [packages/language/src/dataflow/operation-dataflow.ts:347](../../packages/language/src/dataflow/operation-dataflow.ts#L347), [packages/language/src/dataflow/operation-dataflow.ts:343](../../packages/language/src/dataflow/operation-dataflow.ts#L343), [specs/047-operation-dataflow/spec.md:79](../../specs/047-operation-dataflow/spec.md#L79)
- **Category:** bug, medium
- **Description:** A `for` body is walked once on a copy of the state, and the copy is thrown away. Spec 047 chose this on purpose, because the body may run zero times. That reason holds for properties the body adds, not for properties it erases: an `if` may also not run, and there an erasure does count. The engine keeps one operationData through all iterations, so an erasure is missed both after the loop and in the next iteration.
- **Failure scenario:** `selectElement("#app") for (x in [1]) { clearOperationData() } addClass("on")` passes `eligian check` and fails when it plays.
- **Proof:** In .audit/2026-12-30/repro/lang-types: loop2.eligian (above) and loop3.eligian (`for (x in ["a", "b"]) { addClass("on") clearOperationData() }`) give 0 errors in `check`. `smoke` fails on both with `start operation addClass: Cannot read properties of undefined (reading 'addClass')`. if3.eligian, the same with `if (true)`, gives `erased-property-access` in `check`.
- **Direction:** Merge the state after the body with the state before it, as for an `if` without `else`, and walk the body a second time from the merged state for the later iterations. Correct the sentence in spec 047.

### validateControlFlowPairing is a weaker copy of Eligius' findFlowControlProblems: crossed blocks and a second otherwise compile without an error

- **Status:** Open
- **Id:** F039
- **Location:** [packages/language/src/compiler/operations/validation/control-flow.ts:37](../../packages/language/src/compiler/operations/validation/control-flow.ts#L37), [packages/language/src/validators/control-flow-pairing.ts:44](../../packages/language/src/validators/control-flow-pairing.ts#L44), eligius:src/operation/helper/flow-control-structure.ts:48, eligius:src/lint.ts:26
- **Category:** duplication, medium
- **Description:** Eligian counts `when` / `endWhen` and `forEach` / `endForEach` on two separate stacks. It does not see blocks that cross, an `otherwise` inside a `forEach`, or a second `otherwise`. Eligius has the same rules on one stack, finds all of these and exports the function from `eligius/lint`, also in the installed 4.10.1. `checkList` also does not go into `with { … }`. `eligian check` reports these cases only through the Eligius lint; a compile and `check --no-lint` say nothing.
- **Failure scenario:** `when("1==2") forEach(["a","b"]) log() endWhen() log() endForEach()` compiles with exit code 0 and fails when it plays.
- **Proof:** Programs in .audit/2026-12-30/repro/F039. crossed, second, inforeach and with.eligian all print `Compiled`, exit 0 and have 0 errors with `check --no-lint`; `check` gives lint errors for each. `smoke` fails on crossed and on inforeach (`endWhen: Cannot read properties of undefined (reading 'newIndex')`); second and with play, with the warning that this becomes a configuration error in the next major version of Eligius. ok.eligian, an unclosed `when` outside `with`, is rejected by the compiler.
- **Direction:** Let `checkList` call `findFlowControlProblems`, put each problem on the call at its index, and also visit the body of a `with`. Mind the bundle: `@eligian/language/eligius-lint` is a separate bundle so that the package root does not carry the resolver, and importing only this function from `eligius/lint` still adds about 87 KB minified (.audit/2026-12-30/repro/F039/size.mjs). Better: let Eligius export it from an entry without the resolver first. Programs with a second `otherwise`, or an unclosed `when` in a `with`, compile and play today and would then be rejected.

### A const that refers to a later const is not folded, so arithmetic on it is rejected and the editor shows no error

- **Status:** Fixed (5905915)
- **Id:** F043
- **Location:** [packages/language/src/compiler/constant-folder.ts:131](../../packages/language/src/compiler/constant-folder.ts#L131), [packages/language/src/compiler/constant-folder.ts:139](../../packages/language/src/compiler/constant-folder.ts#L139), [packages/language/src/compiler/expression-evaluator.ts:171](../../packages/language/src/compiler/expression-evaluator.ts#L171), [packages/language/src/compiler/expression-evaluator.ts:218](../../packages/language/src/compiler/expression-evaluator.ts#L218), [packages/language/src/validators/expression-validator.ts:241](../../packages/language/src/validators/expression-validator.ts#L241)
- **Category:** bug, medium
- **Description:** The compiler evaluates the global consts once, in source order, and skips one that refers to a const further down. That const becomes runtime global data, so arithmetic on it fails with a message about runtime values. LANGUAGE_SPEC.md:337 says that constants, actions and timelines can appear in any order, and no message says that the order matters. The validators use another resolver, `constantsReferencedBy`, which follows the declarations; the comment at expression-validator.ts:241 names the gap.
- **Failure scenario:** `const B = @A + 3`, then `const A = 5`, then `wait(@B * 2)` in an event: 'Arithmetic operator * cannot be applied to runtime values'. With the two const lines swapped it compiles.
- **Proof:** In `.audit/2026-12-30/repro/F043/`: `fwd.eligian` gives compile-transform-error in check and compile; `ordered.eligian` compiles to `wait {"milliseconds":16}`; `noarith.eligian` compiles, with an extra `setData {"$globaldata.B":8}` instead of the inlined 8. `pnpm exec tsx ide.ts` builds `fwd.eligian` with the language services: no diagnostics.
- **Direction:** Build the constant map in the order of the dependencies, following references by declaration with a guard for cycles, and let the compiler and the validators share that one resolver.

### Overlapping compiles that import the same library fail with false errors in the extension

- **Status:** Fixed (0a715fd)
- **Id:** F044
- **Location:** [packages/language/src/compiler/pipeline/library-loader.ts:159](../../packages/language/src/compiler/pipeline/library-loader.ts#L159), [packages/language/src/compiler/pipeline/library-loader.ts:182](../../packages/language/src/compiler/pipeline/library-loader.ts#L182), [packages/language/src/compiler/pipeline/parser.ts:143](../../packages/language/src/compiler/pipeline/parser.ts#L143), [packages/language/src/compiler/pipeline/services.ts:37](../../packages/language/src/compiler/pipeline/services.ts#L37), [packages/extension/src/extension/preview/CompilationService.ts:147](../../packages/extension/src/extension/preview/CompilationService.ts#L147), [packages/extension/src/extension/preview/PreviewPanel.ts:388](../../packages/extension/src/extension/preview/PreviewPanel.ts#L388), [packages/extension/src/extension/commands/compile.ts:162](../../packages/extension/src/extension/commands/compile.ts#L162)
- **Category:** bug, medium
- **Description:** All compiles in one process share one Langium workspace, with library documents by URI. A compile deletes and adds a library again while another uses it, and removes it at its end while the other is still busy. The MCP server has a lock for this (packages/cli/src/mcp/compiler-lock.ts); `compile()` has none. The extension calls it without one from every preview panel and from the Compile command. PreviewPanel.ts keeps the result of the latest run only, and the later run is the one that fails.
- **Failure scenario:** The Compile command, a retry or a second preview while a preview compiles: a valid program gets "Library file not found: '../controls/controls.eligian'".
- **Proof:** `node .audit/2026-12-30/repro/compiler-core/t/conc2.mjs examples/race/film.eligian` (the built language package) starts a second compile of the same file some time after the first. The second failed at 0, 1, 5 and 10 ms, and at 20 ms of a cold start; from 20 ms on, warm, both succeeded. The times depend on the machine. `node .audit/2026-12-30/repro/F044/conc.mjs` compiles two programs that share a library: one after the other is ok, in the same tick the second fails with 'A document with the URI ... is already present'. Not repeated inside VS Code; the callers there were read.
- **Direction:** One permit in the language package around parse, transform and release, and around `checkFiles`, so that every caller is covered. The lock of the MCP server can stay for its queue and recycling, as long as it is another semaphore.

### The CLI and the Compile command drop an error's own hint and guess one from words in the message

- **Status:** Fixed (4875263)
- **Id:** F045
- **Location:** [packages/language/src/compiler/error-reporter.ts:115](../../packages/language/src/compiler/error-reporter.ts#L115), [packages/language/src/compiler/error-reporter.ts:139](../../packages/language/src/compiler/error-reporter.ts#L139), [packages/language/src/compiler/error-reporter.ts:314](../../packages/language/src/compiler/error-reporter.ts#L314), [packages/language/src/compiler/error-reporter.ts:334](../../packages/language/src/compiler/error-reporter.ts#L334), [packages/language/src/errors/formatters.ts:126](../../packages/language/src/errors/formatters.ts#L126), [packages/language/src/errors/formatters.ts:162](../../packages/language/src/errors/formatters.ts#L162), [packages/extension/src/extension/commands/compile.ts:74](../../packages/extension/src/extension/commands/compile.ts#L74), [packages/extension/src/extension/preview/CompilationService.ts:184](../../packages/extension/src/extension/preview/CompilationService.ts#L184)
- **Category:** bug, medium
- **Description:** `formatErrors` ignores `error.hint` for parse, validation, type and transform errors and picks a hint by words in the message. The hint is often wrong, and the hints written where the error is raised never appear. errors/formatters.ts does the same job for the preview and does use `error.hint`. One fixed text is untrue: 'Every program needs exactly one timeline'; several are allowed. `formatErrorWithSnippet`, a second snippet printer, is only called by its spec.
- **Failure scenario:** A doubled const or timeline gets the hint 'Each action must have a unique name within the program.' `action a() [ timeline ]` in a program that has a timeline gets 'Did you forget to define a timeline?'. Compiling a library file prints no hint, although the error has one that says what to do.
- **Proof:** In `.audit/2026-12-30/repro/F045/`: `node packages/cli/bin/cli.js` on `dupconst`, `duptl`, `tl` and `lib.eligian` prints the above. `pnpm exec tsx preview.mts lib.eligian` formats the same error with the preview's formatter and prints 'Hint: Library files must be imported by a main program...'. For `dupconst.eligian` that formatter prints 'Hint: Semantic validation failed', a placeholder of parser.ts:310.
- **Direction:** Use `error.hint`, drop the guesses, and share one formatter between the CLI, the command and the preview. First remove the placeholder hints ('Semantic validation failed'), or they would show up everywhere.

### Parameters are still lost or changed by operations the compiler generates: const with a runtime value, string concatenation, setOperationData

- **Status:** Fixed (28ae944)
- **Id:** F051
- **Location:** [packages/language/src/compiler/transformers/operation-transformer.ts:193](../../packages/language/src/compiler/transformers/operation-transformer.ts#L193), [packages/language/src/compiler/transformers/operation-transformer.ts:792](../../packages/language/src/compiler/transformers/operation-transformer.ts#L792), [packages/language/src/compiler/transformers/runtime-values.ts:170](../../packages/language/src/compiler/transformers/runtime-values.ts#L170), [packages/language/src/compiler/transformers/runtime-values.ts:254](../../packages/language/src/compiler/transformers/runtime-values.ts#L254), [packages/language/src/compiler/transformers/erased-parameters.ts:112](../../packages/language/src/compiler/transformers/erased-parameters.ts#L112)
- **Category:** bug, medium
- **Description:** `preserveErasedParameters` keeps parameters that an operation erases, with three gaps. It does not run for a const declaration, whose `setVariable` erases `name` and `value`. Its own save step is a `setOperationData`, so it destroys a parameter named `properties`. A concatenation writes `$operationdata.result`, and `usesOperationDataResult` does not look for a parameter named `result`. The document map-erased-parameters says that the compiler handles this for the author.
- **Failure scenario:** An action with a parameter `name` or `value` that has a const with a concatenation shows an empty text where it uses the parameter again. `action score(result: string)` with `"Score: " + result` and then `result` shows 'Score: 7' twice. `setStyle(properties)` after another operation call fails at runtime.
- **Proof:** In `.audit/2026-12-30/repro/F051/`: check has 0 errors on all. `pnpm exec tsx run.ts <file>.json 1`: `y1` (`name`) and `value` leave #b empty; `w4` (`result`) shows 'Score: 7' in #b instead of '7'; `w3` (`properties`) gives 'Cannot convert undefined or null to object' in setStyle, in smoke too. `control`, the same as `y1` with a parameter `label`, shows 'on' in #b. Smoke is ok on `y1`, `value` and `w4`.
- **Direction:** Run the preservation for const declarations, count a parameter named `result` as a use of `result`, and save a parameter named `properties` in another way, for example with `setVariable`. One engine test over every property name that the generated operations use would close this kind of error.

### An endable action called in an `at ... for {}` or `at ... if {}` event is started but never ended

- **Status:** Fixed (a5183b9)
- **Id:** F052
- **Location:** [packages/language/src/compiler/transformers/timeline-transformer.ts:978](../../packages/language/src/compiler/transformers/timeline-transformer.ts#L978), [packages/language/src/compiler/transformers/timeline-transformer.ts:988](../../packages/language/src/compiler/transformers/timeline-transformer.ts#L988)
- **Category:** bug, medium
- **Description:** `at 0s..2s hi("#a")` ends an endable action at the end of the range. The event forms with a loop or a condition only fill the start operations, and they have no end block in which an author could write the end part. No diagnostic says so. The documentation says that a call in a start *block* runs the start part only (runtime-scheduling.md:30) and advises the end block of the range, which does not exist here. LANGUAGE_SPEC (6.2) shows this form with action calls and does not mention it.
- **Failure scenario:** `at 0s..2s for (x in ["#a","#b"]) { hi(@@x) }`: the elements keep the class after 2 s, for the rest of the timeline.
- **Proof:** In `.audit/2026-12-30/repro/F052/`: check of `w7.eligian` has 0 errors and no warning about it, and smoke is ok. The compiled endOperations of both events are empty. `pnpm exec tsx run.ts w7.json 1 3`: #b still has `on` at 3 s, one second after its range. In `control.eligian`, the direct call `at 0s..2s hi("#b")` and the block form with the loop in both blocks, #b has lost it at 3 s.
- **Direction:** Compile the same loop a second time as end operations that hold only the endAction calls. For a condition, which can have changed by then, report the call as a warning and point to the block form. Ending what stayed on until now changes existing programs, so note it as a breaking change.

### Four evaluators for time arithmetic; they disagree on division by zero, and compile then writes `null` times

- **Status:** Fixed (5905915)
- **Id:** F053
- **Location:** [packages/language/src/compiler/transformers/time-transformer.ts:47](../../packages/language/src/compiler/transformers/time-transformer.ts#L47), [packages/language/src/compiler/transformers/time-transformer.ts:158](../../packages/language/src/compiler/transformers/time-transformer.ts#L158), [packages/language/src/compiler/transformers/time-transformer.ts:177](../../packages/language/src/compiler/transformers/time-transformer.ts#L177), [packages/language/src/compiler/transformers/time-resolver.ts:80](../../packages/language/src/compiler/transformers/time-resolver.ts#L80), [packages/language/src/compiler/transformers/time-resolver.ts:114](../../packages/language/src/compiler/transformers/time-resolver.ts#L114), [packages/language/src/utils/time-constants.ts:71](../../packages/language/src/utils/time-constants.ts#L71), [packages/language/src/utils/time-constants.ts:96](../../packages/language/src/utils/time-constants.ts#L96), [packages/language/src/type-system-typir/utils/time-expression.ts:67](../../packages/language/src/type-system-typir/utils/time-expression.ts#L67)
- **Category:** duplication, medium
- **Description:** Time expressions are evaluated by `transformTimeExpression` + `evaluateTimeExpression` (compiler), `evaluateTimeAt` (editor, routes, marks), `evaluate` in `time-constants.ts` (constants) and `evaluateLinearTime` in `time-expression.ts` (range checks). All have the units and `+ - * /`. Division by zero is an error in the constants, "not known" in the resolver and in the range checks, and `Infinity` in the compiler, which becomes `null` in the JSON. The range check therefore stays silent on exactly the value that the compiler gets wrong. The module comment of `time-resolver.ts` says that a resolved time is the time that is compiled.
- **Failure scenario:** `at 2s..4s / 0 [ … ] [ … ]` compiles without a message to a configuration that the engine refuses to load.
- **Proof:** `.audit/2026-12-30/repro/verify-b/c3.eligian`: `eligian compile` prints "Compiled" (exit 0) and writes `"duration": null` and `"end": null`. `eligian check --no-lint` gives 0 errors. `eligian smoke` fails: "expected a number or no end, got a non-finite number". The same division in a constant (`const z = 5s / 0`, `c4.eligian`) is a compile error: "'@z' divides a time by zero". A full `eligian check` does find the first program, through the Eligius lint (`eligius-E001`, on `.audit/2026-12-30/repro/ct/y4.eligian`).
- **Direction:** Keep one evaluator that returns seconds or a reason, in `utils/` (all four users can import it without a cycle), and build the compiler's located error and the editor's "not known" on it, with division by zero as an error. `evaluateLinearTime` keeps relative times symbolic, so it may stay separate, but the division must then be reported by one of the validators. Sharing the walk over the events (`timeline-transformer.ts`, `time-resolver.ts`) is a possible second step.

### The bundler finds references in layout HTML and CSS with regular expressions that fail on valid input, and collecting and rewriting use different ones

- **Status:** Fixed (76cebec)
- **Id:** F056
- **Location:** [packages/cli/src/bundler/asset-collector.ts:64](../../packages/cli/src/bundler/asset-collector.ts#L64), [packages/cli/src/bundler/asset-collector.ts:70](../../packages/cli/src/bundler/asset-collector.ts#L70), [packages/cli/src/bundler/asset-collector.ts:693](../../packages/cli/src/bundler/asset-collector.ts#L693), [packages/cli/src/bundler/html-generator.ts:171](../../packages/cli/src/bundler/html-generator.ts#L171), [packages/cli/src/bundler/css-processor.ts:45](../../packages/cli/src/bundler/css-processor.ts#L45), [packages/language/src/css/css-service.ts:148](../../packages/language/src/css/css-service.ts#L148)
- **Category:** bug, medium
- **Description:** The collector wants whitespace before `src`, the rewriter does not, so the rewriter takes `data-src` for the src. References in HTML are not percent-decoded and keep their ?query, while those in CSS are handled. References in HTML comments count. `<track src>` and the SVG `<image href>` are never found. The url() expression exists three times and does not match a quoted name with a parenthesis or an apostrophe.
- **Failure scenario:** (1) `<img data-src="big1.png" src="big2.png">`: big2.png is copied, but index.html still says src="big2.png", a broken image. (2) `./my%20image.png` or `./logo.png?v=2`: "Asset not found", no bundle. (3) `<!-- <img src="old.png"> -->`: "Asset not found", no bundle. (4) `background:url("photo (1).png")` or `url("it's.png")`: not copied, not rewritten, no message. (5) `<track src="cap.vtt">` and `<image href="big2.png">` in the layout: not bundled, no message.
- **Proof:** `eligian <file> --bundle -o <dir>` with a, b, c, e and g.eligian in .audit/2026-12-30/repro/clicore, and q and ap.eligian in .audit/2026-12-30/repro/v-bundle; each gave the result above. The earlier CSS finding (query, fragment, comments; fixed in c7a75df) covered only CSS files.
- **Direction:** Find and rewrite the references of the HTML with one htmlparser2 pass, which the language package already uses for the accessibility check, and resolve each as resolveCssUrlFile does. Share one url() matcher that treats quoted and unquoted addresses separately.

### Images in a layout that is in another directory are resolved against the .eligian file, while the docs say they are relative to layout.html

- **Status:** Fixed (a68737e)
- **Id:** F057
- **Location:** [packages/cli/src/bundler/index.ts:213](../../packages/cli/src/bundler/index.ts#L213), [packages/cli/src/bundler/index.ts:215](../../packages/cli/src/bundler/index.ts#L215), [packages/cli/src/bundler/asset-collector.ts:693](../../packages/cli/src/bundler/asset-collector.ts#L693), [packages/cli/src/mcp/knowledge/curriculum/layout-html.md:53](../../packages/cli/src/mcp/knowledge/curriculum/layout-html.md#L53), [packages/cli/src/mcp/knowledge/curriculum/assets-and-host-modules.md:28](../../packages/cli/src/mcp/knowledge/curriculum/assets-and-host-modules.md#L28)
- **Category:** bug, medium
- **Description:** createBundle pretends that the layout is `<program directory>/layout.html`, because the compiled config has the text of the layout and not its path. Two pages of the documentation say that `src` is relative to `layout.html`. Both agree only when the two files are in one directory. A stylesheet is resolved against its own file, so CSS and HTML also differ.
- **Failure scenario:** The program has `layout "./sub/d.html"`, and that file has `<img src="./logo.png">` with sub/logo.png next to it. The bundle fails. When there is another logo.png next to the program, the bundle succeeds with the wrong picture. `eligian check` says nothing in either case.
- **Proof:** `eligian d.eligian --bundle` in .audit/2026-12-30/repro/clicore: "Asset not found: …/clicore/logo.png". In .audit/2026-12-30/repro/v-bundle there are two different files logo.png; the bundle contains the bytes of the one next to the program ("PPPP…", not "SSSS…"), and `eligian check` reports 0 errors and 0 warnings.
- **Direction:** Pass the real path of the layout from the compile result to the bundler and resolve against it. This changes the result for a program that relies on the present base, so say so in the changelog. Look at the preview at the same time (not tested here). If the program directory is the intended base, correct the two pages instead.

### expandPatterns: a directory with parentheses in its name matches nothing, and a glob returns files that are not .eligian, which crash check

- **Status:** Fixed (0a715fd)
- **Id:** F058
- **Location:** [packages/cli/src/check/files.ts:21](../../packages/cli/src/check/files.ts#L21), [packages/cli/src/check/files.ts:33](../../packages/cli/src/check/files.ts#L33), [packages/cli/src/check/files.ts:36](../../packages/cli/src/check/files.ts#L36), [packages/cli/src/check/files.ts:37](../../packages/cli/src/check/files.ts#L37)
- **Category:** bug, medium
- **Description:** The path of an existing directory goes into the glob without escaping, so `(1)` is read as glob syntax. A file that is named literally goes the same way when there is also a `!` exclusion. The result of a glob is not limited to .eligian files, although the comment of the function says so. A literal file may have any extension on purpose, but `check` then throws in Langium. The other commands take the same patterns.
- **Failure scenario:** `eligian check "demo (1)"` finds nothing. Together with a second pattern the directory is skipped without a word, so its errors go unseen. `eligian check "globs/*"` with an .html file in the directory ends in a stack trace and reports no file.
- **Proof:** In .audit/2026-12-30/repro/clicore: `check "demo (1)"` says "No files matched", exit 2, while `check "demo (1)/h.eligian"` finds 2 errors; with `"!nothing"` added it is "No files matched" again. `check two "demo (1)"` reports 1 file. `check "globs/*"` and `check h.html`: uncaught "The service registry contains no services for the extension '.html'.", exit 1.
- **Direction:** Give the directory to tinyglobby as cwd, or escape the path (escapePath), and keep only .eligian files from a glob. Report a literally named file with another extension as a usage error with exit 2.

### `eligian smoke` crashes on a promise rejected without a reason, and reports a false error when a host module logs a circular object

- **Status:** Fixed (4875263)
- **Id:** F060
- **Location:** [packages/cli/src/smoke/smoke-runner.ts:594](../../packages/cli/src/smoke/smoke-runner.ts#L594), [packages/cli/src/smoke/smoke-runner.ts:609](../../packages/cli/src/smoke/smoke-runner.ts#L609), [packages/cli/src/smoke/smoke-runner.ts:626](../../packages/cli/src/smoke/smoke-runner.ts#L626), [packages/cli/src/smoke/smoke-runner.ts:640](../../packages/cli/src/smoke/smoke-runner.ts#L640), [packages/cli/src/smoke/teardown.ts:12](../../packages/cli/src/smoke/teardown.ts#L12), [packages/cli/src/dev/client-runtime.ts:55](../../packages/cli/src/dev/client-runtime.ts#L55)
- **Category:** bug, medium
- **Description:** `describe` uses JSON.stringify, which returns undefined for undefined and throws on a circular object. The unhandledRejection listener passes that undefined to `isTeardownReport`, which calls `.includes` on it, so the whole process dies. The replaced console.warn and console.error call `describe` directly, so logging a circular object throws into the presentation. The `describe` of the dev client uses String(value), which throws for an object without a prototype.
- **Failure scenario:** A host operation does `Promise.reject()`: smoke dies with a stack trace, without a report, and later files are not played. A host operation logs a circular object, which every browser allows: smoke reports an error and exits with 1.
- **Proof:** In `.audit/2026-12-30/repro/F060`: `smoke bang.eligian circ.eligian --format json` prints no JSON and exits with 1; without the option it shows `TypeError: Cannot read properties of undefined (reading 'includes')` at isTeardownReport. `smoke circ.eligian`: `error start operation circ: Converting circular structure to JSON`. `pnpm exec tsx .audit/2026-12-30/repro/F062/client.ts` runs the dev client in a vm: `console.error(Object.create(null))` throws `Cannot convert object to primitive value`.
- **Direction:** One function that always returns a string and never throws, for every console and rejection text, and the same guard in the copy for the page. Add cases for undefined, circular and prototype-less values.

### `eligian dev --open` crashes the dev server when the program that opens the browser is not installed

- **Status:** Fixed (4875263)
- **Id:** F061
- **Location:** [packages/cli/src/dev/dev-server.ts:695](../../packages/cli/src/dev/dev-server.ts#L695), [packages/cli/src/dev/dev-server.ts:702](../../packages/cli/src/dev/dev-server.ts#L702)
- **Category:** bug, medium
- **Description:** `openBrowser` spawns xdg-open, open or cmd and nobody listens to the `error` event of the child. When the command does not exist, that is an uncaught exception, which ends the server.
- **Failure scenario:** On Linux without xdg-open (a container, a remote machine, a minimal WSL) `eligian dev --open` prints its url and then dies. Without `--open` it works.
- **Proof:** In `.audit/2026-12-30/repro/F061`, on a machine without xdg-open: `node packages/cli/bin/cli.js` `dev main.eligian --port 0 --open` prints `built in 532ms` and the url, then `Error: spawn xdg-open ENOENT … Unhandled 'error' event`, exit 1.
- **Direction:** Listen for the child's `error` event and log one line that the browser could not be opened, with the url.

### A page of `eligian dev` whose engine has not finished starting does not reload after a rebuild

- **Status:** Fixed (4875263)
- **Id:** F062
- **Location:** [packages/cli/src/dev/client-runtime.ts:188](../../packages/cli/src/dev/client-runtime.ts#L188), [packages/cli/src/dev/client-runtime.ts:237](../../packages/cli/src/dev/client-runtime.ts#L237), [packages/cli/src/dev/client-runtime.ts:238](../../packages/cli/src/dev/client-runtime.ts#L238), [packages/cli/src/bundler/runtime-bundler.ts:309](../../packages/cli/src/bundler/runtime-bundler.ts#L309)
- **Category:** bug, medium
- **Description:** The `reload` handler first awaits `EligiusBundled.ready` to save the playhead, and only then reloads. `ready` stays pending as long as `engine.init()` or `engine.start()` does, for example because of an operation in the `init` block that never settles. An operation of a timeline event that never settles does not cause this. The log of the server says `reloading 1 page` all the same.
- **Failure scenario:** An operation in the `init` block waits for ever. The author corrects the file and dev rebuilds, but the page keeps the broken build until it is reloaded by hand.
- **Proof:** With a real Chrome: `pnpm exec tsx .audit/2026-12-30/repro/F062/browser.mts pending $PWD/.audit/2026-12-30/repro/F062/init` opens the page, removes the hanging `init` operation from the source and waits 4 s: `rebuilt …, reloading 1 page`, `page loads: 1 page build is live: false`. The control `init-ok`, whose operation returns: `page loads: 2 page build is live: true`. With the hanging operation at 0 s of a timeline instead (`F062/p`) the page does reload. That a slow media file has the same effect was not tried.
- **Direction:** Race the wait for the engine against a short timeout, or keep the engine once it is ready and use it synchronously; without an engine, reload at once.

### Smoke's walk names a video or audio timeline by its file, so a failing one is shown as ok and its name cannot be given to --timeline

- **Status:** Fixed (4875263)
- **Id:** F063
- **Location:** [packages/cli/src/smoke/smoke-runner.ts:334](../../packages/cli/src/smoke/smoke-runner.ts#L334), [packages/cli/src/smoke/smoke-runner.ts:403](../../packages/cli/src/smoke/smoke-runner.ts#L403), [packages/cli/src/smoke/smoke-runner.ts:412](../../packages/cli/src/smoke/smoke-runner.ts#L412), [packages/cli/src/smoke/smoke-command.ts:231](../../packages/cli/src/smoke/smoke-command.ts#L231), [packages/cli/src/smoke/determinism.ts:287](../../packages/cli/src/smoke/determinism.ts#L287), [packages/language/src/compiler/transformers/navigate-operations.ts:131](../../packages/language/src/compiler/transformers/navigate-operations.ts#L131)
- **Category:** bug, medium
- **Description:** The walk uses `timeline.uri` as the name. For a raf timeline that is its name, for a media timeline it is the file. The `--timeline` option and the determinism check use the name in the source. The pretty report counts the failures of a timeline by comparing names, so determinism errors of a media timeline are not counted on its line. The JSON output has two names for one timeline as well.
- **Failure scenario:** `timeline "Film" in "#box" using video from "./v.mp4"` with a determinism error: its line says ok, and the error below it names 'Film'. The name that was printed is refused by `--timeline`.
- **Proof:** In `.audit/2026-12-30/repro/F063`: `smoke wide.eligian --determinism` prints `timeline './v.mp4': 2 positions ok` and an error for `'Film' at 0s`. `smoke wide.eligian --timeline ./v.mp4`: `timeline './v.mp4' is not declared (declared: 'One', 'Film')`. With `--timeline Film --determinism --format json`, `timelines[0].name` is `./v.mp4` and the problem has `"timeline": "Film"`.
- **Direction:** Use the source name (`names[index]`) for the context, the played timelines and located engine errors, and keep the uri only for calls to the engine. smoke-media.spec.ts finds a timeline by its file name and has to change too.

### A browser tab that stays open while `eligian dev` is restarted keeps the old build, and its errors are dropped

- **Status:** Fixed (4875263)
- **Id:** F064
- **Location:** [packages/cli/src/dev/dev-server.ts:361](../../packages/cli/src/dev/dev-server.ts#L361), [packages/cli/src/dev/dev-server.ts:367](../../packages/cli/src/dev/dev-server.ts#L367), [packages/cli/src/dev/dev-server.ts:440](../../packages/cli/src/dev/dev-server.ts#L440), [packages/cli/src/dev/client-runtime.ts:236](../../packages/cli/src/dev/client-runtime.ts#L236)
- **Category:** bug, medium
- **Description:** The page's EventSource reconnects by itself, but does not say which build the page runs, and the server sends a new connection only the retry line and a possible build error. The tab shows the old presentation until the next change of a file. Its error reports carry an unknown build id, so the server answers 204 and prints nothing.
- **Failure scenario:** The author stops the server, edits the program and starts the server again on the same port. The open tab still shows the old program, and an error in it does not appear in the terminal.
- **Proof:** With a real Chrome: `pnpm exec tsx .audit/2026-12-30/repro/F064/browser.mts restart $PWD/.audit/2026-12-30/repro/F064` restarts the server on the same port after an edit and waits 5 s: `page loads: 1 page build is live: false`; a `console.error` in the tab gives no line in the log. `F064/restart.ts`: the reconnected event stream holds only `retry: 1000`, a report with the old build id gets 204 and no log line, and `/__eligian/sources` for the old build gives 404.
- **Direction:** Put the build id in the url of the event stream, and let the server answer with `reload` when that build is not live.

### Smoke's "fresh" engines start with what the walk left on <body>, so scenario and domEquals results are wrong

- **Status:** Fixed (4875263)
- **Id:** F065
- **Location:** [packages/cli/src/smoke/smoke-runner.ts:199](../../packages/cli/src/smoke/smoke-runner.ts#L199), [packages/cli/src/smoke/smoke-runner.ts:391](../../packages/cli/src/smoke/smoke-runner.ts#L391), [packages/cli/src/smoke/smoke-runner.ts:426](../../packages/cli/src/smoke/smoke-runner.ts#L426)
- **Category:** bug, medium
- **Description:** Before the scenario, before every reference engine and before each next file, only `body.innerHTML` is replaced. Classes, styles and attributes that a host module set on `body` or `html` stay, because one jsdom window serves the whole process. The check of visibility looks at the ancestors too. The CLI README promises a fresh engine and, for determinism, a fresh page. This gives false errors, and it also hides real ones.
- **Failure scenario:** A host operation sets a class on `body` at 5 s, and the CSS hides `#late` below it. A scenario that asserts at the start that `#late` is visible fails, although it is visible in a browser. A scenario that seeks to 5 s and back to 0 s and compares with `freshAt: 0` passes, although the class is still there.
- **Proof:** In `.audit/2026-12-30/repro/F065`: `smoke body.eligian --scenario body.json`: `assertion after "start" on #late: visible expected true, got false`; without the operation (`nobody.eligian`) it is ok. `--scenario domback.json` on `body.eligian`: 0 errors. `ctl/body.eligian` sets the same class on `#late` itself: `domback.json` then fails as it should (`visible expected true …, got false`), and `--determinism` reports `#late` too, which it does not for `body.eligian`.
- **Direction:** One reset function for the three places that also puts the attributes of `html` and `body` back to their first state and removes what was added to `head`.

### `outside-the-page` is not reported when the page cannot scroll but something overflows it (`body { overflow: hidden }`)

- **Status:** Fixed (4875263)
- **Id:** F067
- **Location:** [packages/cli/src/render/page/layout-findings.ts:34](../../packages/cli/src/render/page/layout-findings.ts#L34), [packages/cli/src/render/page/layout-findings.ts:41](../../packages/cli/src/render/page/layout-findings.ts#L41), [packages/cli/src/render/page/accessibility.ts:84](../../packages/cli/src/render/page/accessibility.ts#L84)
- **Category:** bug, medium
- **Description:** `canBeReached` skips `body` and `html` when it looks at `overflow`, and at the end only compares the scroll size of the root with the window. An element to the right of or below the page makes that size larger, also when `overflow: hidden` prevents every scroll. It then counts as reachable, and so does everything else outside the page on that axis, even what lies above or left of the origin. `eligian a11y` uses the same function, so it misses `a11y-focus-not-visible`.
- **Failure scenario:** A full-screen presentation with `body { overflow: hidden }` has elements outside the page. `eligian look` and `eligian a11y` report nothing, although nobody can see them.
- **Proof:** In `.audit/2026-12-30/repro/F067`: `off/` has elements at `top: 150vh`, `left: 200vw` and `top: -300px`, and a button at `top: -300px`. `look off/main.eligian --at 0` reports nothing and `a11y off/main.eligian` says 0 findings. `ctl/` differs only in that the first two are inside the page: `look` now reports `#above` and `#aboveBtn`, and `a11y` reports `a11y-focus-not-visible` for `#aboveBtn`.
- **Direction:** Use the overflow of the viewport (that of `html`, or else of `body`): with hidden or clip nothing outside is reachable. Also test the direction: only what lies between the scroll origin and the scroll size can be reached.

### A page that waits with `await setTimeout(0)` in a loop hangs render, look and a11y

- **Status:** Fixed (4875263)
- **Id:** F068
- **Location:** [packages/cli/src/render/page/clock.ts:104](../../packages/cli/src/render/page/clock.ts#L104), [packages/cli/src/render/page/clock.ts:269](../../packages/cli/src/render/page/clock.ts#L269), [packages/cli/src/render/page/clock.ts:282](../../packages/cli/src/render/page/clock.ts#L282), [packages/cli/src/render/page/clock.ts:284](../../packages/cli/src/render/page/clock.ts#L284)
- **Category:** bug, medium
- **Description:** Timers without a wait run within one step, at the same page time. The 4 ms minimum for nested timers should end this, but the nesting level is back at 0 when the continuation of a promise sets the next timer. Such a timer has level 1 and a wait of 0. A loop that waits until time has passed never ends, because time stands still, and `runTimers` has no limit.
- **Failure scenario:** A host module waits with `while (performance.now() < until) await sleep(0)`. A browser is done after 200 ms; the command never returns and prints nothing.
- **Proof:** In `.audit/2026-12-30/repro/F068`: `smoke poll/main.eligian` is ok. `timeout 40` `node packages/cli/bin/cli.js` `look poll/main.eligian --at 0` is stopped after 40 s without output (exit 124). `ok/`, the same with `sleep(1)`, is done in 2 s. `render` (160x90, 10 fps) and `a11y` of the same program were stopped after 25 s, also without output; `render ok/main.eligian` ends normally.
- **Direction:** After a number of rounds at the same page time, give timers without a wait the 4 ms minimum whatever their level, so that the clock always moves on. Add this case to render-clock.spec.ts.

### Console errors from the start of the page are lost in render, look and a11y

- **Status:** Fixed (4875263)
- **Id:** F069
- **Location:** [packages/cli/src/render/render.ts:149](../../packages/cli/src/render/render.ts#L149), [packages/cli/src/render/render.ts:349](../../packages/cli/src/render/render.ts#L349), [packages/cli/src/render/look.ts:102](../../packages/cli/src/render/look.ts#L102), [packages/cli/src/render/a11y.ts:314](../../packages/cli/src/render/a11y.ts#L314)
- **Category:** bug, medium
- **Description:** The listener for `Runtime.consoleAPICalled` is added after `openPresentation` has returned, which waits for `DOMContentLoaded`. The bundle runs its modules before that event and starts the engine in it. What is written with `console.error` until then arrives without a listener and is dropped: the top level of the host module, and operations at 0 s.
- **Failure scenario:** A host module or an operation at 0 s reports an error. The commands print a clean result.
- **Proof:** In `.audit/2026-12-30/repro/F069`: `host/` logs `top of module` at the top of the host module and `from operation` in an operation at 0.4 s; `host0/` is the same with the operation at 0 s. For `host/`, render, look and a11y each warn only of `from operation`; for `host0/` none of them warns at all. `eligian smoke` reports both messages for both programs.
- **Direction:** Add the listener before the navigation: let `openPresentation` take the listener or the reporter, so that all three commands get it.

### `eligian a11y` crashes and loses the results of all programs when the browser stops or a page expression throws

- **Status:** Fixed (0a715fd)
- **Id:** F070
- **Location:** [packages/cli/src/render/a11y-command.ts:126](../../packages/cli/src/render/a11y-command.ts#L126), [packages/cli/src/render/a11y.ts:264](../../packages/cli/src/render/a11y.ts#L264), [packages/cli/src/render/look-command.ts:101](../../packages/cli/src/render/look-command.ts#L101), [packages/cli/src/render/render-command.ts:91](../../packages/cli/src/render/render-command.ts#L91)
- **Category:** bug, medium
- **Description:** `runA11y` turns only a `RenderError` into a failure of that program. A browser that stops and an exception inside `evaluate` are a `BrowserError`, which `startBrowser` catches only while the browser starts. `render` and `look` catch both.
- **Failure scenario:** One bad program ends a run over several files with a stack trace. The other files are not checked, and with `--format json` there is no output, so `eligian_verify` can only say that a11y gave no answer.
- **Proof:** In `.audit/2026-12-30/repro/F070`: `node packages/cli/bin/cli.js` `a11y a11yerr/main.eligian ctl/main.eligian --format json`, where an operation of the first program breaks `document.querySelector`: uncaught `BrowserError: Error: boom` with a stack trace, exit 1, no JSON. `ctl/main.eligian` alone gives its JSON. `look a11yerr/main.eligian` prints the error and stops normally. A killed browser takes the same path (the first auditor's output is in `.audit/2026-12-30/repro/cli-render/kill.out`; not repeated).
- **Direction:** Catch `BrowserError` beside `RenderError` in `runA11y`, report it as `failure` of that file and go on. One helper for "an error for the user" can serve the three commands.

### A host-module addition for a choreography never asks H5

- **Status:** Fixed (8588a9f)
- **Id:** F073
- **Location:** [packages/cli/src/mcp/brief/scoped.ts:70](../../packages/cli/src/mcp/brief/scoped.ts#L70), [packages/cli/src/mcp/brief/tree.ts:815](../../packages/cli/src/mcp/brief/tree.ts#L815), [packages/cli/src/__tests__/brief-scoped.spec.ts:483](../../packages/cli/src/__tests__/brief-scoped.spec.ts#L483)
- **Category:** bug, medium
- **Description:** The questions of a host-module addition are a list written by hand: H1 to H4. H5 (what each choreographed animation does) came into the tree in version 4, but not into this list. H4, the same kind of question for a canvas, is in it. The spec of the scoped tree pins the old list, so no test notices.
- **Failure scenario:** A user adds a choreography to an approved presentation. The interview is complete after H1, and the user signs off an animation that nobody asked about.
- **Proof:** `pnpm exec tsx .audit/2026-12-30/repro/cli-brief/more.ts`: H1 with need `choreography` gives state `complete` and an empty round; the same call with `canvas` gives `open` and asks H4. The tree itself has H1 to H5.
- **Direction:** Add H5 to the host-module scope. `sectionTreeVersion` in gate.ts handles only view additions; make sure that a host-module addition that was approved without H5 stays approved. Add a test that every question of branch H is in the scope.

### Adoption records "none" for transport controls and reactions that the program has as controllers or in init

- **Status:** Fixed (8588a9f)
- **Id:** F074
- **Location:** [packages/cli/src/mcp/brief/adopt.ts:101](../../packages/cli/src/mcp/brief/adopt.ts#L101), [packages/cli/src/mcp/brief/adopt.ts:180](../../packages/cli/src/mcp/brief/adopt.ts#L180), [packages/cli/src/mcp/brief/adopt.ts:365](../../packages/cli/src/mcp/brief/adopt.ts#L365), [packages/cli/src/mcp/brief/adopt.ts:402](../../packages/cli/src/mcp/brief/adopt.ts#L402), [packages/cli/src/mcp/brief/engine.ts:1093](../../packages/cli/src/mcp/brief/engine.ts#L1093)
- **Category:** bug, medium
- **Description:** The facts for I1 and V6 come only from `on …` statements that a timeline reaches. Controls added with `addController` (PlayToggleController, ScrubberController, DOMEventListenerController) are not looked at, and neither is an `on …` statement in the `init` block. The fact is then recorded as `none`, not left open, and an answer cannot correct a fact. The rule (spec 059 phase 2, FR-042) is older than the player controllers, which the documentation now recommends.
- **Failure scenario:** A program with a working play button is adopted. BRIEF.md says that it has no transport controls, and the user who corrects this is told to change the code.
- **Proof:** `pnpm exec tsx .audit/2026-12-30/repro/cli-brief/more.ts`: a program with PlayToggleController on #play and a click listener on #next gets I1 `none` and V6 `none`, both `by: code`; the answer for I1 is rejected with "I1 is settled by the code". `pnpm exec tsx .audit/2026-12-30/repro/v-brief/more.ts`: `on click "#play" toggle` in `init` also gives `none`; the same statement in `on enter` is recorded.
- **Direction:** Read the controllers and the init block too. At the least, record no fact for I1 and V6 when the program has a controller or an init interaction that may provide them, so that the question is asked.

### An approved brief reads as "open" when its directory has its own record from eligian init

- **Status:** Fixed (8553fad)
- **Id:** F075
- **Location:** [packages/cli/src/mcp/brief/gate.ts:758](../../packages/cli/src/mcp/brief/gate.ts#L758), [packages/cli/src/mcp/brief/gate.ts:735](../../packages/cli/src/mcp/brief/gate.ts#L735), [packages/cli/src/mcp/brief/gate.ts:786](../../packages/cli/src/mcp/brief/gate.ts#L786), [packages/cli/src/mcp/brief/gate.ts:815](../../packages/cli/src/mcp/brief/gate.ts#L815), [packages/cli/src/mcp/brief/references.ts:124](../../packages/cli/src/mcp/brief/references.ts#L124), [packages/cli/src/init.ts:96](../../packages/cli/src/init.ts#L96)
- **Category:** bug, medium
- **Description:** R3 is stored relative to the project root of the MCP server and checked again on every evaluation, against the directory of the brief relative to the root of the reader. The command line and the hook take the nearest `.eligian/programs.json` as their root, and `eligian init talks` writes one inside `talks`. The roots then differ, R3 no longer validates, and an approved brief counts as stale.
- **Failure scenario:** In a repository, `eligian init talks` makes the project and the MCP server runs at the root of the repository. After the approval the command line keeps saying that the brief is open, and the hook refuses a new program in `talks`. The server says approved, so there is no question that the user could answer.
- **Proof:** `eligian init talks` in an empty directory writes talks/.eligian/programs.json. `pnpm exec tsx .audit/2026-12-30/repro/cli-brief/more.ts` (writes that record with the function of init, then approves with the server at the root): state `approved`; the warning function gives "talks/main.eligian — BRIEF.md is open"; `newProgramVerdict` gives `brief-incomplete`.
- **Direction:** Judge R3 independently of the root of the reader, for example only by its file name next to BRIEF.md once it is recorded. Or let the command line and the hook use the outermost record that lists the program.

### eligian_project fails for a program with an unfinished import, and one such file fails a whole directory

- **Status:** Fixed (8588a9f)
- **Id:** F078
- **Location:** [packages/cli/src/mcp/tools/project.ts:398](../../packages/cli/src/mcp/tools/project.ts#L398), [packages/cli/src/mcp/tools/project.ts:464](../../packages/cli/src/mcp/tools/project.ts#L464), [packages/cli/src/mcp/tools/project.ts:467](../../packages/cli/src/mcp/tools/project.ts#L467), [packages/cli/src/mcp/tools/project.ts:473](../../packages/cli/src/mcp/tools/project.ts#L473), [packages/cli/src/mcp/tools/project.ts:624](../../packages/cli/src/mcp/tools/project.ts#L624), [packages/cli/src/mcp/tools/project.ts:690](../../packages/cli/src/mcp/tools/project.ts#L690), [packages/language/src/utils/path-utils.ts:65](../../packages/language/src/utils/path-utils.ts#L65)
- **Category:** bug, medium
- **Description:** `inspect` resolves the path of every import without looking whether the parser found one. After a syntax error the path is undefined and `.replace` on it throws. The answer is then an `internal` error instead of an inventory, although the header of the file says that every read of user state is guarded, and routesOf does leave out unfinished routes. A directory is inspected in one forEach, so one unfinished file fails the call for all programs.
- **Failure scenario:** An agent asks for the inventory while a file has a line with only `styles`, `layout` or `import pic from`, or a caption without a file. It gets "Cannot read properties of undefined (reading 'replace')", and for a directory nothing about the good programs either.
- **Proof:** Over stdio with .audit/2026-12-30/repro/cli-mcp/mcp.mjs: a, b, c, e and g.eligian in .audit/2026-12-30/repro/cli-mcp/part fail with that message, and so does `{"path":"."}`; `eligian_check` on b.eligian answers with a normal syntax error. .audit/2026-12-30/repro/v-mcp/good (one valid program) answers normally; .audit/2026-12-30/repro/v-mcp/bad (the same program next to an unfinished one) fails. cap.eligian there shows the caption.
- **Direction:** Leave out imports, named imports, captions and host modules without a path, as routesOf does for routes. For a directory, report a program that cannot be inspected as a problem and keep the other sections.

### eligian_compile's fragment view silently drops `id` values that the author wrote

- **Status:** Fixed (8588a9f)
- **Id:** F079
- **Location:** [packages/cli/src/mcp/config-fragment.ts:16](../../packages/cli/src/mcp/config-fragment.ts#L16), [packages/cli/src/mcp/config-fragment.ts:21](../../packages/cli/src/mcp/config-fragment.ts#L21), [packages/cli/src/mcp/config-fragment.ts:48](../../packages/cli/src/mcp/config-fragment.ts#L48), [packages/cli/src/mcp/config-fragment.ts:67](../../packages/cli/src/mcp/config-fragment.ts#L67)
- **Category:** bug, medium
- **Description:** `withoutIds` removes every key named `id` at any depth, because the ids of actions and operations are random per compile. The spec says "no `id` key at any depth" (058 phase 2, FR-013), but it does not think of ids that are data. It also goes into `operationData`, where `id` is data of the author: an attribute of createElement or a row of a list. The fragment is the default view when something is selected. The compiled JSON in the generated docs goes through the same function. The eval assertion config.equivalent uses it too, but compares only names of operations and controllers, so it does not suffer from this.
- **Failure scenario:** An agent compiles a timeline to see whether its element gets the id that a later selector needs. The answer shows the attributes without the id and says nothing about it, so the agent may repair a program that is right.
- **Proof:** `createElement("p", "hi", {id: "made", title: "https://x"})` in .audit/2026-12-30/repro/cli-mcp/p/ids.eligian. `eligian_compile` with `select: {timeline: "P"}` gives `attributes: {title: "https://x"}`; with `view: "full"` it gives `attributes: {id: "made", title: "https://x"}` (through .audit/2026-12-30/repro/cli-mcp/mcp.mjs). The subtitle rows of examples/race/film.eligian have an `id` as well (read, not run).
- **Direction:** Remove `id` only where the format of the config defines one (such as actions and operations) and copy `operationData` unchanged. The spec of the fragment (058 phase 2, FR-013) and config-fragment.spec.ts change with it.

### eligian_verify fails on a shared STORYBOARD.md when only one of the programs is verified

- **Status:** Fixed (5e3afe8)
- **Id:** F081
- **Location:** [packages/cli/src/mcp/tools/verify.ts:143](../../packages/cli/src/mcp/tools/verify.ts#L143), [packages/cli/src/mcp/tools/verify.ts:152](../../packages/cli/src/mcp/tools/verify.ts#L152), [packages/cli/src/mcp/tools/verify.ts:154](../../packages/cli/src/mcp/tools/verify.ts#L154), [packages/cli/src/mcp/tools/verify.ts:158](../../packages/cli/src/mcp/tools/verify.ts#L158)
- **Category:** bug, medium
- **Description:** The storyboard step compares the beats of the STORYBOARD.md in a directory with the timelines of the programs in this call only. A comment there says that programs can share a directory and its storyboard, but programs that are not in `paths` are not read. Their beats are reported as beats for timelines that do not exist, and the whole call is `ok: false`.
- **Failure scenario:** `main.eligian` has timeline P, `second.eligian` has timeline Q, and one STORYBOARD.md has a row for each. Verifying `main.eligian` alone fails and tells the agent to correct it, although nothing is wrong. The agent could delete the rows of the other program.
- **Proof:** In `.audit/2026-12-30/repro/F081/p` (from `eligian init`): `node ../mcp.mjs $PWD 'verify {"paths":["main.eligian"]}'` gives `ok: false`, storyboard `failed`: `STORYBOARD.md has beats for "Q", and the program has no such timeline`; every other step is ok. With both files in `paths` the storyboard step and the call are ok.
- **Direction:** Read the timeline names of every program in the directory of the storyboard, not only of those in the call.

### storyboard.beatsCovered rejects a route menu attached in init, and every key with a modifier

- **Status:** Fixed (361fd2b)
- **Id:** F085
- **Location:** [packages/cli/src/mcp/evals/assert.ts:856](../../packages/cli/src/mcp/evals/assert.ts#L856), [packages/cli/src/mcp/evals/assert.ts:833](../../packages/cli/src/mcp/evals/assert.ts#L833), [packages/cli/src/mcp/evals/assert.ts:420](../../packages/cli/src/mcp/evals/assert.ts#L420), [packages/cli/src/mcp/evals/assert.ts:724](../../packages/cli/src/mcp/evals/assert.ts#L724)
- **Category:** bug, medium
- **Description:** interactionProblem looks for a NavigationController only among the controllers of the timeline of the row; hasPlayToggle next to it also accepts one that `init` adds. A menu that is attached once in `init` works, but the gate says that nothing listens. keysOf also splits a shortcut at `+`, so a row `key shift+ArrowRight` can never match. The other way round, a program that binds only shift+ArrowRight passes interactions.keyboard for ArrowRight.
- **Failure scenario:** An eval run with a correct program fails its gate, because the menu is in `init` or the storyboard has a shortcut with a modifier.
- **Proof:** .audit/2026-12-30/repro/cli-evals/p1/double.eligian: `eligian check` is clean and `eligian smoke double.eligian --strict --scenario ../nav.json` (click #to-b, then timeline B) exits 0. `node t.mjs`: both rows fail with "no listener for …", and interactions.keyboard with ArrowRight passes although only shift+ArrowRight is bound.
- **Direction:** Take the menus from the listeners of the timeline and of init together. Split `keys` at the comma only, and compare whole shortcuts, normalised for the order of the modifiers.

### The CSS assertions read only the top stylesheets: @import is ignored, and a class in a comment counts as defined

- **Status:** Fixed (361fd2b)
- **Id:** F086
- **Location:** [packages/cli/src/mcp/evals/assert.ts:558](../../packages/cli/src/mcp/evals/assert.ts#L558), [packages/cli/src/mcp/evals/assert.ts:565](../../packages/cli/src/mcp/evals/assert.ts#L565), [packages/cli/src/mcp/evals/assert.ts:569](../../packages/cli/src/mcp/evals/assert.ts#L569), [packages/cli/src/mcp/evals/assert.ts:1338](../../packages/cli/src/mcp/evals/assert.ts#L1338), [packages/cli/src/mcp/evals/assert.ts:1357](../../packages/cli/src/mcp/evals/assert.ts#L1357)
- **Category:** bug, medium
- **Description:** projectCss joins the files of config.cssFiles and does not follow @import, which the compiler and `eligian check` do and which the documentation offers for shared stylesheets. definesClass tests a regular expression on the raw text, comments included, while cssRules removes them.
- **Failure scenario:** A correct run that splits its CSS fails css.definesStateClasses (case title-card) or css.hasRule (case video-subtitles). A class that is only mentioned in a comment passes.
- **Proof:** .audit/2026-12-30/repro/cli-evals/p1: styles.css imports more.css, which defines `.lit`; `.ghost` is only in a comment. `eligian check double.eligian` gives 0 errors and 0 warnings. `node .audit/2026-12-30/repro/v-evals/h.mjs` from the root of the repository: css.hasRule for `.lit` fails, and css.definesStateClasses with [ghost] complains about `lit` only.
- **Direction:** Collect the stylesheets with programStylesheets of the language package, which follows @import, and read the classes and rules with PostCSS instead of the two regular expressions.

### A change of a shared stylesheet, layout or locales file starts one unlocked build per importing document, which costs far more than one build

- **Status:** Fixed (6f50325)
- **Id:** F092
- **Location:** [packages/extension/src/language/main.ts:70](../../packages/extension/src/language/main.ts#L70), [packages/extension/src/language/main.ts:75](../../packages/extension/src/language/main.ts#L75), [packages/extension/src/language/asset-update-handlers.ts:69](../../packages/extension/src/language/asset-update-handlers.ts#L69), [packages/extension/src/language/asset-update-handlers.ts:110](../../packages/extension/src/language/asset-update-handlers.ts#L110), [packages/extension/src/language/asset-update-handlers.ts:124](../../packages/extension/src/language/asset-update-handlers.ts#L124)
- **Category:** performance, medium
- **Description:** `triggerRevalidation` calls `DocumentBuilder.update([uri], [])` in a loop without awaiting it. Each call resets its own document and then builds all documents that are not validated yet, so the overlapping builds do each other's work again. The calls also go around Langium's `WorkspaceLock`: they run next to a build caused by typing and cannot be cancelled.
- **Failure scenario:** Save `examples/race/race.css`, which five programs import, with the examples folder open: the language server works for more than 2 s instead of about 0.6 s. The difference grows with the number of importing documents and of open programs.
- **Proof:** `pnpm exec tsx .audit/2026-12-30/repro/F092/race.ts all`, three rounds with the 28 programs of `examples/` loaded and the five importers of race.css changed. One update: 711, 651, 559 ms, 25 validations, 5 parses. The loop: 2445, 2354, 2097 ms, 37 validations, 25 parses. For 20 changed documents (`F092/reval.ts`): 615 ms against 8937 ms. In a small workspace it does not matter: with only the race folder loaded, both stay about or below 0.1 s.
- **Direction:** Collect the URIs of the loaded documents and do one `update(uris, [], token)` inside `WorkspaceLock.write`, and handle a rejection.

### Saving the layout, a library or the locales file does not update the preview, although the documentation says it does

- **Status:** Fixed (e3f57a0)
- **Id:** F094
- **Location:** [packages/extension/src/extension/preview/PreviewPanel.ts:217](../../packages/extension/src/extension/preview/PreviewPanel.ts#L217), [packages/extension/src/extension/preview/PreviewPanel.ts:463](../../packages/extension/src/extension/preview/PreviewPanel.ts#L463), [packages/extension/src/extension/preview/PreviewPanel.ts:773](../../packages/extension/src/extension/preview/PreviewPanel.ts#L773), [packages/extension/src/extension/preview/FileWatcher.ts:40](../../packages/extension/src/extension/preview/FileWatcher.ts#L40), [packages/extension/src/extension/main.ts:209](../../packages/extension/src/extension/main.ts#L209), [packages/extension/src/extension/main.ts:230](../../packages/extension/src/extension/main.ts#L230), [packages/extension/AGENTS.md:18](../../packages/extension/AGENTS.md#L18)
- **Category:** bug, medium
- **Description:** The preview recompiles only when the .eligian file, the host module or a shader is saved; CSS has its own watcher. The layout, the locales, HTML imports and imported libraries are not watched for the preview: the label and HTML watchers in main.ts have empty callbacks and only validate again. `packages/extension/AGENTS.md` says that CSS, HTML and label changes hot-reload into the preview. `FileWatcher` also hears only saves made in VS Code, not changes by a coding agent or git.
- **Failure scenario:** Change a heading in layout.html, or an action in lib.eligian, and save. The preview keeps showing the old version until main.eligian is saved again.
- **Proof:** `.audit/2026-12-30/repro/F094/run.ts` (bundle it with `node shared/build.mjs F094/run.ts`, run `node F094/run.out.cjs`): the real `PreviewManager` and `PreviewPanel` with a stubbed `vscode`. Saving layout.html, lib.eligian and locales.json each gives 0 new `initialize` messages, and the only watcher on the disk is `**/*.css`. Saving main.eligian then gives one, with the new heading, class and label.
- **Direction:** After each compile, collect the files the program depends on (the dev server of the CLI already does this), watch them on the file system, and recompile with the kept playhead. Correct the sentence in AGENTS.md if a recompile replaces the hot reload.

### The preview loses its position after a compile error, although 'Keep position on reload' is on

- **Status:** Fixed (ef94404)
- **Id:** F099
- **Location:** [packages/extension/media/preview.ts:652](../../packages/extension/media/preview.ts#L652), [packages/extension/media/preview.ts:160](../../packages/extension/media/preview.ts#L160), [packages/extension/media/preview.ts:385](../../packages/extension/media/preview.ts#L385), [packages/extension/media/playhead.ts:31](../../packages/extension/media/playhead.ts#L31)
- **Category:** bug, medium
- **Description:** The position is read from the running engine at the start of the next `initialize`. A compile error destroys the engine first, and `destroyEngine` does not save the position. The next successful compile finds no engine, so the preview starts at 0 s on the first timeline, without a message.
- **Failure scenario:** Work at 40 s, save with a typo, correct it and save again: the preview is back at the start.
- **Proof:** `.audit/2026-12-30/repro/F099/run.cjs`, the built preview.js in Chrome with examples/languages: after a seek the readout is `5.0s / 21.0s`; after a recompile the same; after `showError` and a successful `initialize` it is `0.0s / 21.0s`.
- **Direction:** Capture the playhead when `showError` destroys the engine, keep it as the pending snapshot, and restore it at the next successful initialization. An engine that failed to initialize should not replace that snapshot.

### Locale editor: the validation errors of the current locale format are never shown

- **Status:** Fixed (ef94404)
- **Id:** F100
- **Location:** [packages/extension/media/locale-editor.ts:294](../../packages/extension/media/locale-editor.ts#L294), [packages/extension/media/locale-editor.ts:366](../../packages/extension/media/locale-editor.ts#L366), [packages/extension/media/locale-editor.ts:428](../../packages/extension/media/locale-editor.ts#L428), [packages/extension/media/locale-editor.ts:1433](../../packages/extension/media/locale-editor.ts#L1433), [packages/extension/src/extension/locale-editor/locale-message-handler.ts:228](../../packages/extension/src/extension/locale-editor/locale-message-handler.ts#L228)
- **Category:** bug, medium
- **Description:** The message listener recognises the current format by the fields `keyTree` or `key`. A `validation-error` message has neither at its top level, so it always goes to the legacy `displayValidationErrors`, which redraws the hidden legacy lists. `displayLocaleValidationErrors`, written for this format, cannot be reached. The handler answers `request-save` with `validation-error` and does not save when any translation is empty.
- **Failure scenario:** Add a key with '+ Key' (it gets an empty text in every locale) and press Ctrl+S in the editor. The editor's own save is not done, and nothing on the page says why. VS Code may still save through its own Ctrl+S; that was not tried, so it is not certain that the file stays unsaved.
- **Proof:** Two halves, both run. `.audit/2026-12-30/repro/F100/handler.spec.ts` (`pnpm exec vitest run --root .audit/2026-12-30/repro/F100 --disable-console-intercept`) calls the real handler with `add-key` and `request-save`: it posts `validation-error` for key `b` in en-US and nl-NL, and `trySaveDocument` is called 0 times. `.audit/2026-12-30/repro/F100/run.mjs` loads the built webview script in Chromium: Ctrl+S posts `request-save`; after the `validation-error` message there are 0 error elements in the table and the text 'cannot be empty' is nowhere on the page.
- **Direction:** Route messages that carry no key or tree by the format the editor is in (`localeState.isNewFormat`). Reconsider whether an empty translation should stop a save, since adding a key creates one in every locale.

### Navigating to a route at 0 of a scroll timeline that was left scrolled ends at the old scroll position

- **Status:** Fixed (Eligius 4.11.0, 7121519)
- **Id:** F115
- **Location:** eligius:src/eligius-engine.ts:1929, eligius:src/eligius-engine.ts:1935, eligius:src/timelineproviders/position-sources/base-position-source.ts:194, eligius:src/timelineproviders/position-sources/scroll-position-source.ts:117
- **Category:** bug, medium
- **Description:** `deactivate` sets the position of a scroll source to 0 but leaves the element where it was scrolled to. On a navigation the engine seeks the source only when its reported position differs from the target, so for a route at 0 it skips the seek. When the source starts, it reads the old scroll offset. The comment in the engine says that a source left mid-way "is rewound, also to 0". `switchTimeline(uri, 0)` has the same result, because it only seeks for a position above 0. That `stop()` and `start()` continue at the scroll offset is deliberate (comment in `startTicking`, and a test in `scroll-position-source.spec.ts`), and is not part of this finding.
- **Failure scenario:** A scroll timeline with a home route at 0: scroll to the end, go to another timeline, choose Home in the menu. The page shows the end, and the current route is the last one.
- **Proof:** `node .audit/2026-12-30/repro/verify-b/web/engine.mjs` in Chromium with a really scrolling element: after `navigate('o')` and `navigate('home')` the events are `route home navigate`, `route end playback`, and the engine stands at position 9 with `scrollTop` 900. A second `navigate('home')` gives position 0. `switchTimeline('other')` and `switchTimeline('scroll', 0)` also end at 9.
- **Direction:** Let a navigation always seek the source to the target. Do not scroll back in `deactivate`, that breaks the deliberate stop and start. For `switchTimeline`, decide whether a position that is left out keeps the scroll offset, and seek when 0 is given.

### `pause()` or `stop()` during init does not cancel a `start()` that is waiting

- **Status:** Fixed (Eligius 4.11.0, 7121519)
- **Id:** F116
- **Location:** eligius:src/eligius-engine.ts:1157, eligius:src/eligius-engine.ts:1164, eligius:src/eligius-engine.ts:1186, eligius:src/eligius-engine.ts:1193
- **Category:** bug, medium
- **Description:** A `start()` called during init waits in the queue and is cancelled when `_playToken` changes. `pause()` and `stop()` return before they change it when there is no active position source, which is the case until init has set one up. Their documentation says that they cancel a `start()` that is still pending. `navigate` with `play` handles this case, through `_haltToken`.
- **Failure scenario:** The host calls `init()`, `start()` and then `pause()` while a slow init action runs. The presentation starts to play although the last command was pause.
- **Proof:** With an init action that waits 200 ms, on Eligius 4.10.1: `pnpm exec tsx .audit/2026-12-30/repro/eligius-engine/r.ts pauseinit` prints "after pause during init: playing", and `pnpm exec tsx .audit/2026-12-30/repro/verify-b/r-stop.ts pauseinit` prints the same for `stop()`.
- **Direction:** Increase `_playToken` in `pause()` and `stop()` before the early return.

### A looping RAF timeline ignores a pause or stop made at its end

- **Status:** Fixed (Eligius 4.11.0, 7121519)
- **Id:** F117
- **Location:** eligius:src/timelineproviders/position-sources/raf-position-source.ts:297, eligius:src/timelineproviders/position-sources/video-position-source.ts:962, eligius:src/timelineproviders/position-sources/scroll-position-source.ts:222
- **Category:** bug, medium
- **Description:** After the end boundary the RAF source always wraps: it sets the position to 0 and emits the start boundary, without looking whether a listener paused or stopped it. The video and scroll sources have the same loop rule and do check their state after the callback.
- **Failure scenario:** A listener of `timelineComplete` that pauses a looping timeline leaves it paused at 0 instead of at its end, and listeners get a `timelineRestart` after the pause.
- **Proof:** `pnpm exec tsx .audit/2026-12-30/repro/eligius-engine/r.ts pauseend` (0.5 s, `loop`): `time:0.5 timelineComplete pause timelineRestart`, then `paused` at 0. With `stop()` (`.audit/2026-12-30/repro/verify-b/r-stop.ts pauseend`): `timelineComplete stop timelineRestart`. The media source in Chromium (`node .audit/2026-12-30/repro/verify-b/web/engine.mjs`): `timelineComplete pause`, `paused` at 2, no restart.
- **Direction:** Check the state after the end boundary in the RAF source as the other two do. Fix together with F114.

### `destroy()` waits for start operations that are still running

- **Status:** Open ([Eligius pull request 269](https://github.com/rolandzwaga/eligius/pull/269) fixes it)
- **Id:** F118
- **Location:** eligius:src/eligius-engine.ts:2390, eligius:src/eligius-engine.ts:2472, eligius:src/action/timeline-action.ts:227, [packages/extension/media/preview.ts:168](../../packages/extension/media/preview.ts#L168)
- **Category:** bug, medium
- **Description:** `destroy()` awaits `action.end()` of every active action, and the end of a timeline action waits until its start operations have finished. A long `wait` or `animate` in a start block therefore holds up the whole clean-up: controllers, sources and the container stay until it is over. That start and end operations of one action never overlap is deliberate; that `destroy()` has no limit on it is not documented.
- **Failure scenario:** The Eligian preview awaits `destroy()` before it loads an edited program. While a `wait(60000)` runs, an edit shows up to a minute later.
- **Proof:** `pnpm exec tsx .audit/2026-12-30/repro/eligius-engine/r.ts hang`: a timeline action with `wait` of 3000 ms, `destroy()` called 100 ms after the start; it resolved after 2902 ms. The preview itself was not run; it awaits the same call.
- **Direction:** Abort or stop waiting for the start operations that still run when the engine is destroyed, then run the end operations. Make sure that the rest of an abandoned start list does not go on after the end operations.

### Controllers of a selection of several elements share one list, and an existing list is overwritten

- **Status:** Fixed (Eligius 4.11.0, 7121519)
- **Id:** F120
- **Location:** eligius:src/operation/helper/attach-controller-to-element.ts:6, eligius:src/operation/add-controller-to-element.ts:24, eligius:src/operation/helper/detach-controllers-within.ts:33, eligius:src/operation/remove-controller-from-element.ts:34
- **Category:** bug, medium
- **Description:** `attachControllerToElement` looks only at the first element to see whether a list exists, and then stores one new array on every element of the selection. Elements that were selected together share that array from then on, and a list that a later element already had is replaced. A replaced controller can no longer be removed or detached. A controller added later to one of the elements appears in the list of all of them.
- **Failure scenario:** (1) Controller A on `#b`, then B on `.item` (`#a` and `#b`): A is lost, and its listeners stay after both elements are removed. (2) B on `.item`, then C on `#a` only: removing `#b` also detaches C, so `#a`, still on the page, loses its controller.
- **Proof:** `.audit/2026-12-30/repro/F120/run.cjs`, jsdom with the built Eligius 4.10.1. (1) the list of `#b` is `[B]`, `removeControllerFromElement` says A "was not found", and after `removeElement` on both elements A still hears an event on the bus. (2) the list of `#b` is `[B2, C]`; `removeElement` on `#b` detaches both, and the list of `#a` is empty.
- **Direction:** Give each element its own list and add the controller to it without replacing what is there. Decide when a controller shared by several elements is detached if only one of them goes.

### animateWithClass ends too early with several animations and never ends with includeDescendants when nothing animates

- **Status:** Fixed (Eligius 4.11.0, 7121519)
- **Id:** F121
- **Location:** eligius:src/operation/animate-with-class.ts:160, eligius:src/operation/animate-with-class.ts:179
- **Category:** bug, medium
- **Description:** The first `animationend` removes the element from the pending set, although an element fires one event per CSS animation. The class is then removed and the longer animation is cut off, while `getAnimationEndTime` in the same file does compute the longest one. With `includeDescendants` the function returns before the check for an animation and before the fallback timer. If nothing animates, the promise never settles and the rest of the operation list never runs. The doc comment promises that the operation resolves at once in that case, for example under reduced motion.
- **Failure scenario:** A class with `animation: p .3s, q 2s` is removed after 0.3 s. A class that animates only descendants, in a stylesheet that switches the animation off under `prefers-reduced-motion: reduce`, blocks the action for every visitor with that setting.
- **Proof:** `.audit/2026-12-30/repro/F121/run.cjs`, Chrome with Eligius 4.10.1. Two animations of 0.3 s and 2 s: resolved after 332 ms with the class gone. Descendant animation: resolved after 299 ms normally, still pending after 4 s with reduced motion. A class without an animation: resolved after 1 ms, with `includeDescendants` still pending after 4 s.
- **Direction:** Count an element as done when its longest animation has ended. With `includeDescendants`, look at the animations of the subtree too, so that the no-animation case and the fallback timer apply there. Resolving on the first event of a descendant is documented; keep it or change the documentation with it.

### formatDate prints the day before for a date-only text west of UTC

- **Status:** Fixed (Eligius 4.11.0, 7121519)
- **Id:** F122
- **Location:** eligius:src/operation/format-date.ts:53, eligius:src/operation/format-date.ts:61, eligius:src/operation/compare-date.ts:49
- **Category:** bug, medium
- **Description:** A text such as `'2024-01-05'` goes to `new Date()`, which reads a date without a time as midnight UTC. The tokens are filled with the local getters, so every visitor west of UTC sees the day before. The operation accepts a text and documents that it formats in the local time zone. `compareDate` reads its texts in the same way.
- **Failure scenario:** `formatDate({date: '2024-01-05', format: 'YYYY-MM-DD'})` shows 2024-01-04 in New York and 2024-01-05 in Amsterdam, so an author in Europe does not notice.
- **Proof:** `.audit/2026-12-30/repro/F122/run.cjs`, run with `TZ=America/New_York` and `TZ=Europe/Amsterdam`: `2024-01-04` and `2024-01-05`. `compareDate` of `2024-01-05` with `2024-01-05T00:00` gives -1 and 1.
- **Direction:** Read a text that has only a date as a local date, in one helper that `formatDate` and `compareDate` both use.

### createElement silently drops attributes with the value 0 or an empty text, and aria attributes with false

- **Status:** Fixed (Eligius 4.11.0, 7121519)
- **Id:** F123
- **Location:** eligius:src/operation/create-element.ts:91, eligius:src/operation/set-element-attributes.ts:36
- **Category:** bug, medium
- **Description:** The attributes are filtered with `Boolean(value)`, so not only `undefined` but also `''`, `0` and `false` disappear. The changelog and the spec speak only of undefined values. `alt: ''`, `tabindex: 0`, `value: 0` and `aria-expanded: false` are ordinary, meaningful attributes. `setElementAttributes` passes the values to jQuery and does write these.
- **Failure scenario:** `createElement` of an `img` with `alt: ''` gives an image without an `alt`: a screen reader may read the file name of a decorative image. With `tabindex: 0` the element cannot be focused.
- **Proof:** `.audit/2026-12-30/repro/F123/run.cjs`: `createElement` with `alt: '', tabindex: 0, value: 0, draggable: false, title: 't'` gives `<img title="t">`; `setElementAttributes` with the same attributes gives `<img alt="" tabindex="0" value="0" title="t">`. `run2.cjs`: with `aria-expanded: false, disabled: false` the results are `<button>` and `<button aria-expanded="false">`.
- **Direction:** Leave out only `undefined` and `null`, and give the other values to jQuery as they are, like `setElementAttributes`. Do not only relax the filter: the code writes `String(value)`, so `disabled: false` would become `disabled="false"`, which disables the element.

### setData writes an indexed target such as $scope.variables.items[0] to a property named 'items[0]'

- **Status:** Fixed (Eligius 4.11.0, 7121519)
- **Id:** F124
- **Location:** eligius:src/operation/set-data.ts:121, eligius:src/operation/set-data.ts:195, eligius:src/operation/helper/chain-cache.ts:49
- **Category:** bug, medium
- **Description:** Reading a property chain expands `items[0]` to the segments `items` and `0`. `parseTarget` takes the last segment off before that expansion, so the value is written to a property with the literal name `items[0]`. There is no error. An index earlier in the path works, and so does `items.0`.
- **Failure scenario:** With `$scope.variables.items = [1, 2]`, `setData({properties: {'$scope.variables.items[0]': 9}})` leaves the array as it is, and reading `$scope.variables.items[0]` still gives 1.
- **Proof:** `.audit/2026-12-30/repro/F124/run.cjs`: the variables become `items: [1,2]` and `'items[0]': 9`, and the target reads back 1; the same happens for `$globaldata.g[0]`. `items.0` and `rows[0].x` read back 9.
- **Direction:** Expand the segments of the target with `expandSegments` before the last one is split off, and run the check for forbidden segments on the expanded form.

### eligius/lint reports certain errors for operation fields that hold a `json:` or `config:` placeholder

- **Status:** Fixed (Eligius 4.11.0, 7121519)
- **Id:** F126
- **Location:** eligius:src/lint/rules.ts:100, eligius:src/lint/rules.ts:413, eligius:src/lint/rules.ts:471, eligius:src/lint/rules.ts:575, eligius:src/lint/rules.ts:617, eligius:src/lint/rules.ts:672, eligius:src/lint/rules.ts:707, eligius:src/lint/rules.ts:769
- **Category:** bug, medium
- **Description:** The operation rules read the configuration before placeholders are resolved. The rules for `tween` and `runChoreography` skip strings that match `PLACEHOLDER_PATTERN`. The rules for `requestAction` (E310), `navigateToRoute` (E330), the canvas `renderer` (E320), fixed value lists (E120) and `when` (E131) do not, and compare the text `json:name` itself with the allowed names. The README says that errors are certain.
- **Failure scenario:** `requestAction` with `systemName: 'json:name'`, where `name` is `'B'` and action B exists, works in the engine, but a build that runs the lint fails on E310.
- **Proof:** `node .audit/2026-12-30/repro/eligius-config/repro.mjs`: false E310, E330, E120, E131 and E320 for `json:` values that are valid, given in the `json` option, and false E310 and E131 for `config:`; the `runChoreography` case is clean. `pnpm exec tsx --tsconfig ../eligius/tsconfig.json --import ./.audit/2026-12-30/repro/eligius-config/dom.mjs .audit/2026-12-30/repro/eligius-config/repro3.ts`: the real resolver turns the same data into `B`, `append`, `1==1` and `intro`. The literal `insertionType: 'zz'` is still reported, as it should be.
- **Direction:** Decide in one place whether a value is a literal (no property chain, no placeholder) and use that in every rule.

### eligius/lint reports E001 for a list, number or duration that comes from a `json:` placeholder whose value it does not know

- **Status:** Fixed (Eligius 4.11.0, 7121519)
- **Id:** F127
- **Location:** eligius:src/lint/lint-importer.ts:99, eligius:src/lint/lint-importer.ts:134, eligius:src/lint/types.ts:60, eligius:src/configuration/configuration-resolver.ts:263, eligius:src/configuration/configuration-resolver.ts:784
- **Category:** bug, medium
- **Description:** Without the `json` option, or with `json` as a list of names, the lint uses an empty object for every `json:` value. The resolver then rejects that made-up object where a list, a number or a duration is needed. The option's documentation says that every `json:` name is accepted when it is left out. The resolver stops at its first error, so a real error later in the configuration is hidden too.
- **Failure scenario:** A configuration with `actions: 'json:shared'` runs, but the lint reports "expected an array, got an object".
- **Proof:** `node .audit/2026-12-30/repro/eligius-config/repro.mjs`: E001 at `actions` without options and with `{json: ['shared']}`, clean with `{json: {shared: []}}`; also E001 for `startOperations: 'json:ops'`, a timeline action's `duration: 'json:dur'` and a route's `position: 'json:p'`. The real resolver accepts `actions` and the route position from `json:` (`repro3.ts`, see F126 for the command).
- **Direction:** Treat a value that the lint does not know as unknown: leave out resolver errors about such a stand-in, or say in the message that the value must be given in the `json` option.

### SubtitleImporter throws away the frames of AVID timecodes, so short captions get length zero

- **Status:** Fixed (Eligius 4.11.0, 7121519)
- **Id:** F128
- **Location:** eligius:src/configuration/api/subtitle-converter.ts:64, eligius:src/configuration/api/subtitle-converter.ts:72, eligius:src/controllers/subtitles-controller.ts:150
- **Category:** bug, medium
- **Description:** AVID timecodes are `HH:MM:SS:FF`, but `convertTimeToSeconds` reads only the first three parts. Every start and end is cut to a whole second, almost a second too early at worst. `SubtitlesController` shows a caption while `start <= position < end`, so a caption within one second is never shown. The existing tests only have timecodes that end in `:00`.
- **Failure scenario:** A caption from `00:00:01:00` to `00:00:01:20` never appears.
- **Proof:** `.audit/2026-12-30/repro/eligius-config/repro2.ts` (command as in F126), last line: `importSubtitles(['00:00:01:00 00:00:01:20', 'one', '', '00:00:01:20 00:00:03:12', 'two'])` gives `{start: 1, end: 1}` for `one` and `{start: 1, end: 3}` for `two`.
- **Direction:** Use the fourth part with a frame rate that the caller can set, with a documented default.

### The docs teach built-in operations directly under `at`, in `sequence` and in `stagger … with`; the compiler refuses or breaks them

- **Status:** Fixed (b4afb63)
- **Id:** F132
- **Location:** [packages/cli/src/mcp/knowledge/curriculum/map-actions-and-calls.md:30](../../packages/cli/src/mcp/knowledge/curriculum/map-actions-and-calls.md#L30), [LANGUAGE_SPEC.md:1622](../../LANGUAGE_SPEC.md#L1622), [LANGUAGE_SPEC.md:1630](../../LANGUAGE_SPEC.md#L1630), [LANGUAGE_SPEC.md:1665](../../LANGUAGE_SPEC.md#L1665), [LANGUAGE_SPEC.md:2666](../../LANGUAGE_SPEC.md#L2666), [LANGUAGE_SPEC.md:2683](../../LANGUAGE_SPEC.md#L2683), [LANGUAGE_SPEC.md:2702](../../LANGUAGE_SPEC.md#L2702), [LANGUAGE_SPEC.md:2716](../../LANGUAGE_SPEC.md#L2716), [AGENTS.md:126](../../AGENTS.md#L126), [packages/language/src/validators/operation-call/operation-existence-validator.ts:110](../../packages/language/src/validators/operation-call/operation-existence-validator.ts#L110)
- **Category:** docs, medium
- **Description:** The knowledge page for agents says that actions and operations "both work" in an `at` event and in `sequence` and `stagger` items. LANGUAGE_SPEC says the same, with examples such as `at 0s..5s selectElement("#box")`, and AGENTS.md says that the two are called identically. In a timed event, also inside its `for` or `if`, a bare operation is the error `operation-in-timeline-event`. In `sequence` and `stagger` it is compiled to a `requestAction` for an action that does not exist. The page `map-program-and-config` says it correctly, so the docs contradict each other.
- **Failure scenario:** Somebody, or an agent that reads `map-actions-and-calls`, copies an example and gets an error, or, in a `sequence`, a program that compiles and fails when it plays.
- **Proof:** `eligian check .audit/2026-12-30/repro/docs/bareop.eligian` (the example of section 6.2): "Operation 'selectElement' cannot be used directly in timeline events". `forbare.eligian` (the `for` example): the same for `addClass`. `seq.eligian` (`sequence { selectElement("#title") for 2s }` and `stagger … with selectElement("#box")`): `compile` succeeds, `check` gives three `eligius-E310` "there is no action named 'selectElement'", and `smoke` fails with "could not retrieve action 'selectElement'".
- **Direction:** Say in all three documents that the call of a timed event, a sequence item or a stagger item must be an action, and that operations go in a `[ … ]` block; replace the examples. It would also help to let `operation-in-timeline-event` cover `sequence` and `stagger`, so that `compile` and the editor say it too.

### The docs say a constant can be read as `$globaldata.<name>` or `$scope.variables.<name>`; a constant the compiler can compute is not there

- **Status:** Fixed (b4afb63)
- **Id:** F134
- **Location:** [packages/cli/src/mcp/knowledge/curriculum/not-eligian.md:25](../../packages/cli/src/mcp/knowledge/curriculum/not-eligian.md#L25), [packages/cli/src/mcp/knowledge/curriculum/not-eligian.md:32](../../packages/cli/src/mcp/knowledge/curriculum/not-eligian.md#L32), [LANGUAGE_SPEC.md:1002](../../LANGUAGE_SPEC.md#L1002), [LANGUAGE_SPEC.md:3622](../../LANGUAGE_SPEC.md#L3622), [LANGUAGE_SPEC.md:3623](../../LANGUAGE_SPEC.md#L3623), [LANGUAGE_SPEC.md:3840](../../LANGUAGE_SPEC.md#L3840), [LANGUAGE_SPEC.md:3877](../../LANGUAGE_SPEC.md#L3877), [LANGUAGE_SPEC.md:3881](../../LANGUAGE_SPEC.md#L3881), [packages/language/src/eligian.langium:592](../../packages/language/src/eligian.langium#L592), [packages/language/src/eligian.langium:1014](../../packages/language/src/eligian.langium#L1014)
- **Category:** docs, medium
- **Description:** LANGUAGE_SPEC and the knowledge page `not-eligian` say that a top-level `const` is `$globaldata.<name>` and one in an action `$scope.variables.<name>`; the spec marks `wait($scope.variables.speed)` as "Also correct (explicit)". The compiler puts a value that it can compute in the places where `@name` is written and stores nothing. The page `map-program-and-config` says this correctly.
- **Failure scenario:** `setElementContent($globaldata.theme)` with `const theme = "dark"` changes nothing on the page, and no message says why.
- **Proof:** In `.audit/2026-12-30/repro/verify-b/`: `c1.eligian` (`$globaldata.theme`) has 0 errors in `check`, and `eligian smoke --scenario sc.json` gives "text expected \"dark\", got \"T\""; with `@theme` (`c1ok.eligian`) it passes. `c2.eligian` (`wait($scope.variables.speed)`) also has 0 errors in `check`, and smoke gives "property chain 'variables.speed' cannot be resolved".
- **Direction:** Document `@name` as the way to read a constant, and say that the chains exist only for values that are not known at compile time. Correct the two grammar comments too.

### Two type checkers for call arguments: the same wrong argument is an error or accepted depending on where the call stands and on whether it is a constant

- **Status:** Fixed (3cb4915)
- **Id:** F140
- **Location:** [packages/language/src/compiler/operations/validation/parameter-types.ts:23](../../packages/language/src/compiler/operations/validation/parameter-types.ts#L23), [packages/language/src/compiler/operations/validation/parameter-types.ts:110](../../packages/language/src/compiler/operations/validation/parameter-types.ts#L110), [packages/language/src/type-system-typir/eligian-type-system.ts:250](../../packages/language/src/type-system-typir/eligian-type-system.ts#L250), [packages/language/src/type-system-typir/eligian-type-system.ts:314](../../packages/language/src/type-system-typir/eligian-type-system.ts#L314), [packages/language/src/type-system-typir/eligian-type-system.ts:482](../../packages/language/src/type-system-typir/eligian-type-system.ts#L482)
- **Category:** duplication, medium
- **Description:** The type of an argument is inferred twice. For built-in operations `inferArgumentType` looks at the kind of node only and accepts every reference and every operator expression as a runtime value. For action calls Typir infers through constants, annotated parameters and operators, but calls inside action bodies, inline blocks and `on enter` / `on leave` are left out. The comment gives as reason that parameters cannot be typed there; `ParameterReference` has an inference rule now.
- **Failure scenario:** `selectElement(@n)` with `const n = 5` compiles to a selector that is the number 5, without a message. A wrong argument of an action is reported when the call is the event itself and not when it stands in a block or in another action.
- **Proof:** `eligian check` on the programs in `.audit/2026-12-30/repro/F140/`: `op5.eligian` (`selectElement(5)`) gives the error `parameter_type`; `opn.eligian` (`selectElement(@n)`) gives 0 errors, and the compiled JSON has `"selector": 5`. In `act.eligian`, `at 0s..1s a(@n)` and `at 1s..2s a(5)` give `type-mismatch`; `at 2s..3s [ a(5) ] [ ]` and `action d() [ a(5) ]` give nothing.
- **Direction:** Use the Typir inference for the arguments of operations too, with one table from `ParameterType` to a basic type, and check action calls in every position. This can give new errors in programs that pass now, so run it over the examples first, and consider warnings to begin with.

### The container selector check is a second copy of reportSelectorIssues, and its quick fix writes a broken selector

- **Status:** Fixed (caf93f1)
- **Id:** F141
- **Location:** [packages/language/src/validators/timeline-validator.ts:448](../../packages/language/src/validators/timeline-validator.ts#L448), [packages/language/src/css/selector-validation.ts:17](../../packages/language/src/css/selector-validation.ts#L17), [packages/language/src/css/did-you-mean-fix.ts:20](../../packages/language/src/css/did-you-mean-fix.ts#L20)
- **Category:** duplication, medium
- **Description:** `checkTimelineContainerSelector` repeats 'parse the selector, report unknown classes and ids' instead of calling `reportSelectorIssues`. It uses the same codes with another message: its suggestions start with a dot, and unknown ids get none. The quick fix reads the suggestions out of the message and replaces only the name after the dot, so it fits the shared version and not this copy.
- **Failure scenario:** The preferred quick fix on a mistyped container class replaces one error by another. For a mistyped id there is no suggestion and no fix.
- **Proof:** `pnpm exec tsx .audit/2026-12-30/repro/F141/t.ts` runs the validator and `didYouMeanCodeActions`. For `in ".page-containr"` the fix `Change to '.page-container'` writes `in "..page-container"`, and the next validation says `Unknown CSS class in timeline container selector: ''`. For `in "#stge"` there is no fix. The same two mistakes in `selectElement` get correct fixes (`stage`, `page-container`).
- **Direction:** Call `reportSelectorIssues` with the property `containerSelector` and keep only the check for an empty selector here. Let the quick fix take the suggestions from the `data` of the diagnostic, which has them already.

### The preview has its own module resolver for host modules, which refuses modules that bundle, dev and smoke accept

- **Status:** Fixed (afa0917)
- **Id:** F147
- **Location:** [packages/extension/src/extension/preview/host-bundler-worker.ts:26](../../packages/extension/src/extension/preview/host-bundler-worker.ts#L26), [packages/extension/src/extension/preview/host-bundler-worker.ts:57](../../packages/extension/src/extension/preview/host-bundler-worker.ts#L57), [packages/extension/src/extension/preview/host-bundler-worker.ts:122](../../packages/extension/src/extension/preview/host-bundler-worker.ts#L122), [packages/cli/src/dev/host-module.ts:70](../../packages/cli/src/dev/host-module.ts#L70), [packages/cli/src/bundler/runtime-bundler.ts:408](../../packages/cli/src/bundler/runtime-bundler.ts#L408), [packages/cli/src/dev/outside-files.ts:19](../../packages/cli/src/dev/outside-files.ts#L19), [packages/language/src/css/unused-classes.ts:31](../../packages/language/src/css/unused-classes.ts#L31)
- **Category:** duplication, medium
- **Description:** The CLI lets esbuild resolve the imports of a host module. The preview runs esbuild-wasm, which has no file system, so its worker resolves them itself, with a list of extensions and Node's `require.resolve`. It misses two rules of esbuild: `./x.js` may stand for `x.ts`, and a package may export only an `import` condition. `outside-files.ts` and `unused-classes.ts` have two more lists of module endings; these do know the first rule.
- **Failure scenario:** The preview shows an error in place of a presentation that checks, bundles and smoke-tests clean. TypeScript code that writes `.js` in its imports, and packages that are only ES modules, are both common.
- **Proof:** `pnpm exec tsx .audit/2026-12-30/repro/F147/r.ts` gives the same host modules to the built worker (through `HostBundler`) and to `loadHostModule`. `import { hi } from './panel.js'` beside `panel.ts`: the CLI loads it, the preview answers `Cannot find './panel.js'`. A package with `"exports": {".": {"import": "./i.js"}}`: the CLI loads it, the preview answers `Cannot find package 'esmonly'`. The control `./panel` works in both. `eligian check`, `smoke` and `--bundle` succeed on both programs.
- **Direction:** Teach the worker's resolver these rules: `.js` to `.ts` / `.tsx`, and the `import`, `module` and `browser` conditions of package exports. Run one set of module cases through both bundlers in the tests. The list of module endings can be shared with `outside-files.ts` and `unused-classes.ts`.

### Several pieces of code follow the files a program names, each with another regular expression: dev misses changes and check gives a false css-unused-class

- **Status:** Fixed (afa0917)
- **Id:** F148
- **Location:** [packages/cli/src/dev/outside-files.ts:17](../../packages/cli/src/dev/outside-files.ts#L17), [packages/cli/src/dev/outside-files.ts:48](../../packages/cli/src/dev/outside-files.ts#L48), [packages/language/src/css/unused-classes.ts:36](../../packages/language/src/css/unused-classes.ts#L36), [packages/language/src/css/unused-classes.ts:42](../../packages/language/src/css/unused-classes.ts#L42), [packages/cli/src/mcp/tools/verify-accessibility.ts:92](../../packages/cli/src/mcp/tools/verify-accessibility.ts#L92), [packages/cli/src/render/a11y.ts:236](../../packages/cli/src/render/a11y.ts#L236), [packages/cli/src/mcp/tools/project.ts:443](../../packages/cli/src/mcp/tools/project.ts#L443)
- **Category:** duplication, medium
- **Description:** `outsideFiles`, `collectTexts`, `textOf` and `createPlaces` each find the files of a program with a regular expression over its text; `eligian_project` does it from the AST. They differ in what a path may be. `outsideFiles` wants a leading `./` or `../` and no space. `collectTexts` takes bare names, but no space and no letter outside ASCII. `textOf` wants a leading dot and a short list of extensions. `createPlaces` takes double quotes only and does not look into libraries.
- **Failure scenario:** `eligian dev` does not rebuild when a shared stylesheet behind `@import "theme.css"`, or a shared layout with a space in its name, changes. `eligian check` warns about a class that the layout does use, when the name of the layout has a space.
- **Proof:** Dev: `eligian dev .audit/2026-12-30/repro/F148/app/main.eligian --port 0`, with `../shared/base.css` (which has `@import "theme.css"`) and `../shared/my layout.html`. Changing `theme.css` and the layout gave no rebuild; changing `base.css` did. `.audit/2026-12-30/repro/F148/o.ts`: `outsideFiles` returns only `base.css`. Check: `eligian check .audit/2026-12-30/repro/F148/check1` (layout `./my layout.html` with the class `panel-wide`) warns `Nothing uses the class 'panel-wide'`; the same layout named `mylayout.html` gives no warning. The rules of `textOf` and `createPlaces` were read, not run.
- **Direction:** One function in `packages/language` that gives the files of a program: its own imports from the tokens or the AST, so that it also works on a program that does not parse, which `dev` needs, and the references in CSS, HTML and code from one tolerant scanner. The callers filter its result.

### Typir and the Langium validators share the rules without a border: mistakes in the languages block are reported twice, and argument types of an action call are checked in some places only

- **Status:** Fixed (3cb4915)
- **Id:** F165
- **Location:** [packages/language/src/type-system-typir/validation/languages-validation.ts:42](../../packages/language/src/type-system-typir/validation/languages-validation.ts#L42), [packages/language/src/validators/languages-validator.ts:20](../../packages/language/src/validators/languages-validator.ts#L20), [packages/language/src/validators/languages-validator.ts:80](../../packages/language/src/validators/languages-validator.ts#L80), [packages/language/src/type-system-typir/eligian-type-system.ts:434](../../packages/language/src/type-system-typir/eligian-type-system.ts#L434), [packages/language/src/type-system-typir/eligian-type-system.ts:481](../../packages/language/src/type-system-typir/eligian-type-system.ts#L481), [packages/language/src/compiler/operations/validation/parameter-types.ts:23](../../packages/language/src/compiler/operations/validation/parameter-types.ts#L23), [packages/language/src/validators/default-import-validator.ts:41](../../packages/language/src/validators/default-import-validator.ts#L41), [packages/language/src/type-system-typir/utils/asset-type-inferrer.ts:33](../../packages/language/src/type-system-typir/utils/asset-type-inferrer.ts#L33), [packages/language/src/utils/asset-type-inference.ts:24](../../packages/language/src/utils/asset-type-inference.ts#L24)
- **Category:** architecture, medium
- **Description:** The three rules of the languages block (duplicate code, no default, several defaults) exist in the Typir folder and in a Langium validator, with different codes and texts, and both run. Argument types of a built-in operation are checked by the Langium validator with its own inference; those of an action call by Typir, and only for the call of an `at` event (also inside its `for` / `if`) and of a sequence item. Calls in inline `[ ... ]` blocks, in `on enter` / `on leave` and in action bodies are not checked. The README of the type system (type-system-typir/README.md, under *Parameter Type Annotations*) states this limit; LANGUAGE_SPEC 9.3 does not. Two tables of file extensions differ on `.htm`, `.ogg` and unknown extensions. The rule for a doubled default import is reported once: its Langium copy, `validateDefaultImports`, is only used by its own spec, so it is dead code.
- **Failure scenario:** Two mistakes in a languages block give four errors. An annotation `n: number` rejects `at 0s..5s a("one")`, but the same call in a block passes the check.
- **Proof:** In `.audit/2026-12-30/repro/F165/`: `eligian check` on `lang.eligian` prints missing_default_marker, languages-missing-default, duplicate_language_code and languages-duplicate-code; `multi.eligian` prints multiple_default_markers and languages-multiple-defaults, but import-duplicate-default once. `args.eligian` has six calls with a wrong type and 3 errors (the event, the `for` event, the sequence item); `args-unchecked.eligian`, with only the other three, has 0 errors. `pnpm exec tsx tables.ts`: `.htm`, `.ogg` and `.xyz` give html, media, html in one table and undefined in the other.
- **Direction:** Remove the languages rules from Typir and keep the Langium ones. Delete `validateDefaultImports` with its spec and the second extension table. Check the arguments of action calls in the operation-call validator, wherever the call stands; parameters forwarded in an action body count as unknown unless they are annotated. This reports new errors in programs that pass today, so it is a breaking change.

### Tools read Eligian source with their own regular expressions instead of the parser or the existing tokenizer, and get valid programs wrong

- **Status:** Fixed (5e3afe8)
- **Id:** F167
- **Location:** [packages/cli/src/check/files.ts:10](../../packages/cli/src/check/files.ts#L10), [packages/cli/src/mcp/tools/verify.ts:125](../../packages/cli/src/mcp/tools/verify.ts#L125), [packages/cli/src/mcp/tools/verify.ts:127](../../packages/cli/src/mcp/tools/verify.ts#L127), [packages/cli/src/mcp/tools/verify.ts:218](../../packages/cli/src/mcp/tools/verify.ts#L218), [packages/cli/src/render/a11y.ts:244](../../packages/cli/src/render/a11y.ts#L244), [packages/cli/src/render/a11y.ts:259](../../packages/cli/src/render/a11y.ts#L259), [packages/cli/src/mcp/brief/known-programs.ts:57](../../packages/cli/src/mcp/brief/known-programs.ts#L57), [packages/cli/src/mcp/brief/known-programs.ts:124](../../packages/cli/src/mcp/brief/known-programs.ts#L124), [packages/cli/src/mcp/evals/assert.ts:474](../../packages/cli/src/mcp/evals/assert.ts#L474), [packages/cli/scripts/capture-bundle-baseline.ts:61](../../packages/cli/scripts/capture-bundle-baseline.ts#L61), [packages/extension/src/extension/locale-editor/LocaleUsageTracker.ts:51](../../packages/extension/src/extension/locale-editor/LocaleUsageTracker.ts#L51), [packages/extension/src/extension/locale-link-provider.ts:47](../../packages/extension/src/extension/locale-link-provider.ts#L47), [packages/extension/src/extension/commands/locale.ts:70](../../packages/extension/src/extension/commands/locale.ts#L70)
- **Category:** architecture, medium
- **Description:** Simple facts of a source text (is it a library, which timelines, which layout, where is a key used) are found with private regular expressions in at least seven files. Most know only double quotes, while the grammar has both kinds. `isLibrary` of the check removes block comments before line comments, so a `/*` inside a `//` line starts a block comment. It is used by check, smoke, a11y and the MCP tools. A scanner that handles comments, both quotes and escapes exists in known-programs.ts, but only the brief and init use it; capture-bundle-baseline.ts has a third, correct `isLibrary`.
- **Failure scenario:** (1) A library that starts with `// The files of lib/*.eligian` and has a `/** ... */` further down is taken for a program: check and smoke fail on a valid library. (2) `timeline 'main'` is not found by `eligian_verify`, so its storyboard step fails. (3) The locale editor finds no use of a key in `route "a" at 0s label key "nav.a"` or in `addController('LabelController', 'nav.a')`, so deleting that key gives no warning. It does count a use inside a comment.
- **Proof:** In `.audit/2026-12-30/repro/F167/`: `eligian check lib/tools.eligian` gives 'checks clean but does not compile' (1 error) and smoke fails; `lib/control.eligian`, the same file without the first line, is clean in both. `pnpm exec vitest run --root` on that directory: `verify.spec.ts` calls the real tool on the same project with both kinds of quotes, which gives ok: true with double quotes and with single quotes 'STORYBOARD.md has beats for "main", and the program has no such timeline'; `locale.spec.ts` runs `searchWorkspace` on a stubbed workspace, which gives 1, 0, 0 and 1 files for the four texts. The dialog in VS Code itself was not opened.
- **Direction:** Move the tokenizer and `scanProgram` out of the brief into a module without dependencies, and answer library, timelines and layout from it. Use the AST where a parsed document is at hand. The key search of the locale editor should become a request to the language server.

### The language package has two generated tables of the Eligius operations with different rules, so completion shows parameters in an order the call does not have

- **Status:** Fixed (2929b7c)
- **Id:** F168
- **Location:** [packages/language/src/completion/generate-metadata.ts:42](../../packages/language/src/completion/generate-metadata.ts#L42), [packages/language/src/completion/generate-metadata.ts:80](../../packages/language/src/completion/generate-metadata.ts#L80), [packages/language/src/completion/registry.ts:21](../../packages/language/src/completion/registry.ts#L21), [packages/language/src/completion/operations.ts:84](../../packages/language/src/completion/operations.ts#L84), [packages/language/src/compiler/operations/generate-registry.ts:31](../../packages/language/src/compiler/operations/generate-registry.ts#L31), [packages/language/src/compiler/operations/metadata-converter.ts:233](../../packages/language/src/compiler/operations/metadata-converter.ts#L233), [packages/language/src/compiler/operations/index.ts:25](../../packages/language/src/compiler/operations/index.ts#L25), [packages/language/src/compiler/operations/host-operations.ts:169](../../packages/language/src/compiler/operations/host-operations.ts#L169), [packages/language/src/compiler/operations/host-operations.ts:195](../../packages/language/src/compiler/operations/host-operations.ts#L195), [packages/language/src/hover/hover-builders.ts:38](../../packages/language/src/hover/hover-builders.ts#L38)
- **Category:** architecture, medium
- **Description:** The registry of compiler/operations puts required parameters first, because arguments are given by position; the compiler and the hover use it. Completion has a generator, a table and a description text of its own, with the parameters in the order of the Eligius metadata. `addController` is written by hand in both. For controllers the only table is the one in the completion folder, so the compiler, the validators and the accessibility check import it from there, and host-operations.ts converts it in two functions, one of which keeps only the first type of a host parameter.
- **Failure scenario:** The completion of `animate` lists animationEasing, animationProperties, animationDuration; the call takes animationProperties, animationDuration, animationEasing. The same goes for broadcastEvent, clearStorage and setOperationData. For three of the four the check then reports wrong types. `broadcastEvent([1], "topic", "my-event")`, in the order completion shows, passes without a message and broadcasts an event named "topic".
- **Proof:** In `.audit/2026-12-30/repro/F168/`: `pnpm exec tsx diff.ts` compares both tables: 4 of 83 operations differ (forEach, breakForEach and continueForEach are left out of completion on purpose). `completion.ts` asks the real completion provider at `ani` and prints its text next to the hover's, in the two orders. `eligian check calls.eligian` reports 6 errors, on animate, setOperationData and clearStorage, and none on broadcastEvent.
- **Direction:** Generate one table for operations and one for controllers in compiler/operations, in the order of the call. Completion filters the loop operations out when it reads it. Remove the operation and controller parts of completion/generate-metadata.ts and completion/registry.ts; the timeline events can stay there.

### The timeline hover computes the duration with its own, weaker model than the compiler and the inlay hint

- **Status:** Fixed (5905915)
- **Id:** F009
- **Location:** [packages/language/src/hover/timeline-hover.ts:18](../../packages/language/src/hover/timeline-hover.ts#L18), [packages/language/src/hover/timeline-hover.ts:53](../../packages/language/src/hover/timeline-hover.ts#L53), [packages/language/src/compiler/transformers/time-resolver.ts:139](../../packages/language/src/compiler/transformers/time-resolver.ts#L139), [packages/language/src/compiler/transformers/time-resolver.ts:179](../../packages/language/src/compiler/transformers/time-resolver.ts#L179), [packages/language/src/lsp/eligian-inlay-hint-provider.ts:184](../../packages/language/src/lsp/eligian-inlay-hint-provider.ts#L184)
- **Category:** duplication, low
- **Description:** `effectiveDuration` promises the duration "as the compiler will emit it", but evaluates the events itself. It gives up on every sequence, stagger, relative time and label time, and it does not round. The inlay hint on the same line uses `resolveTimelineTimes` and does know the duration. The copy is small; it is reported because the two disagree on ordinary programs.
- **Failure scenario:** For `sequence { f() for 2s  f() for 3s }` the hover says `computed from the events when compiling` while the inlay hint shows 5s. For `at 0.1s for 0.2s [ … ] [ ]` the hover shows `0.30000000000000004s`.
- **Proof:** `node_modules/.bin/tsx .audit/2026-12-30/repro/lang-lsp/ide.ts`, the lines `#dur` and `#hover duration`. `effectiveDuration` against `resolveTimelineTimes`: undefined / 8 (relative times), undefined / 5 (sequence), 0.30000000000000004 / 0.3, undefined / 7 (label times).
- **Direction:** Use `resolveTimelineTimes(timeline).duration` and `formatSeconds` in the hover, and keep only the test on `timeline.duration` for the text `(explicit)`. Remove `effectiveDuration` and point its test in `open-ranges-ide.spec.ts` at the hover. The inlay hints already import the resolver, so there is no new dependency direction.

### The language-code pattern is written out seven times, and the locale editor's 'add locale' check is stricter

- **Status:** Fixed (ef94404)
- **Id:** F018
- **Location:** [packages/language/src/labels/types.ts:121](../../packages/language/src/labels/types.ts#L121), [packages/language/src/compiler/constants.ts:34](../../packages/language/src/compiler/constants.ts#L34), [packages/language/src/schemas/locales-schema.json:9](../../packages/language/src/schemas/locales-schema.json#L9), [packages/cli/src/mcp/brief/references.ts:17](../../packages/cli/src/mcp/brief/references.ts#L17), [packages/extension/src/extension/locale-editor/LocaleValidation.ts:16](../../packages/extension/src/extension/locale-editor/LocaleValidation.ts#L16), [packages/extension/media/locale-editor-core.ts:146](../../packages/extension/media/locale-editor-core.ts#L146), [packages/extension/media/locale-editor-core.ts:177](../../packages/extension/media/locale-editor-core.ts#L177), [packages/extension/media/locale-editor-core.ts:544](../../packages/extension/media/locale-editor-core.ts#L544)
- **Category:** duplication, low
- **Description:** The rule '2-3 lower-case letters, a hyphen, 2-3 upper-case letters' is written out in seven places. An eighth, `validateLocaleCode` in the locale editor, accepts exactly two and two. The language package has two functions named `isValidLanguageCode` on two separate constants. The comment at locale-editor.ts:1619 says that the webview and the core never drift, but the function it calls is the one that differs.
- **Failure scenario:** A program with the language `fil-PH` and a locales file with that key is valid, but the *Add locale* dialog refuses `fil-PH`. Widening the rule needs eight edits.
- **Proof:** `.audit/2026-12-30/repro/F018/run.ts` runs the copies on `fil-PH`: `validateLocaleCode` answers 'Locale must be in format xx-XX (e.g., en-US, nl-NL)', the six other functions and patterns accept it. `node packages/cli/bin/cli.js check` on `.audit/2026-12-30/repro/F018/main.eligian`, which uses `fil-PH` and a locales.json with it: 0 errors, 0 warnings.
- **Direction:** Export one pattern from a small module without other imports (shared-utils), so that the webview and the brief can use it without loading the language, and use it in all places. Tie the JSON schema's pattern to it with a test.

### In a stylesheet with a byte order mark, the accessibility findings are one character off and the quick fix leaves broken CSS

- **Status:** Fixed (0a715fd)
- **Id:** F024
- **Location:** [packages/language/src/a11y/a11y-check.ts:325](../../packages/language/src/a11y/a11y-check.ts#L325), [packages/language/src/a11y/a11y-check.ts:326](../../packages/language/src/a11y/a11y-check.ts#L326), [packages/language/src/a11y/css-a11y.ts:19](../../packages/language/src/a11y/css-a11y.ts#L19), [packages/language/src/a11y/css-a11y.ts:251](../../packages/language/src/a11y/css-a11y.ts#L251)
- **Category:** bug, low
- **Description:** PostCSS removes a leading byte order mark, so its offsets count from after it. `toDiagnostic` turns those offsets into line and column with the text as read, which still has the mark. The places of the findings of css-a11y.ts in such a file are one character too early. For `a11y-focus-outline-removed` that range is also what its quick fix deletes.
- **Failure scenario:** A stylesheet saved as UTF-8 with a byte order mark has `.b:focus { outline: none }`. Applying the quick fix leaves `.b:focus {e }`. Low: such files are not common, and the damage is visible.
- **Proof:** `node packages/cli/bin/cli.js check --format json` on `.audit/2026-12-30/repro/F024/bom/main.eligian`: the quick fix range is 2:11 to 2:24 with an empty text, while the declaration is at 2:12 to 2:25. `.audit/2026-12-30/repro/F024/apply.mjs` applies it to the file: `.b:focus {e }`.
- **Direction:** Remove the mark in the shared readers, or take the position from the PostCSS input as css-check.ts does, so that offsets and text come from the same string.

### The languages block is validated twice, by Typir and by Langium, so every mistake gives two errors with different codes

- **Status:** Fixed (15ba9ba)
- **Id:** F035
- **Location:** [packages/language/src/type-system-typir/validation/languages-validation.ts:72](../../packages/language/src/type-system-typir/validation/languages-validation.ts#L72), [packages/language/src/type-system-typir/validation/languages-validation.ts:88](../../packages/language/src/type-system-typir/validation/languages-validation.ts#L88), [packages/language/src/validators/languages-validator.ts:20](../../packages/language/src/validators/languages-validator.ts#L20), [packages/language/src/validators/languages-validator.ts:80](../../packages/language/src/validators/languages-validator.ts#L80), [packages/language/src/eligian-validator.ts:241](../../packages/language/src/eligian-validator.ts#L241), [packages/language/src/eligian-validator.ts:243](../../packages/language/src/eligian-validator.ts#L243), [packages/language/src/validators/codes.ts:215](../../packages/language/src/validators/codes.ts#L215), [packages/language/src/type-system-typir/eligian-type-system.ts:212](../../packages/language/src/type-system-typir/eligian-type-system.ts#L212)
- **Category:** duplication, low
- **Description:** "No duplicate code" and "exactly one `*` with several languages" exist in full in both files, and both are registered. The copies differ in wording, code and place: for two markers Langium marks the whole block and Typir the second entry. The comment in the Typir file calls its rules additional, but they find nothing that the Langium rules do not. The knowledge docs carry three extra codes for the same mistakes.
- **Failure scenario:** A `languages` block with two entries and no `*` gives two errors at the same place. A change of a rule has to be made twice. The program is rejected either way, hence low.
- **Proof:** `node packages/cli/bin/cli.js check` in .audit/2026-12-30/repro/lang-types. nodef.eligian: `missing_default_marker` and `languages-missing-default`, both at 1:1. dup.eligian (two mistakes): `multiple_default_markers` 1:1, `duplicate_language_code` 3:5, `languages-duplicate-code` 3:5, `languages-multiple-defaults` 3:3.
- **Direction:** Keep the Langium validator, which also checks the code format and the empty block, and let its rule for several markers mark the extra entry. Remove `languages-validation.ts`, its registration, its three codes, their knowledge docs and the mentions in `map-locales-and-languages.md`, `diagnostic-codes.spec.ts` and `diagnostic-code-registry.spec.ts`. The three codes disappear from the JSON output, which is a breaking change for who matches on them.

### Validating event-time references is quadratic: isLabelBefore walks the AST of the whole timeline for each reference

- **Status:** Fixed (5905915)
- **Id:** F038
- **Location:** [packages/language/src/utils/time-constants.ts:211](../../packages/language/src/utils/time-constants.ts#L211), [packages/language/src/utils/time-constants.ts:212](../../packages/language/src/utils/time-constants.ts#L212), [packages/language/src/validators/timeline-validator.ts:641](../../packages/language/src/validators/timeline-validator.ts#L641), [packages/language/src/validators/timeline-validator.ts:700](../../packages/language/src/validators/timeline-validator.ts#L700), [packages/language/src/utils/time-constants.ts:227](../../packages/language/src/utils/time-constants.ts#L227), [packages/language/src/eligian-scope-provider.ts:367](../../packages/language/src/eligian-scope-provider.ts#L367)
- **Category:** performance, low
- **Description:** To find the event that holds a reference, `isLabelBefore` streams the AST nodes of the events from the start of the timeline until it meets the node. The validator calls it for each label or mark reference. The scope provider adds a smaller part: it builds the label descriptions of the timeline again for each reference. Low, because with a program of realistic size the loss is some tens of milliseconds per validation; it grows fast only in generated timelines with hundreds of labelled events.
- **Failure scenario:** In the editor, each validation of the tour spends about 20 ms here that is not needed. A generated timeline of 400 events that each start at the end of the previous one validates about seven times slower than the same timeline with absolute times.
- **Proof:** `node_modules/.bin/tsx .audit/2026-12-30/repro/F038/direct.ts`: the 219 references of examples/eligian-tour/tour.eligian cost 19 to 38 ms in `isLabelBefore` and 0.2 to 0.4 ms when the event is found through `$container`, with the same answers. `.audit/2026-12-30/repro/F038/time.ts`: validating the whole tour takes 246 ms. Generated timelines, absolute times against label times: 100 events 70 / 141 ms, 200 events 92 / 287 ms, 400 events 122 / 846 ms; linking 400 events 83 / 374 ms.
- **Direction:** Climb `$container` from the node to the event, mark or sequence item, and compare positions. `direct.ts` has a version that gives the same answers on the tour. Build the label scope once per timeline and document version.

### A video or audio timeline that plays a web address is reported as a missing file

- **Status:** Fixed (8701f74)
- **Id:** F046
- **Location:** [packages/language/src/compiler/timeline-review.ts:147](../../packages/language/src/compiler/timeline-review.ts#L147), [packages/language/src/utils/media-length.ts:39](../../packages/language/src/utils/media-length.ts#L39), [packages/cli/src/bundler/asset-collector.ts:239](../../packages/cli/src/bundler/asset-collector.ts#L239), [packages/cli/src/bundler/url-utils.ts:15](../../packages/cli/src/bundler/url-utils.ts#L15)
- **Category:** bug, low
- **Description:** The review joins every media `from` value onto the directory of the program and checks that the file exists, also for an http(s) address. The media length and the bundler do leave a web address alone, so three places have their own rule for what a local file is, and they disagree. Captions are not affected: a web address there is an error of its own (ABSOLUTE_PATH).
- **Failure scenario:** `timeline "m" in "#app" using video from "https://example.com/a.mp4"`: 'The video file of timeline "m" does not exist: /.../https:/example.com/a.mp4' (media-file-missing), a false warning. The program compiles and bundles with the address as it is.
- **Proof:** In `.audit/2026-12-30/repro/F046/`: `eligian check nocap.eligian` prints the warning; compiled, `src` is the address, and `--bundle` succeeds. `url.eligian`, with a web address for the captions, is rejected with ABSOLUTE_PATH before the review.
- **Direction:** One helper for 'local file reference' in the language package, used by the review, the media length and the bundler (the CLI already imports the language package).

### The update advice has its own package manager detection, which disagrees with findPackageManager

- **Status:** Fixed (8588a9f)
- **Id:** F082
- **Location:** [packages/cli/src/mcp/versions.ts:165](../../packages/cli/src/mcp/versions.ts#L165), [packages/cli/src/mcp/versions.ts:209](../../packages/cli/src/mcp/versions.ts#L209), [packages/shared-utils/src/package-manager.ts:12](../../packages/shared-utils/src/package-manager.ts#L12), [packages/shared-utils/src/package-manager.ts:57](../../packages/shared-utils/src/package-manager.ts#L57), [packages/cli/src/mcp/tools/brief.ts:364](../../packages/cli/src/mcp/tools/brief.ts#L364), [packages/extension/src/extension/mcp/install-state.ts:167](../../packages/extension/src/extension/mcp/install-state.ts#L167), [packages/extension/src/extension/mcp/install-state.ts:179](../../packages/extension/src/extension/mcp/install-state.ts#L179)
- **Category:** duplication, low
- **Description:** `installCommand` in versions.ts walks up the directories with its own table of lockfiles. shared-utils has `findPackageManager` for this, which the brief tool and the extension use. The copy does not read the `packageManager` field of package.json, so the two disagree. The amount of code is small; the disagreement is the reason to report it.
- **Failure scenario:** A project with `"packageManager": "yarn@4.5.0"` and no lockfile of its own, below a directory with a pnpm-lock.yaml. `eligian_project` advises pnpm, while `eligian_brief` and the extension take yarn. Who follows the advice uses the wrong package manager.
- **Proof:** `pnpm exec tsx .audit/2026-12-30/repro/F082/cmp.ts $PWD/.audit/2026-12-30/repro/F082/outer/proj`: `findPackageManager: yarn | extension: yarn install`, and the advice of `versionsReport` says `pnpm add --save-dev eligian@^1.14.0`. `eligian_project` over stdio (`F082/mcp.mjs`) gives the same advice.
- **Direction:** Use `findPackageManager` in versions.ts (the CLI already depends on shared-utils) and keep only a table from the manager to its add command.

### The eval metrics and the promotion evidence do not see diagnostics that eligian_verify reported

- **Status:** Fixed (361fd2b)
- **Id:** F084
- **Location:** [packages/cli/src/mcp/evals/transcript.ts:207](../../packages/cli/src/mcp/evals/transcript.ts#L207), [packages/cli/src/mcp/evals/transcript.ts:258](../../packages/cli/src/mcp/evals/transcript.ts#L258), [packages/cli/src/mcp/evals/transcript.ts:275](../../packages/cli/src/mcp/evals/transcript.ts#L275), [packages/cli/src/mcp/evals/promotion-evidence.ts:29](../../packages/cli/src/mcp/evals/promotion-evidence.ts#L29), [packages/cli/src/mcp/evals/promotion-evidence.ts:57](../../packages/cli/src/mcp/evals/promotion-evidence.ts#L57), [packages/cli/src/mcp/evals/interview.ts:319](../../packages/cli/src/mcp/evals/interview.ts#L319)
- **Category:** bug, low
- **Description:** eligian_verify runs the check itself and logs the same `codes` as eligian_check. The count of rounds knows that, but three other places know only eligian_check: isCheckEntry (hitUnknown, operationsBeforeFirstUnknown), the promotion evidence, and the list of generating tools in measure 1 of the interview (that last one was read, not run). It is an internal tool, and the instructions tell agents to use verify after a clean check, so most diagnostics still come through eligian_check.
- **Failure scenario:** An agent that goes to eligian_verify at once gets an unknown operation. The summary says that it hit none and had read the operations in time. A review code that is reported only through verify is not proposed for promotion.
- **Proof:** In .audit/2026-12-30/repro/cli-evals, with the built bundle: `node t.mjs` gives hitUnknown true / operationsBeforeFirstUnknown false for eligian_check, and false / true for the same transcript with eligian_verify. `node pe.mjs` gives runsWithCode 2, rounds 2, promote true for check, and 0, 0, false for verify, while computeMetrics counts 1 round for both.
- **Direction:** Define once in transcript.ts which tools check a program and use it in all three places. The problems of a verify are cut at 20 (`MAX_PROBLEMS` in tools/verify.ts), so its codes can be incomplete.

### The simulated user is built and started twice, and the hook gives its model the script that the harness leaves out

- **Status:** Fixed (361fd2b)
- **Id:** F087
- **Location:** [packages/cli/src/mcp/evals/interview.ts:1015](../../packages/cli/src/mcp/evals/interview.ts#L1015), [evals/mcp/elicitation-hook.cjs:190](../../evals/mcp/elicitation-hook.cjs#L190), [evals/mcp/elicitation-hook.cjs:219](../../evals/mcp/elicitation-hook.cjs#L219), [evals/mcp/elicitation-hook.cjs:150](../../evals/mcp/elicitation-hook.cjs#L150), [evals/mcp/run.ts:383](../../evals/mcp/run.ts#L383), [evals/mcp/run.ts:729](../../evals/mcp/run.ts#L729), [packages/cli/src/mcp/evals/harness.ts:414](../../packages/cli/src/mcp/evals/harness.ts#L414)
- **Category:** duplication, low
- **Description:** Building the prompt of the simulated user, the arguments of `claude -p` without tools, and starting it exist in the harness and again in elicitation-hook.cjs. The hook is a plain script on purpose, and a test keeps its isolation arguments equal, but not the prompt. The harness leaves the `script` of the sheet out ("the harness fires it, not the model's counting"); run.ts gives the hook the original file, and the hook pastes all of it. The hook also handles a `claude.cmd` on Windows, which run.ts does not.
- **Failure scenario:** With the persona `vague`, the model that decides on a sign-off reads that S2 and C4 change after round 8, also before that change was made. It can refuse a summary that is correct at that moment. What a real model does with it was not measured.
- **Proof:** The hook in mode persona with personas/vague.json and ELIGIAN_EVAL_USER_COMMAND set to .audit/2026-12-30/repro/v-evals/dump.cjs: the prompt that it saves (.audit/2026-12-30/repro/v-evals/prompt.txt) has `"script": [ { "afterRound": 8, …`. `simulatedUserPrompt` with the same sheet has none (`node .audit/2026-12-30/repro/v-evals/h.mjs`). The difference on Windows was only read, not run; run.ts says that it expects claude.exe.
- **Direction:** Let the harness write the sheet without `script` to the scratch directory and pass that path to the hook. Put the arguments and the start of claude in one plain .cjs module next to the hook that run.ts uses too.

### CSS hot reload in the preview stops after the stylesheet is deleted and created again

- **Status:** Fixed (e3f57a0)
- **Id:** F095
- **Location:** [packages/extension/src/extension/base-watcher-manager.ts:250](../../packages/extension/src/extension/base-watcher-manager.ts#L250), [packages/extension/src/extension/base-watcher-manager.ts:254](../../packages/extension/src/extension/base-watcher-manager.ts#L254), [packages/extension/src/extension/base-watcher-manager.ts:271](../../packages/extension/src/extension/base-watcher-manager.ts#L271), [packages/extension/src/extension/base-watcher-manager.ts:296](../../packages/extension/src/extension/base-watcher-manager.ts#L296), [packages/extension/src/extension/preview/PreviewPanel.ts:213](../../packages/extension/src/extension/preview/PreviewPanel.ts#L213), [packages/extension/src/extension/preview/PreviewPanel.ts:1018](../../packages/extension/src/extension/preview/PreviewPanel.ts#L1018)
- **Category:** bug, low
- **Description:** A delete event removes the file from `trackedFiles`. The create and change handlers track it again only when `importsByFile` knows it. The preview fills its `CSSWatcherManager` through `startWatching()` and never through `registerImports()`, so its `importsByFile` is always empty. The earlier audit's finding about ignored create events was fixed for the validation watchers only. The severity is low: that audit notes that VS Code joins a delete and a create that follow each other at once into a change, so an ordinary save by replacing the file is not affected.
- **Failure scenario:** Switch to a git branch without the stylesheet and back, or delete and restore the file. After that, edits to it no longer reach the preview until the .eligian file is saved.
- **Proof:** `.audit/2026-12-30/repro/F095/run.ts` (built like F094, stubbed `vscode`): a change gives 1 reload; delete and create give 0; the next two changes give 0; after `startWatching` again, which a recompile does, 1. The same delete and create on a watcher filled with `registerImports` gives 1.
- **Direction:** Keep the files given to `startWatching` in a set that a delete does not empty, and let create and change events check that set as well as `importsByFile`.

### Locale editor: a file in the legacy label format opens as an empty editor, because nothing shows the legacy panels

- **Status:** Fixed (ef94404)
- **Id:** F098
- **Location:** [packages/extension/media/locale-editor.ts:332](../../packages/extension/media/locale-editor.ts#L332), [packages/extension/media/locale-editor.ts:1107](../../packages/extension/media/locale-editor.ts#L1107), [packages/extension/src/extension/locale-editor/templates/locale-editor.html:488](../../packages/extension/src/extension/locale-editor/templates/locale-editor.html#L488), [packages/extension/src/extension/locale-editor/templates/locale-editor.html:495](../../packages/extension/src/extension/locale-editor/templates/locale-editor.html#L495), [packages/extension/src/extension/locale-editor/templates/locale-editor.html:514](../../packages/extension/src/extension/locale-editor/templates/locale-editor.html#L514), [packages/extension/src/extension/locale-editor/templates/locale-editor.html:517](../../packages/extension/src/extension/locale-editor/templates/locale-editor.html#L517), [packages/extension/src/extension/locale-editor/locale-message-handler.ts:59](../../packages/extension/src/extension/locale-editor/locale-message-handler.ts#L59), [packages/extension/README.md:251](../../packages/extension/README.md#L251)
- **Category:** bug, low
- **Description:** In the template the headers and lists of the legacy format have `display:none`. There is a `showNewFormatUI`, but no code shows the legacy elements, so the groups are drawn into a hidden list. The README says that the editor supports this format. The severity is low because Eligian itself no longer accepts such a file: `locales` with it is a compile error.
- **Failure scenario:** Open `[{"id":"title","labels":[…]}]` in the locale editor: the key tree is empty. The visible buttons '+ Key' and '+ Locale' then warn that the file 'currently contains invalid JSON', which is not true.
- **Proof:** `.audit/2026-12-30/repro/F097/webview.cjs` (built script in Chrome): one group is in the DOM, and `groups-header`, `groups-list`, `translations-header-container` and `translations-container` are not visible. `F097/host.ts`: `add-key` on `legacy.json` gives the warning about invalid JSON. `eligian check` on `F098/p/main.eligian`, which imports that file with `locales`: error `locales-import-error`.
- **Direction:** Remove the legacy format from the editor: the code in the webview and the handler, the HTML and the README text. For such a file, say that the format is no longer supported, and offer a conversion or the text editor.

### The check that keeps source links on this computer is bypassed by `.` or `..` parts in the path

- **Status:** Fixed (8588a9f)
- **Id:** F102
- **Location:** [packages/devtools/src/panel/source-link.tsx:47](../../packages/devtools/src/panel/source-link.tsx#L47), [packages/devtools/src/panel/source-link.tsx:49](../../packages/devtools/src/panel/source-link.tsx#L49), [packages/devtools/src/panel/source-link.tsx:54](../../packages/devtools/src/panel/source-link.tsx#L54), [packages/devtools/src/__tests__/source-link.spec.ts:10](../../packages/devtools/src/__tests__/source-link.spec.ts#L10)
- **Category:** security, low
- **Description:** `editorLink` refuses `//server/share`, because opening it makes Windows log on to that server (its own comment). It only looks at the start of the path and passes `.` and `..` parts on. The browser removes those parts from the link, so a path that passed the check becomes the refused one. The paths come from the source index, which the inspected page can forge; the page is not trusted (`packages/devtools/AGENTS.md`).
- **Failure scenario:** Attacker: a page that the user inspects with Eligius DevTools. It names `/.//evil.example/share/x.eligian` as a source file. The user clicks the link, which shows only `x.eligian:1`, and the editor gets the network path `//evil.example/share/x.eligian`. Low, because it needs a click, Windows and an editor that opens the path without asking.
- **Proof:** `.audit/2026-12-30/repro/verify-b/web/seekcheck.mts` (run with `pnpm exec tsx` in `packages/devtools`), last lines: `parseSourceIndex` accepts the paths, `editorLink` gives `undefined` for `//evil.example/…` but a link for `/.//evil.example/…`, `C:/../..//evil.example/…` and `/a/..//evil.example/…`. The `href` of an `<a>` with each of these links in Chromium is `vscode://file//evil.example/share/x.eligian:1:1`. What VS Code on Windows then does was not tried.
- **Direction:** Refuse a path with an empty, `.` or `..` part after the root or drive, and add these inputs to the table in `source-link.spec.ts`.

### A change of only CHANGELOG.md runs no CI tests, although a CLI test and the packed-tarball step read that file

- **Status:** Fixed (fbdab98)
- **Id:** F108
- **Location:** [scripts/ci-scope.mjs:80](../../scripts/ci-scope.mjs#L80), [packages/cli/src/__tests__/mcp-versions.spec.ts:287](../../packages/cli/src/__tests__/mcp-versions.spec.ts#L287), [.github/workflows/ci.yml:177](../../.github/workflows/ci.yml#L177)
- **Category:** bug, low
- **Description:** The rule for Markdown files in the root gives them no CI part. A CLI test reads the real CHANGELOG.md and requires that its newest CLI release is the version in packages/cli/package.json; the packed-tarball step checks the same. AGENTS.md and the header of `ci-scope.mjs` say that a file outside the package that a test reads needs a rule. LANGUAGE_SPEC.md has one, CHANGELOG.md has not.
- **Failure scenario:** A pull request adds a section for a newer CLI version without the version bump, or breaks the newest heading. No test runs. The nightly run, which runs everything, or the next pull request that touches the CLI then fails on `mcp-versions.spec.ts`. Low, because the nightly run finds it within a day.
- **Proof:** `.audit/2026-12-30/repro/F108/run.mjs` (run from the root): `scopeOf` gives `[]` for a pull request and for a push with only `CHANGELOG.md`, and `language cli website` for `LANGUAGE_SPEC.md`. With a section `## CLI 99.0.0 (2026-12-31)` put in the text in memory, `releasesOf` gives 99.0.0 as newest against 1.14.0 in package.json, which is what the test compares.
- **Direction:** Give CHANGELOG.md its own rule with the part `cli` before the general rule for root Markdown files, and a case in `ci-scope.test.mjs`.

### clearStorage clears the persistent storage for an unknown storageType, which loadFromStorage and saveToStorage refuse

- **Status:** Fixed (Eligius 4.11.0, 7121519)
- **Id:** F125
- **Location:** eligius:src/operation/clear-storage.ts:59, eligius:src/operation/load-from-storage.ts:66, eligius:src/operation/save-to-storage.ts:68
- **Category:** bug, low
- **Description:** The choice of the storage is written three times. Load and save throw for a value other than `'local'` or `'session'`, so that a typo does not silently use persistent storage. `clearStorage` treats everything except `'session'` as localStorage, and without a key it empties all of it for the origin. It takes a wrong value in a hand-written configuration, or one that arrives through a property chain, so the severity is low.
- **Failure scenario:** `clearStorage({storageType: 'sesion'})` empties the localStorage of the origin, also what other pages stored there, instead of failing.
- **Proof:** `.audit/2026-12-30/repro/F125/run.cjs`: with two items in localStorage, `loadFromStorage` and `saveToStorage` throw "storageType must be 'local' or 'session'"; `clearStorage` returns normally and 0 items are left.
- **Direction:** Put the choice of the storage with its check in one helper that the three operations use. Keep a missing `storageType` as localStorage.

### A locale file whose whole content is a `$ref` is not followed

- **Status:** Fixed (Eligius 4.11.0, 7121519)
- **Id:** F129
- **Location:** eligius:src/locale/locale-loader.ts:212, eligius:src/locale/locale-loader.ts:215, eligius:src/locale/locale-loader.ts:382, eligius:src/locale/locale-loader.ts:404
- **Category:** bug, low
- **Description:** `LocaleLoader` follows references recursively, but `_resolveNestedRefs` only looks at the values inside a loaded object, never at the object itself. When a file is itself `{"$ref": …}`, the reference stays in the data. For a locale's own file `loadLocale` then throws and says to use `LocaleLoader`, which was just used. For a nested file nothing is reported. Low, because a file with only a reference is rare.
- **Failure scenario:** `nav.json` is `{"$ref": "./navreal.json"}`: the texts under `nav` are empty, without a message.
- **Proof:** `.audit/2026-12-30/repro/eligius-config/repro2.ts` (command as in F126): for `en.json` = `{"$ref": "./common.json"}`, `load()` returns `{$ref: './common.json'}` without fetching `common.json`, and `loadLocale` throws "is an unresolved external reference". For the nested case `navreal.json` is never fetched and `t('nav.home')` is `""`.
- **Direction:** After each fetch, follow a reference at the root of the file first, with the same rules for relative paths and cycles as for nested references.

### Two quick fixes guess the selection in force with different rules; Insert selectElement inserts an empty selector in stagger and sequence blocks

- **Status:** Fixed (09812a6)
- **Id:** F144
- **Location:** [packages/language/src/lsp/select-element-fix.ts:49](../../packages/language/src/lsp/select-element-fix.ts#L49), [packages/language/src/lsp/move-to-init-fix.ts:84](../../packages/language/src/lsp/move-to-init-fix.ts#L84), [packages/language/src/lsp/move-to-init-fix.ts:186](../../packages/language/src/lsp/move-to-init-fix.ts#L186)
- **Category:** duplication, low
- **Description:** `guessSelector` (*Insert selectElement*) and `selectionAt` (*Move to init*) both decide which element a call is meant for, from earlier `selectElement` calls and from the other block of the event. `selectionAt` has a table with the paired lists of inline events, sequence items, stagger blocks and `each` / `then`. `guessSelector` knows only inline events and endable actions, and it was not extended when the other blocks came.
- **Failure scenario:** In the end block of a stagger or sequence item the quick fix inserts `selectElement("")`, which the author has to fill in, although the start block names the element. The empty string is the documented last resort, so nothing breaks; the fix is only less useful.
- **Proof:** `pnpm exec tsx .audit/2026-12-30/repro/F141/t.ts` (second part). With `selectElement("#box")` in the start block and `removeClass(…)` or `addController("CanvasController", …)` in the end block, *Insert selectElement* gives `"#box"` for `at 0s..5s [ … ] [ … ]`, and `""` for a sequence item, a stagger block and `each` / `then`. On the same CanvasController calls *Move to init* writes `selectElement("#box")` every time.
- **Direction:** One shared function for the selection in force at a call, with the table of paired lists. `guessSelector` keeps its extra fallback on a parameter named like a selector. The table could come from the module proposed in F166.

### Reading url() and @import from CSS is written three times, and the class check does not decode addresses that the bundler does

- **Status:** Fixed (8701f74)
- **Id:** F149
- **Location:** [packages/language/src/css/css-parser.ts:463](../../packages/language/src/css/css-parser.ts#L463), [packages/language/src/css/css-service.ts:141](../../packages/language/src/css/css-service.ts#L141), [packages/language/src/css/css-service.ts:172](../../packages/language/src/css/css-service.ts#L172), [packages/cli/src/bundler/url-utils.ts:15](../../packages/cli/src/bundler/url-utils.ts#L15), [packages/cli/src/bundler/url-utils.ts:51](../../packages/cli/src/bundler/url-utils.ts#L51), [packages/cli/src/bundler/url-utils.ts:63](../../packages/cli/src/bundler/url-utils.ts#L63), [packages/cli/src/bundler/url-utils.ts:77](../../packages/cli/src/bundler/url-utils.ts#L77), [packages/cli/src/bundler/css-imports.ts:28](../../packages/cli/src/bundler/css-imports.ts#L28), [packages/cli/src/bundler/asset-collector.ts:64](../../packages/cli/src/bundler/asset-collector.ts#L64), [packages/cli/src/bundler/css-processor.ts:45](../../packages/cli/src/bundler/css-processor.ts#L45)
- **Category:** duplication, low
- **Description:** The class check, the preview's `rewriteUrls` and the bundler each decide what a local address is, cut off `?query` and `#fragment`, and find the target of an `@import`. The bundler and the preview percent-decode the path; `extractImportTarget` in `css-parser.ts` does not. The test for an external address differs too: the bundler knows only lower-case `http://`, `https://` and `//`, the other two any scheme.
- **Failure scenario:** A stylesheet with `@import "my%20theme.css";` is valid CSS, and the bundler and a browser read it. The class check does not find the file, so its classes are unknown, and that error stops the compile. Writing a plain space avoids it, which is why this is low.
- **Proof:** `.audit/2026-12-30/repro/F149/enc/`: `eligian check m.eligian` gives `Unknown CSS class: 'zed'` twice, and `--bundle` stops with the same error. `.audit/2026-12-30/repro/F149/i.ts`: the bundler's `inlineCssImports` on the same stylesheet gives `.zed{color:red}`. `.audit/2026-12-30/repro/F149/space/`, with a plain space in the `@import`, checks and bundles clean.
- **Direction:** Put the address rules of `url-utils.ts` (local or not, split the suffix, decode, resolve) in `packages/language` or `shared-utils`, and let `css-parser.ts`, `css-service.ts` and the bundler use them. Decoding in `extractImportTarget` alone already fixes the scenario.

### Six tables of media extensions and MIME types disagree: .m4v is not resolved in the preview, a small .ogv is inlined as octet-stream

- **Status:** Fixed (8701f74)
- **Id:** F150
- **Location:** [packages/language/src/compiler/transformers/config-builder.ts:601](../../packages/language/src/compiler/transformers/config-builder.ts#L601), [packages/language/src/type-system-typir/utils/asset-type-inferrer.ts:34](../../packages/language/src/type-system-typir/utils/asset-type-inferrer.ts#L34), [packages/cli/src/serve-file.ts:9](../../packages/cli/src/serve-file.ts#L9), [packages/cli/src/bundler/types.ts:281](../../packages/cli/src/bundler/types.ts#L281), [packages/cli/src/bundler/types.ts:319](../../packages/cli/src/bundler/types.ts#L319), [packages/cli/src/bundler/types.ts:362](../../packages/cli/src/bundler/types.ts#L362), [packages/cli/src/render/render.ts:227](../../packages/cli/src/render/render.ts#L227), [packages/extension/src/extension/preview/MediaResolver.ts:24](../../packages/extension/src/extension/preview/MediaResolver.ts#L24)
- **Category:** duplication, low
- **Description:** The compiler, the file server of `dev` and `render`, the bundler (three lists) and the preview each have their own list. The compiler knows m4v, ogv, oga, aac and flac. The preview has no m4v, ogv, oga, aac, mkv or avif. The file server has no m4v, oga, aac, flac, mov or mkv, and `render` chooses the files that may be heard by that table. The bundler's list of files never to inline has no m4v, ogv or oga.
- **Failure scenario:** A video timeline `from "./clip.m4v"` works in the bundle, but its address is left as written in the preview, and no missing file is reported. A small `.ogv` in a layout goes into the bundle as `data:application/octet-stream`. These extensions are rare, hence low.
- **Proof:** `.audit/2026-12-30/repro/F150/v.eligian` has both. `--bundle` writes `assets/clip.m4v`, and its `index.html` has `data:application/octet-stream;base64,eA==` for `a.ogv`. The real MediaResolver on the compiled config leaves `./clip.m4v` in `positionSource.sources`, with no missing files. `pnpm exec tsx .audit/2026-12-30/repro/F150/m.ts` prints the answer of the compiler, the server and the bundler for each extension. That `render` leaves out .flac and .aac files was only read, from `mediaFiles` and that table.
- **Direction:** One table in `shared-utils`: extension to MIME type and kind (image, video, audio, captions, font). The others derive their lists from it. `.ogg` can be sound or video, so the table must allow the caller to say which.

### Eligian's own table of which literals fit a ParameterType misses dimensionsModifier, so getElementDimensions("+10h") does not compile

- **Status:** Fixed (2929b7c)
- **Id:** F154
- **Location:** [packages/language/src/compiler/operations/validation/parameter-types.ts:110](../../packages/language/src/compiler/operations/validation/parameter-types.ts#L110), [packages/language/src/compiler/operations/validation/parameter-types.ts:123](../../packages/language/src/compiler/operations/validation/parameter-types.ts#L123), [packages/language/src/hover/hover-builders.ts:147](../../packages/language/src/hover/hover-builders.ts#L147), eligius: src/tools/schema-tools/parameter-type-schema.ts:34, eligius: src/operation/get-element-dimensions.ts:14
- **Category:** bug, low
- **Description:** Eligian decides which literal fits a parameter type with substring tests and a list of names in a regular expression. `dimensionsModifier` is in neither, so a string is refused. Eligius has a complete table for the same question, typed so that no type can be forgotten, but there `dimensionsModifier` is wrongly `object`, while the operation takes a string; its published JSON schema has the same mistake. Only the optional parameter of one operation is affected, and there is a way around it.
- **Failure scenario:** `selectElement("#app") getElementDimensions("+10h")` is refused with a message that does not help: it asks for a "ParameterType:dimensionsModifier value".
- **Proof:** In `.audit/2026-12-30/repro/F154`: `check str.eligian` and the compile both give `Parameter 'modifier' expects type 'ParameterType:dimensionsModifier' but got 'string'`; an object (`obj.eligian`) is refused too, only `null` passes. `via.eligian`, with `setOperationData({ modifier: "+10h" }) getElementDimensions()`, compiles and smoke plays it without an error. `jsonschema/operations/get-element-dimensions.json:24` of the installed Eligius says `"type": "object"`.
- **Direction:** Add `dimensionsModifier` to the string types now, with a test that every entry of `PARAMETER_TYPES` is classified. In Eligius, correct the table to `string` and export it from `eligius/metadata`, so that the check and the hover can use it.

### The walk over all operation lists of a configuration is written about ten times, and the copy in selectorLocation forgets event actions

- **Status:** Fixed (5292e66)
- **Id:** F155
- **Location:** [packages/cli/src/smoke/engine-error-format.ts:195](../../packages/cli/src/smoke/engine-error-format.ts#L195), [packages/cli/src/check/review.ts:519](../../packages/cli/src/check/review.ts#L519), [packages/cli/src/mcp/tools/compile.ts:208](../../packages/cli/src/mcp/tools/compile.ts#L208), [packages/cli/src/mcp/tools/compile.ts:413](../../packages/cli/src/mcp/tools/compile.ts#L413), [packages/cli/src/mcp/evals/assert.ts:345](../../packages/cli/src/mcp/evals/assert.ts#L345), [packages/cli/src/bundler/runtime-bundler.ts:23](../../packages/cli/src/bundler/runtime-bundler.ts#L23), [packages/cli/src/bundler/runtime-bundler.ts:87](../../packages/cli/src/bundler/runtime-bundler.ts#L87), [packages/cli/src/bundler/asset-collector.ts:340](../../packages/cli/src/bundler/asset-collector.ts#L340), [packages/language/src/a11y/program-effects.ts:38](../../packages/language/src/a11y/program-effects.ts#L38), [packages/language/src/compiler/eligian-map.ts:82](../../packages/language/src/compiler/eligian-map.ts#L82), eligius src/lint/operation-lists.ts:67
- **Category:** duplication, low
- **Description:** Which lists of operations a configuration has (init, named, event and timeline actions, start and end) is one fact about its shape. Eligius has it as `collectOperationLists`, but its lint entry (`src/lint.ts`) does not export it. Eligian writes the walk again in every place listed. Not all of them want the same: `program-effects.ts` leaves out the named actions on purpose, because it follows them from their callers. `selectorLocation` leaves out `config.eventActions` by mistake. `eligian smoke` and `eligian dev` both use it.
- **Failure scenario:** A `selectElement` in an event action that matches nothing is reported without line and column, so the author has to search for it.
- **Proof:** `.audit/2026-12-30/repro/F155/ev.eligian` has `on event "my-event" action handler() [ selectElement(".missing-thing") ]` and a timeline that broadcasts the event. `node packages/cli/bin/cli.js smoke --strict` on it prints `F155/ev.eligian — 't' at 0s`. `act.eligian`, with the same call in a normal action, prints `F155/act.eligian:3:14 — 't' at 0s`.
- **Direction:** Add `eventActions` to `selectorLocation` first. Then one small helper that gives every list with its action, phase and kind. `collectOperationLists` in `eligius/lint` is DOM-free and can be exported, but `@eligian/language` keeps `eligius/lint` in a separate bundle because of its size, so code in the package root should not import it from there.

### --language of render, look and a11y picks another regional variant than the page does for the same short code

- **Status:** Fixed (4875263)
- **Id:** F157
- **Location:** [packages/cli/src/render/render-options.ts:70](../../packages/cli/src/render/render-options.ts#L70), eligius src/adapters/language-preference.ts:116, eligius src/timelineproviders/position-sources/video-position-source.ts:159
- **Category:** duplication, low
- **Description:** The rule that turns `en` into one of the available languages is in Eligius' `LanguagePreference` and again in `chooseLanguage` of the CLI. When several regions fit, Eligius takes the configured default first; `chooseLanguage` takes the first one in the list. (The caption track has a third rule, which falls back to any track; that difference is on purpose.)
- **Failure scenario:** It needs two variants of one language, of which the default is not the first: `languages { "en-US" "US"  * "en-GB" "GB" }`. A picture, video or accessibility check made with `--language en` is then in American English, while visitors with `?lang=en` get British English.
- **Proof:** `.audit/2026-12-30/repro/F157/p.eligian` has these languages, a label and a LanguageController. Its bundle opened in Chromium with `?lang=en` (`node .audit/2026-12-30/repro/F157/b.cjs`) shows `British`, with `<html lang="en-GB">`. `eligian look p.eligian --at 1 --language en` makes a picture that says `American`. `.audit/2026-12-30/repro/F157/c.ts` shows `chooseLanguage(config, 'en')` giving `en-US`.
- **Direction:** Try the configured language first in `chooseLanguage`. Later, export the matching function from Eligius and use it.

### The IDE-compiler parity spec compares the IDE path with a copy of itself, and its three regression tests are inside one comment line

- **Status:** Fixed (fbdab98)
- **Id:** F170
- **Location:** [packages/language/src/__tests__/parity-helpers.ts:59](../../packages/language/src/__tests__/parity-helpers.ts#L59), [packages/language/src/__tests__/parity-helpers.ts:136](../../packages/language/src/__tests__/parity-helpers.ts#L136), [packages/language/src/__tests__/ide-compiler-parity.spec.ts:19](../../packages/language/src/__tests__/ide-compiler-parity.spec.ts#L19), [packages/language/src/__tests__/ide-compiler-parity.spec.ts:381](../../packages/language/src/__tests__/ide-compiler-parity.spec.ts#L381), [packages/language/src/compiler/pipeline/parser.ts:283](../../packages/language/src/compiler/pipeline/parser.ts#L283)
- **Category:** bug, low
- **Description:** `getCompilerValidationErrors` never calls the compiler. It repeats the body of `getIDEValidationErrors` (about 70 lines) on the shared services, so both sides run the same validators. What the compiler does differently (load libraries, load the stylesheets, collect the document errors) is not compared with the IDE. Line 381 of the spec is one `//` comment of 1992 characters that holds a describe block with three tests; they never run.
- **Failure scenario:** A difference between compiler and editor does not fail the spec that is there to find it. The example in the regression tests, stylesheets that are not loaded, does fail other specs (examples-compile, routes, check-files and more), because valid programs then get 'Unknown CSS class'. So the gap is in the comparison, not in all coverage.
- **Proof:** `.audit/2026-12-30/repro/F170/mutate.config.mts` runs the real specs with a source line changed in memory. With `MUT=css` (no `loadCssImports` in parser.ts) `ide-compiler-parity.spec.ts` and `css-state-isolation.spec.ts` stay green (22 of 22), while a run of seven other specs (examples-compile, routes, check-files and others) has failing tests. `pnpm exec vitest run --root .audit/2026-12-30/repro/F170` runs the commented tests as a file: 2 of 3 fail, because neither helper loads their stylesheet (test.css).
- **Direction:** Let the compiler side call `parseSource` or `checkFiles` on a real file, and compare its errors with those of a language-server build of the same file. Put the three tests back on real files.

### Specs for CSS state isolation and CSS reload errors cannot fail for what they claim to test

- **Status:** Fixed (fbdab98)
- **Id:** F171
- **Location:** [packages/language/src/__tests__/css-state-isolation.spec.ts:17](../../packages/language/src/__tests__/css-state-isolation.spec.ts#L17), [packages/language/src/__tests__/css-state-isolation.spec.ts:43](../../packages/language/src/__tests__/css-state-isolation.spec.ts#L43), [packages/language/src/__tests__/css-state-isolation.spec.ts:68](../../packages/language/src/__tests__/css-state-isolation.spec.ts#L68), [packages/language/src/__tests__/css-state-isolation.spec.ts:97](../../packages/language/src/__tests__/css-state-isolation.spec.ts#L97), [packages/language/src/__tests__/css-state-isolation.spec.ts:126](../../packages/language/src/__tests__/css-state-isolation.spec.ts#L126), [packages/language/src/__tests__/css-state-isolation.spec.ts:154](../../packages/language/src/__tests__/css-state-isolation.spec.ts#L154), [packages/language/src/__tests__/css-state-isolation.spec.ts:172](../../packages/language/src/__tests__/css-state-isolation.spec.ts#L172), [packages/language/src/__tests__/css-hot-reload/css-notification-error-handling.spec.ts:28](../../packages/language/src/__tests__/css-hot-reload/css-notification-error-handling.spec.ts#L28), [packages/language/src/__tests__/css-hot-reload/css-notification-error-handling.spec.ts:63](../../packages/language/src/__tests__/css-hot-reload/css-notification-error-handling.spec.ts#L63), [packages/language/src/__tests__/css-hot-reload/css-notification-error-handling.spec.ts:143](../../packages/language/src/__tests__/css-hot-reload/css-notification-error-handling.spec.ts#L143), [packages/language/src/__tests__/css-hot-reload/css-notification-error-handling.spec.ts:176](../../packages/language/src/__tests__/css-hot-reload/css-notification-error-handling.spec.ts#L176), [packages/language/src/__tests__/css-hot-reload/css-notification-error-handling.spec.ts:225](../../packages/language/src/__tests__/css-hot-reload/css-notification-error-handling.spec.ts#L225), [packages/language/src/__tests__/css-hot-reload/css-notification-error-handling.spec.ts:258](../../packages/language/src/__tests__/css-hot-reload/css-notification-error-handling.spec.ts#L258), [packages/language/src/css/__tests__/css-registry.spec.ts:95](../../packages/language/src/css/__tests__/css-registry.spec.ts#L95), [packages/language/src/css/__tests__/css-registry.spec.ts:106](../../packages/language/src/css/__tests__/css-registry.spec.ts#L106), [packages/language/src/css/__tests__/css-registry.spec.ts:112](../../packages/language/src/css/__tests__/css-registry.spec.ts#L112)
- **Category:** bug, low
- **Description:** All seven tests of css-state-isolation.spec.ts compile sources like `timeline "X" at 0s { }`, which is not valid: every compile stops at a parse error before CSS is looked at, and the tests only compare the two results with each other or check that a result is defined. In css-notification-error-handling.spec.ts, six of the seven tests write an error object into the registry and read it back, although the file says it tests the catch block of the language server; only the test at line 98, on the diagnostic in the document, tests something real. Three tests of css-registry.spec.ts end in `expect(true).toBe(true)`.
- **Failure scenario:** If one program could use the classes of another, the isolation spec would stay green. Today one test of css-registry.spec.ts ('should not affect other documents') catches that, and asset-update-handlers.spec.ts covers the catch block, so the danger is false confidence, not a hole without any test.
- **Proof:** With `MUT=leak` in `.audit/2026-12-30/repro/F170/mutate.config.mts` a document sees every registered stylesheet. `.audit/2026-12-30/repro/F171/iso/probe.spec.ts` shows the leak with valid programs (program B, which lacks the class, changes from 'Unknown CSS class' to Success), and css-state-isolation.spec.ts still passes 7 of 7. `.audit/2026-12-30/repro/F171/iso.spec.ts` prints the parse error of three of its sources. With `MUT=catch` (the catch block registers nothing) asset-update-handlers.spec.ts fails; the other spec never loads that file.
- **Direction:** Rewrite css-state-isolation with valid programs and real stylesheets, as in probe.spec.ts. Delete the simulated tests of the catch block and keep the one at line 98. Assert `getClassesForDocument` in the three registry tests, or delete them.

## Not proven

These findings were not triggered by a real run.

### Every switch to the .eligian editor gives the keyboard focus to its open preview

- **Status:** Fixed (060eb41)
- **Id:** F091
- **Location:** [packages/extension/src/extension/preview/PreviewManager.ts:40](../../packages/extension/src/extension/preview/PreviewManager.ts#L40), [packages/extension/src/extension/preview/PreviewManager.ts:98](../../packages/extension/src/extension/preview/PreviewManager.ts#L98), [packages/extension/src/extension/preview/PreviewManager.ts:114](../../packages/extension/src/extension/preview/PreviewManager.ts#L114), [packages/extension/src/extension/preview/PreviewPanel.ts:309](../../packages/extension/src/extension/preview/PreviewPanel.ts#L309)
- **Category:** bug, high
- **Description:** When an .eligian editor with an open preview becomes active, `PreviewManager` calls `panel.reveal()`, which calls the VS Code `reveal()` without arguments. The API says that the webview takes the focus unless `preserveFocus` is true. So the editor that the user just chose loses the focus to the preview.
- **Failure scenario:** Open main.eligian with its preview beside it, go to styles.css, click the tab of main.eligian and type. The keys go to the preview, where `on key` handlers may react, and not into the source.
- **Proof:** Not proven: VS Code is not available here, so the loss of focus was not seen. `.audit/2026-12-30/repro/F094/run.ts` (bundled with `shared/build.mjs`, stubbed `vscode`) shows that the event leads to a `WebviewPanel.reveal()` call with no arguments. The source of VS Code (`mainThreadWebviewPanels.ts`, `webviewWorkbenchService.ts`) passes `!!preserveFocus`, here false, on to `openEditor`. Missing: the steps above in a real VS Code window. The effect would be so visible that it needs this check before the severity is trusted.
- **Direction:** Pass `preserveFocus = true` when the reveal follows an editor change, and take the focus only for the explicit preview command. Add a spec for the handler.

### Accepting a translation key after a dot repeats the part before the dot

- **Status:** Fixed (060eb41)
- **Id:** F016
- **Location:** [packages/language/src/completion/controllers.ts:95](../../packages/language/src/completion/controllers.ts#L95), [packages/language/src/completion/controller-completion-handler.ts:71](../../packages/language/src/completion/controller-completion-handler.ts#L71), [packages/language/src/completion/controller-completion-handler.ts:78](../../packages/language/src/completion/controller-completion-handler.ts#L78)
- **Category:** bug, medium
- **Description:** Translation keys are dotted (`nav.home`), but their completion items have only an `insertText` and no text edit. They are returned directly from `getCompletion`, so Langium adds no range either. An editor then replaces the word at the cursor. VS Code's default word pattern breaks on `.` and `-`, and the extension's language configuration sets no other pattern.
- **Failure scenario:** With the key `nav.home`, complete `addController("LabelController", "nav.h|")`. VS Code should replace only `h`, which gives `nav.nav.home`, an unknown key. The same for `route … label key "nav.h|"`.
- **Proof:** The server half was run: `.audit/2026-12-30/repro/F016/comp.ts` gets `{label: 'nav.home', insertText: 'nav.home'}` without `textEdit`. `.audit/2026-12-30/repro/F016/word.mjs` applies VS Code's default word pattern to that line: the word is `h` and the result is `"nav.nav.home"`. Missing: the same in a running VS Code, which was not available.
- **Direction:** Return a `textEdit` from the opening quote to the closing quote (or the cursor), plus `filterText`. Look at the parameter-target, renderer and choreography items as well, whose names may contain `-` or `.`.

### The CLI and extension publish jobs run downloaded packages and all tests while they hold the right to publish

- **Status:** Fixed (a4d3b34)
- **Id:** F109
- **Location:** [.github/workflows/publish-cli.yml:51](../../.github/workflows/publish-cli.yml#L51), [.github/workflows/publish-cli.yml:75](../../.github/workflows/publish-cli.yml#L75), [.github/workflows/publish-cli.yml:101](../../.github/workflows/publish-cli.yml#L101), [.github/workflows/publish-cli.yml:112](../../.github/workflows/publish-cli.yml#L112), [.github/workflows/publish-cli.yml:133](../../.github/workflows/publish-cli.yml#L133), [.github/workflows/publish.yml:40](../../.github/workflows/publish.yml#L40)
- **Category:** security, medium
- **Description:** The job that publishes the CLI has `id-token: write` from its first step. In that job it installs `npm@11` (not an exact version), installs the tarball globally with its dependencies resolved from the registry at that moment, and runs the MCP inspector through npx (its own version is pinned, its dependencies are not). These npm installs use neither the lockfile nor the allow-list for install scripts in pnpm-workspace.yaml. The extension's publish job also builds and tests with the token right, but only with locked packages. publish-devtools.yml already builds in a job of its own, without that right.
- **Failure scenario:** An attacker takes over a package below the CLI's dependencies or the inspector and releases a version in range. At the next *Publish CLI* run, its code runs in the job that can ask GitHub for the OIDC token, so it could publish its own `eligian`, or replace the tarball before `npm publish`.
- **Proof:** Not triggered: that needs a real run on GitHub with a hostile package. Read in the workflows: the permission is on the whole job, and the three installs are steps of that job before `npm publish`. Missing: a run that shows a step's install script reaching the token.
- **Direction:** Build, test, pack and try the package in a job without `id-token`, hand the tarball over as an artifact, and let a small job with `id-token` only publish it. Keep the workflow file names, which the trusted publishers name. Do the same for the extension with a packed .vsix.

## Not checked

- **F172** (bug, medium): The createBundle suite is skipped as a whole, and the only bundle test of captions was added inside it. Locations: `packages/cli/src/__tests__/bundler/bundler-index.spec.ts:82`, `packages/cli/src/__tests__/bundler/bundler-index.spec.ts:176`, `packages/cli/src/__tests__/bundler/bundler-index.spec.ts:30`, `packages/cli/src/bundler/asset-collector.ts:655`
- **F173** (duplication, medium): Five brief specs and six MCP tool specs each define the same server harness, and the copies differ. Locations: `packages/cli/src/__tests__/mcp-brief-additions.spec.ts:46`, `packages/cli/src/__tests__/mcp-brief-additions.spec.ts:70`, `packages/cli/src/__tests__/mcp-brief-additions.spec.ts:109`, `packages/cli/src/__tests__/mcp-brief-additions.spec.ts:126`, `packages/cli/src/__tests__/mcp-brief-additions.spec.ts:187`, `packages/cli/src/__tests__/mcp-brief-additions.spec.ts:201`, `packages/cli/src/__tests__/mcp-brief-adopt.spec.ts:486`, `packages/cli/src/__tests__/mcp-brief-adopt.spec.ts:523`, `packages/cli/src/__tests__/mcp-brief-adopt.spec.ts:540`, `packages/cli/src/__tests__/mcp-brief-adopt.spec.ts:557`, `packages/cli/src/__tests__/mcp-brief-gate.spec.ts:87`, `packages/cli/src/__tests__/mcp-brief-gate.spec.ts:109`, `packages/cli/src/__tests__/mcp-brief-gate.spec.ts:121`, `packages/cli/src/__tests__/mcp-brief-gate.spec.ts:155`, `packages/cli/src/__tests__/mcp-brief-refusals.spec.ts:36`, `packages/cli/src/__tests__/mcp-brief-refusals.spec.ts:56`, `packages/cli/src/__tests__/mcp-brief-refusals.spec.ts:68`, `packages/cli/src/__tests__/mcp-brief-refusals.spec.ts:115`, `packages/cli/src/__tests__/brief-signature.spec.ts:871`, `packages/cli/src/__tests__/brief-signature.spec.ts:895`, `packages/cli/src/__tests__/brief-helpers.ts:153`, `packages/cli/src/__tests__/mcp-check.spec.ts:40`, `packages/cli/src/__tests__/mcp-docs.spec.ts:28`, `packages/cli/src/__tests__/mcp-fmt.spec.ts:26`, `packages/cli/src/__tests__/mcp-init.spec.ts:60`, `packages/cli/src/__tests__/mcp-operations.spec.ts:46`, `packages/cli/src/__tests__/mcp-paths.spec.ts:238`
- **F175** (duplication, medium): Four LANGUAGE_SPEC specs each have their own Markdown section and code block reader, and one cuts sections short. Locations: `packages/language/src/__tests__/language-spec-canvas-blocks.spec.ts:27`, `packages/language/src/__tests__/language-spec-canvas-blocks.spec.ts:39`, `packages/language/src/__tests__/language-spec-canvas-blocks.spec.ts:56`, `packages/language/src/__tests__/language-spec-canvas.spec.ts:28`, `packages/language/src/__tests__/language-spec-canvas.spec.ts:57`, `packages/language/src/__tests__/language-spec-canvas.spec.ts:76`, `packages/language/src/__tests__/language-spec-canvas.spec.ts:85`, `packages/language/src/__tests__/language-spec-routes-blocks.spec.ts:28`, `packages/language/src/__tests__/language-spec-routes-blocks.spec.ts:39`, `packages/language/src/__tests__/language-spec-routes.spec.ts:25`, `packages/language/src/__tests__/language-spec-routes.spec.ts:54`, `packages/language/src/__tests__/language-spec-routes.spec.ts:73`
- **F176** (duplication, medium): About twenty extension specs build their own vscode mock, with different Uri behaviour, next to the shared mock. Locations: `packages/extension/src/extension/__tests__/__mocks__/vscode.ts:5`, `packages/extension/src/extension/__tests__/locale-link-provider.spec.ts:32`, `packages/extension/src/extension/__tests__/label-file-creator-no-overwrite.spec.ts:15`, `packages/extension/src/extension/__tests__/new-presentation.spec.ts:21`, `packages/extension/src/extension/__tests__/timeline-view-provider.spec.ts:55`, `packages/extension/src/extension/__tests__/label-entry-creator.spec.ts:22`, `packages/extension/src/extension/__tests__/locale-command-context-menu.spec.ts:13`, `packages/extension/src/extension/__tests__/compile-failure-reporting.spec.ts:55`, `packages/extension/src/extension/__tests__/compile-output-path.spec.ts:45`, `packages/extension/src/extension/__tests__/mcp-provider.spec.ts:146`, `packages/extension/src/extension/locale-editor/__tests__/locale-invalid-json-stale-config.spec.ts:16`, `packages/extension/src/extension/locale-editor/__tests__/locale-watcher-self-save.spec.ts:13`, `packages/extension/src/extension/locale-editor/__tests__/locale-editor-provider.spec.ts:30`, `packages/extension/src/extension/locale-editor/__tests__/LocaleUsageTracker.spec.ts:24`, `packages/extension/src/extension/preview/__tests__/preview-panel-lifecycle.spec.ts:132`, `packages/extension/src/extension/preview/__tests__/preview-panel-messages.spec.ts:62`
- **F004** (bug, low): Formatting on type inserts a JSDoc template into an existing comment or a string. Locations: `packages/language/src/eligian-formatter.ts:75`, `packages/language/src/eligian-formatter.ts:83`, `packages/language/src/eligian-formatter.ts:85`
- **F005** (dead-code, low): Code in the language services that has no effect: the whole scope computation override and parts of the completion provider. Locations: `packages/language/src/eligian-scope-computation.ts:21`, `packages/language/src/eligian-module.ts:103`, `packages/language/src/eligian-completion-provider.ts:387`, `packages/language/src/eligian-completion-provider.ts:421`, `packages/language/src/eligian-completion-provider.ts:497`, `packages/language/src/eligian-completion-provider.ts:522`
- **F006** (docs, low): KNOWN_ISSUES.md lists V2 (addController with an object argument) as open, but `check` reports it now. Locations: `packages/language/KNOWN_ISSUES.md:291`
- **F011** (bug, low): Controller parameters are shown with internal type names, and host controllers have no hover. Locations: `packages/language/src/hover/hover-builders.ts:142`, `packages/language/src/hover/hover-builders.ts:253`, `packages/language/src/hover/hover-builders.ts:273`, `packages/language/src/lsp/call-signature.ts:44`, `packages/language/src/compiler/operations/host-operations.ts:169`, `packages/language/src/compiler/operations/host-operations.ts:210`
- **F036** (dead-code, low): The Typir types for imports, languages, events and timelines are never inferred outside tests, and the documented hovers do not come from them. Locations: `packages/language/src/type-system-typir/types/import-type.ts:21`, `packages/language/src/type-system-typir/types/languages-type.ts:26`, `packages/language/src/type-system-typir/types/timeline-event-type.ts:21`, `packages/language/src/type-system-typir/types/timeline-type.ts:33`, `packages/language/src/type-system-typir/inference/import-inference.ts:68`, `packages/language/src/type-system-typir/inference/languages-inference.ts:37`, `packages/language/src/type-system-typir/inference/event-inference.ts:36`, `packages/language/src/type-system-typir/inference/timeline-inference.ts:36`, `packages/language/src/type-system-typir/utils/asset-type-inferrer.ts:33`, `packages/language/src/type-system-typir/eligian-type-system.ts:193`, `packages/language/src/type-system-typir/eligian-type-system.ts:206`, `packages/language/src/type-system-typir/eligian-type-system.ts:218`, `packages/language/src/type-system-typir/eligian-type-system.ts:230`, `packages/language/src/type-system-typir/README.md:94`, `packages/language/src/type-system-typir/README.md:97`, `packages/language/src/hover/hover-builders.ts:359`
- **F040** (performance, low): The media length reader loads a whole unknown file into memory before it looks at the first frame. Locations: `packages/language/src/utils/media-length.ts:182`, `packages/language/src/utils/media-length.ts:63`
- **F042** (dead-code, low): Unused functions of the operation registry and the helpers. Locations: `packages/language/src/compiler/operations/mapper.ts:143`, `packages/language/src/compiler/operations/index.ts:246`, `packages/language/src/compiler/operations/types.ts:159`, `packages/language/src/compiler/operations/types.ts:177`, `packages/language/src/compiler/operations/validation/errors.ts:48`, `packages/language/src/compiler/operations/validation/existence.ts:54`, `packages/language/src/compiler/operations/index.ts:135`, `packages/language/src/utils/program-helpers.ts:145`, `packages/language/src/compiler/operations/generate-registry.ts:98`
- **F047** (dead-code, low): About 600 lines of the compiler core have no user: the effects directory, the old IR types and the first name resolver. Locations: `packages/language/src/compiler/effects/Compiler.ts:1`, `packages/language/src/compiler/effects/FileSystem.ts:1`, `packages/language/src/compiler/effects/Logger.ts:1`, `packages/language/src/compiler/effects/layers.ts:1`, `packages/language/src/compiler/effects/index.ts:1`, `packages/language/src/compiler/index.ts:13`, `packages/language/src/compiler/types/eligius-ir.ts:143`, `packages/language/src/compiler/types/eligius-ir.ts:233`, `packages/language/src/compiler/types/eligius-ir.ts:249`, `packages/language/src/compiler/types/eligius-ir.ts:289`, `packages/language/src/compiler/types/eligius-ir.ts:334`, `packages/language/src/compiler/name-resolver.ts:33`, `packages/language/src/compiler/name-resolver.ts:90`, `packages/language/src/compiler/name-resolver.ts:145`, `packages/language/src/compiler/html-import-utils.ts:72`, `packages/language/src/compiler/expression-evaluator.ts:62`
- **F059** (performance, low): compileFile parses and validates every program twice, and `eligian check` three times. Locations: `packages/cli/src/compile-file.ts:268`, `packages/cli/src/compile-file.ts:298`, `packages/cli/src/compile-file.ts:315`, `packages/cli/src/check/check-command.ts:127`, `packages/cli/src/check/check-command.ts:171`, `packages/language/src/compiler/pipeline.ts:296`
- **F071** (bug, low): A video that reaches its end fires `ended` twice during a render. Locations: `packages/cli/src/render/page/media.ts:266`, `packages/cli/src/render/page/media.ts:267`, `packages/cli/src/render/page/media.ts:234`
- **F076** (duplication, low): tools/brief.ts repeats the gate's reading and evaluation of a directory's brief. Locations: `packages/cli/src/mcp/brief/gate.ts:376`, `packages/cli/src/mcp/brief/gate.ts:401`, `packages/cli/src/mcp/brief/gate.ts:457`, `packages/cli/src/mcp/brief/gate.ts:614`, `packages/cli/src/mcp/tools/brief.ts:1077`, `packages/cli/src/mcp/tools/brief.ts:1086`, `packages/cli/src/mcp/tools/brief.ts:1093`, `packages/cli/src/mcp/tools/brief.ts:1113`, `packages/cli/src/mcp/tools/brief.ts:1548`
- **F077** (dead-code, low): verifyBriefFile is used only by tests, and its comment and AGENTS.md present it as live code. Locations: `packages/cli/src/mcp/brief/signature.ts:205`, `packages/cli/src/mcp/brief/signature.ts:188`, `packages/cli/src/mcp/brief/signature.ts:172`, `packages/cli/AGENTS.md:35`
- **F083** (dead-code, low): The server instructions of phases 1 to 3 are never used. Locations: `packages/cli/src/mcp/instructions.ts:15`, `packages/cli/src/mcp/instructions.ts:26`, `packages/cli/src/mcp/instructions.ts:29`, `packages/cli/src/mcp/instructions.ts:38`, `packages/cli/src/mcp/instructions.ts:41`, `packages/cli/src/mcp/instructions.ts:55`, `packages/cli/src/mcp/instructions.ts:59`, `packages/cli/src/mcp/instructions.ts:119`, `packages/cli/src/mcp/instructions.ts:122`, `packages/cli/src/mcp/instructions.ts:147`, `packages/cli/src/mcp/instructions.ts:150`, `packages/cli/src/mcp/instructions.ts:153`, `packages/cli/src/mcp/instructions.ts:159`, `packages/cli/src/mcp/instructions.ts:167`, `packages/cli/src/__tests__/mcp-instructions.spec.ts:113`, `packages/cli/src/__tests__/mcp-instructions.spec.ts:121`, `packages/cli/src/__tests__/mcp-instructions.spec.ts:149`
- **F088** (bug, low): The list of CLI commands behind channelChars misses a11y, look, render and brief. Locations: `packages/cli/src/mcp/evals/transcript.ts:159`, `packages/cli/src/mcp/evals/transcript.ts:171`, `packages/cli/src/mcp/evals/transcript.ts:240`, `packages/cli/src/mcp/evals/transcript.ts:152`
- **F101** (dead-code, low): A large part of the locale editor is code that only its tests use, and the tests check copies of functions that the webview has again for itself. Locations: `packages/extension/media/dom-reconciliation.ts:1`, `packages/extension/src/extension/locale-editor/locale-serializer.ts:1`, `packages/extension/src/extension/locale-editor/key-tree-builder.ts:192`, `packages/extension/src/extension/locale-editor/locale-editor-utils.ts:82`, `packages/extension/src/extension/locale-editor/LocaleUsageTracker.ts:137`, `packages/extension/src/extension/locale-editor/LocaleUsageTracker.ts:196`, `packages/extension/src/extension/locale-editor/LocaleUsageTracker.ts:205`, `packages/extension/src/extension/locale-editor/LocaleValidation.ts:92`, `packages/extension/src/extension/locale-editor/locale-message-handler.ts:187`, `packages/extension/src/extension/locale-editor/locale-message-handler.ts:272`, `packages/extension/media/locale-editor-core.ts:200`, `packages/extension/media/locale-editor-core.ts:373`, `packages/extension/media/locale-editor-core.ts:434`, `packages/extension/media/locale-editor-core.ts:475`, `packages/extension/media/locale-editor-core.ts:595`, `packages/extension/media/locale-editor-core.ts:622`, `packages/extension/media/locale-editor-core.ts:685`, `packages/extension/media/locale-editor.ts:780`, `packages/extension/media/locale-editor.ts:846`, `packages/extension/media/locale-editor.ts:920`, `packages/extension/media/locale-editor.ts:973`, `packages/extension/media/locale-editor.ts:1054`, `packages/extension/media/locale-editor.ts:1468`, `packages/extension/media/locale-editor.ts:1480`
- **F104** (bug, low): The element history and the seek check name the wrong operation when an older operation that still runs makes the last change. Locations: `packages/devtools/src/agent/element-history.ts:150`, `packages/devtools/src/agent/element-history.ts:153`, `packages/devtools/src/agent/element-history.ts:297`, `packages/devtools/src/agent/element-history.ts:304`
- **F105** (bug, low): Choosing another engine and back before the next poll leaves the panel without timelines for good. Locations: `packages/devtools/src/panel/session.ts:202`, `packages/devtools/src/panel/session.ts:151`, `packages/devtools/src/panel/session.ts:125`
- **F106** (bug, low): The action details stay open with the action of another engine after the engine is changed. Locations: `packages/devtools/src/panel/timeline-view.tsx:11`, `packages/devtools/src/panel/timeline-view.tsx:24`, `packages/devtools/src/panel/session.ts:202`
- **F107** (bug, low): Times just below a full minute are shown as `1:60.00`, and the preview's copy of the formatter has the same fault. Locations: `packages/devtools/src/panel/layout.ts:51`, `packages/devtools/src/panel/layout.ts:59`, `packages/extension/media/preview-controls.ts:24`
- **F110** (duplication, low): The setup steps are copied six times beside the shared setup action, and the versions already differ. Locations: `.github/actions/setup/action.yml:11`, `.github/workflows/publish-cli.yml:68`, `.github/workflows/publish.yml:52`, `.github/workflows/publish-devtools.yml:80`, `.github/workflows/publish-devtools.yml:143`, `.github/workflows/publish-devtools.yml:196`, `.github/workflows/pages.yml:53`, `.github/dependabot.yml:119`
- **F111** (bug, low): The generated HTML knowledge lacks the attributes list and form, so completion and the agent docs never name them. Locations: `scripts/generate-html-metadata.ts:125`, `scripts/generate-html-metadata.ts:130`, `packages/language/src/completion/html-elements.ts:57`, `packages/cli/scripts/generate-knowledge.ts:878`
- **F112** (docs, low): CONTRIBUTING.md gives a wrong repository, wrong tool versions and an outdated list of packages. Locations: `CONTRIBUTING.md:31`, `CONTRIBUTING.md:38`, `CONTRIBUTING.md:39`, `CONTRIBUTING.md:84`, `CONTRIBUTING.md:244`
- **F113** (dead-code, low): Left-over test files are in the repository and nothing uses them. Locations: `test-import.eligian:1`, `packages/language/__test-fixtures-constant-folder-html__/multiline.html:1`, `packages/language/__test-fixtures-constant-folder-html__/test8.eligian:1`
- **F119** (dead-code, low): Deprecated static sort helpers and _initializeScopeStack are used by nothing but tests. Locations: `eligius:src/eligius-engine.ts:203`, `eligius:src/eligius-engine.ts:2658`, `eligius:src/eligius-engine.ts:3139`, `eligius:src/action/action.ts:151`
- **F130** (bug, low): eligius/lint applies the rules of a built-in operation to a host operation that replaces it. Locations: `eligius:src/lint/rules.ts:267`, `eligius:src/lint/rules.ts:396`, `eligius:src/lint/rules.ts:408`, `eligius:src/lint/rules.ts:427`, `eligius:src/lint/rules.ts:338`
- **F131** (bug, low): JSON paths are written in two notations, so a lint diagnostic can point to a path that does not exist. Locations: `eligius:src/configuration/configuration-resolver.ts:923`, `eligius:src/lint/lint-configuration.ts:172`, `eligius:src/lint/lint-configuration.ts:179`, `eligius:src/lint/rules.ts:112`, `eligius:src/lint/rules.ts:118`, `eligius:src/util/gsap/tween-vars.ts:161`, `eligius:src/util/gsap/tween-vars.ts:800`
- **F135** (docs, low): LANGUAGE_SPEC has examples that do not compile and lists three controllers that do not exist. Locations: `LANGUAGE_SPEC.md:787`, `LANGUAGE_SPEC.md:797`, `LANGUAGE_SPEC.md:820`, `LANGUAGE_SPEC.md:836`, `LANGUAGE_SPEC.md:883`, `LANGUAGE_SPEC.md:2174`, `LANGUAGE_SPEC.md:2193`, `LANGUAGE_SPEC.md:2206`, `LANGUAGE_SPEC.md:2209`, `LANGUAGE_SPEC.md:2210`, `LANGUAGE_SPEC.md:2212`
- **F136** (docs, low): The rules for event actions in LANGUAGE_SPEC no longer match the validator. Locations: `LANGUAGE_SPEC.md:93`, `LANGUAGE_SPEC.md:1735`, `LANGUAGE_SPEC.md:1860`, `LANGUAGE_SPEC.md:1906`, `LANGUAGE_SPEC.md:1908`, `LANGUAGE_SPEC.md:2047`, `LANGUAGE_SPEC.md:2051`, `LANGUAGE_SPEC.md:2079`, `LANGUAGE_SPEC.md:2120`, `packages/cli/src/mcp/knowledge/curriculum/map-event-actions.md:32`, `packages/language/src/validators/event-action-validator.ts:212`
- **F137** (docs, low): The docs promise type inference and a type `unknown`; neither works. Locations: `README.md:89`, `README.md:360`, `README.md:672`, `README.md:681`, `AGENTS.md:122`, `packages/cli/src/mcp/knowledge/curriculum/what-is-eligian.md:86`, `LANGUAGE_SPEC.md:3803`
- **F145** (duplication, low): Turning the arguments of an action call into operation data is written five times in the transformers. Locations: `packages/language/src/compiler/transformers/operation-transformer.ts:315`, `packages/language/src/compiler/transformers/operation-transformer.ts:486`, `packages/language/src/compiler/transformers/timeline-transformer.ts:466`, `packages/language/src/compiler/transformers/timeline-transformer.ts:608`, `packages/language/src/compiler/transformers/timeline-transformer.ts:933`
- **F158** (duplication, low): Eligius' analysis of which operation lists the engine runs by itself is written a second time over the AST, and Eligius' own result is filtered away. Locations: `packages/language/src/utils/automatic-lists.ts:35`, `packages/language/src/utils/automatic-lists.ts:60`, `packages/language/src/compiler/eligius-lint.ts:43`, `eligius:src/lint/automatic-lists.ts:19`, `eligius:src/lint/automatic-lists.ts:81`
- **F159** (duplication, low): The table of operation fields in which the engine resolves property chains is copied by hand, and the compiler rewrites operation data on the strength of it. Locations: `packages/language/src/compiler/transformers/runtime-values.ts:101`, `packages/language/src/compiler/transformers/runtime-values.ts:122`, `eligius:src/lint/resolving-fields.ts:11`, `eligius:src/operation/helper/resolve-external-property-chain.ts:118`
- **F160** (duplication, low): The key names and the shortcut parser of KeyboardController are copied into Eligian. Locations: `packages/language/src/utils/key-names.ts:14`, `packages/language/src/utils/key-names.ts:100`, `packages/language/src/utils/key-names.ts:116`, `eligius:src/util/keyboard-input-registry.ts:17`, `eligius:src/util/keyboard-input-registry.ts:85`, `eligius:src/controllers/keyboard-controller.ts:266`, `packages/language/src/utils/key-names.ts:67`
- **F161** (duplication, low): Did-you-mean suggestions follow one rule in Eligius and four in Eligian, so the same typo gets a hint in one place and none in the other. Locations: `packages/language/src/css/levenshtein.ts:20`, `packages/language/src/css/levenshtein.ts:93`, `packages/language/src/compiler/utils/string-similarity.ts:28`, `packages/language/src/lsp/timeline-symbols.ts:187`, `packages/language/src/utils/dom-events.ts:63`, `packages/language/src/validators/operation-call/action-resolution.ts:39`, `eligius:src/util/find-closest-names.ts:12`
- **F174** (duplication, low): Language specs define their own parse helpers next to createTestContext. Locations: `packages/language/src/__tests__/test-helpers.ts:337`, `packages/language/src/__tests__/integration/constant-folding.spec.ts:26`, `packages/language/src/__tests__/integration/unified-action-syntax.spec.ts:25`, `packages/language/src/compiler/__tests__/action-scoped-constants.spec.ts:27`, `packages/language/src/compiler/__tests__/transformer.spec.ts:22`, `packages/language/src/compiler/__tests__/navigate.spec.ts:51`, `packages/language/src/compiler/__tests__/operator-folding-audit.spec.ts:40`, `packages/language/src/compiler/__tests__/unary-negation.spec.ts:27`, `packages/language/src/compiler/__tests__/library-compilation.spec.ts:67`, `packages/language/src/compiler/__tests__/library-merging.spec.ts:81`, `packages/language/src/compiler/__tests__/transformer-golden.spec.ts:75`, `packages/language/src/__tests__/typir-constant-validation.spec.ts:23`, `packages/language/src/__tests__/typir-control-flow.spec.ts:22`, `packages/language/src/__tests__/typir-event-validation.spec.ts:27`, `packages/language/src/__tests__/typir-timeline-config.spec.ts:24`, `packages/language/src/type-system-typir/validation/__tests__/control-flow-validation.spec.ts:23`, `packages/language/src/type-system-typir/validation/__tests__/import-validation.spec.ts:24`
- **F177** (architecture, low): The shipped compiler contains the CSS names of the test fixtures and switches them on by the VITEST variable. Locations: `packages/language/src/compiler/pipeline/services.ts:46`, `packages/language/src/compiler/pipeline/services.ts:69`, `packages/language/src/__tests__/parity-helpers.ts:66`, `packages/language/src/__tests__/parity-helpers.ts:148`, `packages/language/src/compiler/__tests__/services.spec.ts:39`

### Did not fit

- lang-core: bug, low: packages/language/src/timeline/time-range-actions.ts:45 reads `timeRange.start.$cstNode` without a guard; with the start missing (`at ..@beat ...`) it throws, and the single try/catch in eligian-code-action-provider.ts:68-145 then drops ALL quick fixes at that position
- lang-core: bug, low: the fuzz run also logged 'Cannot read properties of undefined (reading length)' from getCodeActions for a program that ends in the bare word `timeline`; one failing provider drops every quick fix (eligian-code-action-provider.ts:141); the throwing provider was not traced
- lang-core: duplication, low: 'the public action of this name in the library at this path' is written three times: eligian-scope-provider.ts:474-530, utils/action-scope.ts:82-102, utils/library-host-names.ts:81-92; getScopeForActionImport could use the private resolveLibrary of its own class
- lang-core: duplication, low: the language code pattern exists five times, equal today: compiler/constants.ts:34, labels/types.ts:121, cli/src/mcp/brief/references.ts:17, extension/src/extension/locale-editor/LocaleValidation.ts:16, plus two functions named isValidLanguageCode (eligian-validator.ts:52, labels/types.ts:128)
- lang-core: duplication, low: the list of keyword-tolerant name rules is in eligian-parser-error-provider.ts:27 and eligian-completion-provider.ts:64
- lang-core: duplication, low: which timeline a time label belongs to (interaction target, else the containing timeline) is decided in eligian-scope-provider.ts:360 and eligian-document-validator.ts:69
- lang-core: bug, low: a missing locales file is reported twice on the same import, as locales-import-error 'Asset file not found' and as missing_labels_file 'Locales file not found' (seen in repro/lc/labels.ts)
- lang-core: docs, low: packages/language/README.md says Eligius 4.9 while package.json has 4.10.1, and its list of entry points omits @eligian/language/css-check
- lang-core: docs, low: eligian.langium:16 refers to DSL_DESIGN_DECISIONS.md without a path; the file is research/DSL_DESIGN_DECISIONS.md
- lang-core: docs, low: the JSDoc of createLabelsFileActions stands above createSetDataTargetActions (eligian-code-action-provider.ts:148-162), so the editor shows it nowhere
- lang-core: dead-code, low: exports of src/index.ts and src/mcp.ts that no other package, script or eval names (text search): packageNameFor, extractLocaleMetadata, isEndableActionDefinition, isInlineEndableAction, diagnosticCode; argumentRole, readLayoutHtml, similarTimelineNames, timelineSymbolAt and HTMLRegistryService in mcp.ts
- lang-lsp: bug, low: addClass("box big") is one unknown class for the validator ('Unknown CSS class: box big') and cssUses skips it (packages/language/src/lsp/css-navigation.ts:76), although Eligius passes the string to jQuery addClass, which takes several classes
- lang-lsp: bug, low: the Outline and timeline view use the first argument with a space as the quote, so selectElement("#a .b") log("Hi there you") is summarised as "#a .b" (packages/language/src/lsp/eligian-document-symbol-provider.ts:271, :288)
- lang-lsp: bug, low: renaming a timeline written in single quotes to a name with an apostrophe gives timeline 'It's' (packages/language/src/lsp/timeline-symbols.ts:117 only refuses double quotes)
- lang-lsp: bug, low: 'Create timeline' puts the container of the first timeline between double quotes without escaping, so '[data-id="s"]' would give invalid source (packages/language/src/lsp/timeline-symbols.ts:243; read, not run)
- lang-lsp: bug, low: names of half-typed nodes show as undefined: Outline 'timeline "undefined"' (eligian-document-symbol-provider.ts:124), hover 'File: `undefined`' (hover-builders.ts:362) and 'Event Action: undefined' (hover-builders.ts:98)
- lang-lsp: bug, low: the languages hover writes lines with two leading spaces instead of a list, so Markdown should join the languages into one paragraph (packages/language/src/hover/hover-builders.ts:457; markdown read, not rendered)
- lang-lsp: bug, low: 'Insert selectElement' looks at the sibling block only for inline events and endable actions; in a sequence item with selectElement("#q") in its end block it inserts selectElement("") (packages/language/src/lsp/select-element-fix.ts:51)
- lang-lsp: docs, low: format-rules.ts:9 says top-level statements get one line each, but `const a = 1 const b = 2` stays on one line
- lang-lsp: duplication, low: selectorsIn (select-element-fix.ts:37) and selectElementLiterals (move-to-init-fix.ts:115) collect the same calls, and guessSelector and selectionAt answer the same question in a different order
- lang-lsp: duplication, low: three 'closest name' rules with different thresholds and case handling: timeline-symbols.ts:187, compiler/utils/string-similarity.ts:29, utils/dom-events.ts:63
- lang-lsp: duplication, low: cssFindingsToParams (css-check-notifications.ts:22) and lintFindingsToParams (eligius-lint-notifications.ts:32) both group findings by file; only the second clamps positions at 0
- lang-lsp: bug, low: css-navigation.ts:304 compares URIs in lower case on every platform, so A.css and a.css are the same file on Linux
- lang-completion: bug, low: extractTranslationKeys (translation-key-extractor.ts:96) accepts a flat key such as {"nav.home": "H"} as the key nav.home; `eligian check` and `smoke` are clean, but Eligius' LocaleManager splits on '.' (eligius:src/locale/locale-manager.ts:43) and shows an empty text
- lang-completion: bug, low: detectControllerContext (context.ts:438) counts quoted strings instead of arguments: `addController(n, "<cursor>")` with n a parameter offers controller names for the second argument (confirmed); findActiveCall already gives the right index
- lang-completion: bug, low: keyNameCompletions and verbNameRange only know double quotes, while the STRING terminal also allows single quotes: `on key '<cursor>'` gives 0 items (confirmed)
- lang-completion: bug, low: with the cursor on a parameter being typed, `createElement(ta<cursor>)` offers only HTML element names, never the action parameter `tag` (html/context-detection.ts:96, confirmed)
- lang-completion: bug, low: in nested for loops only the innermost loop variable is offered after @@ (completion/variables.ts:31, confirmed); whether the outer one is usable there was not checked
- lang-completion: docs, low: LANGUAGE_SPEC.md:2157 and 2159 name completeEventName() and event-action-skeleton-generator.ts, which do not exist (the code is in completion/events.ts and event-action-skeleton.ts)
- lang-completion: docs, low: SYSTEM_VARIABLES (completion/variable-metadata.ts:21) is a hand copy of Eligius' IOperationScope and misses action, rootAction, automatic, bySeek, runId and services (eligius:src/operation/types.ts:43-101)
- lang-completion: dead code, low: completion/registry.ts getOperation, isFilteredOperation, getOperationCount and resetRegistry are used only by registry.spec.ts; the filter list names ifCondition and elseCondition, which do not occur in ../eligius/src
- lang-completion: dead code, low: HTMLRegistryService.getDocumentsForHTMLFile and clearHTMLFile are used only by tests; its hasErrors / getErrors seem to have no callers either (the other hits are CSS or test helpers)
- lang-completion: dead code, low: mergeLocaleEntry and generateLocaleEntry (labels/label-entry-generator.ts) are exported from index.ts but only tests call them; extractLocaleMetadata has no caller at all; sourceGroupId (labels/types.ts:25) is never set
- lang-completion: duplication, low: previousEventEnd (completion/timeline-events.ts:25) computes event ends next to resolveTimelineTimes (compiler/transformers/time-resolver.ts), which also resolves sequences, staggers, labels and marks; the snippet then falls back to +0s, which is still correct
- lang-completion: duplication, low: the walk that turns nested locale data into dotted keys is in locales/translation-key-extractor.ts:96 and in packages/extension/src/extension/locale-editor/key-tree-builder.ts:49
- lang-completion: duplication, low: isLocaleRef (labels/label-entry-generator.ts:161) next to shared-utils isLocaleReference: the first also accepts a $ref that is not a string
- lang-css-a11y: bug, low (reproduced, repro/lca/pct): extractImportTarget (packages/language/src/css/css-parser.ts:463) does not percent-decode, but the bundler and the preview do. With @import "./my%20theme.css" the classes of 'my theme.css' are reported as unknown_css_class (an error).
- lang-css-a11y: dead-code, low: CSSRegistryService.getClassRule, getIDRule and removeCSSFile (packages/language/src/css/css-registry.ts:254, 265, 129) have no caller in the packages' src outside tests (grep over packages, evals, scripts and tools).
- lang-css-a11y: dead-code, low: IAssetLoader.resolvePath and NodeAssetLoader.resolvePath (packages/language/src/asset-loading/interfaces.ts:49, node-asset-loader.ts:84) have no caller outside tests; loadProgramAssets resolves paths itself with node:path.
- lang-css-a11y: duplication, low: the table from asset type to import error exists twice (packages/language/src/asset-loading/compiler-integration.ts:103 and asset-validation-service.ts:113); a new asset type must be added in both.
- lang-css-a11y: duplication, low: the RegExp escape is written out separately in a11y-check.ts:77, did-you-mean-fix.ts:18, unused-classes.ts:73, extension timeline-location.ts:13, LocaleUsageTracker.ts:52 and cli evals/assert.ts:484.
- lang-css-a11y: bug, low (read, not run): the class check of a stylesheet that two programs share uses only the programs below the first program's directory (css-check.ts:293, unused-classes.ts:102), so a class used only by a program in a parent directory is reported as unused.
- lang-css-a11y: performance, low (read, not measured): collectTexts (unused-classes.ts:47) tries about six synchronous file reads for each quoted text with a dot or slash that has no known text extension, on every CSS check in the editor.
- lang-validators: bug, low: checkImportPath is not registered for LibraryImport (eligian-validator.ts, LibraryImport checks), so `import { a } from "lib.eligian"` and an absolute path pass without a diagnostic, although LANGUAGE_SPEC.md:779 says library paths have the same relative-only rule as asset imports (tried both)
- lang-validators: dead-code, low: validators/default-import-validator.ts:41 validateDefaultImports is used only by its own spec; the Typir rule import-duplicate-default does the work. ERROR_MESSAGES.DUPLICATE_DEFAULT_IMPORT and INVALID_PATH_FORMAT (validation-errors.ts:83, 116) go with it
- lang-validators: dead-code, low: the RESERVED_KEYWORDS checks (action-validator.ts:69, event-action-validator.ts:77, import-name-validator.ts:61) look unreachable from source text: for an action parameter and an import name, each of the 16 words gives only a syntax error (tried); event action parameters were not tried
- lang-validators: bug, low: checkDuplicateEventActions (program/duplicate-validator.ts:178-194) joins event and topic with `|` and splits again, so a topic "a|b" is reported as topic 'a' (tried)
- lang-validators: bug, low: setData({ "$scope.action": 1 }) passes the validator (operation-call/set-data-validator.ts:41) and is only a lint warning W160, but Eligius 4.10.1 throws because the run context is read-only (smoke fails, tried); the target rules are a copy of Eligius' set-data.ts and should come from there
- lang-validators: duplication, low: checkTimelineContainerSelector (timeline-validator.ts:448) has its own copy of reportSelectorIssues (css/selector-validation.ts) with other messages and codes, and no suggestions for ids
- lang-validators: duplication, low: the class-name check in operation-call/css-parameter-validator.ts:48 and :132, and the loop that finds parameters of one ParameterType (css-parameter-validator.ts:104, :189, label-parameter-validator.ts:353)
- lang-validators: duplication, low: the table of timeline operation lists in canvas-placement-validator.ts:22 and frame-parameter-validator.ts:57 must change together when the grammar gets a new list
- lang-validators: performance, low, not measured: checkScrollContainer (timeline-validator.ts:397) scans the layout HTML on every validation instead of using the cached layoutElementsOf of css/selector-sources.ts
- lang-validators: performance, low, not measured: checkAssetLoading (program/asset-import-validator.ts:110) reads and validates the imported assets again with synchronous file access on every validation of the document
- lang-validators: docs, low: LANGUAGE_SPEC.md:396 says a library contains no imports, while library imports are allowed (import-validator.ts:68)
- lang-types: bug (low): a keyword as the name of a call (`stagger … with s()`, because s, m, h and ms are keywords) gives an OperationCall without operationName; dataflow/operation-dataflow.ts:565, eligian-type-system.ts:469 and utils/operation-call-utils.ts:21 then throw, which adds some 20 'An error occurred during validation' errors to the one syntax error (repro kw.eligian)
- lang-types: docs (low): LANGUAGE_SPEC.md:3781 says action call arguments are checked and :3825 that selectElement(selector) is type-checked; calls in inline blocks, action bodies, on enter/leave, `run` and stagger are not (nested.eligian: `at 0s..5s [ show(5) ]` with sel: string gives 0 errors), nor is a typed parameter passed to an operation (op.eligian: sel: number into selectElement gives 0 errors). The README of type-system-typir states the action-call limits correctly
- lang-types: dead-code (low): in errors/ the type guards of compiler and asset errors (type-guards.ts:61-303), isIOError, isEligianError, formatErrorWithSnippet, formatForVSCode, VSCodeDiagnostic, RelatedInfo and the six compiler-error constructors (compiler-errors.ts:199-315) are used only by tests; the extension uses only formatError
- lang-types: dead-code (low): extractLocaleMetadata (type-system-typir/utils/locale-metadata-extractor.ts, only re-exported by index.ts:105), isDataflowRoot (dataflow/operation-dataflow.ts:778), and outside the area validateDefaultImports (validators/default-import-validator.ts:41), replaced by the Typir rule
- lang-types: duplication (low): RESERVED_KEYWORDS exists twice and differs: type-system-typir/types/typir-types.ts:27 has 13 words, validators/validation-constants.ts:18 also has true, false and null; the parser rejects them all first, so there is no visible effect
- lang-types: duplication (low): time expressions are evaluated in type-system-typir/utils/time-expression.ts:36, compiler/transformers/time-resolver.ts:80 and compiler/transformers/time-transformer.ts:47; the first does not know event labels and marks, so `at intro.end..intro.start` is not checked by event-end-not-after-start in that rule (not tried)
- lang-types: duplication (low): the language code pattern of schemas/locales-schema.json:9 is written out in at least six more places; extension/media/locale-editor-core.ts:544 accepts only two letters on each side, the others two or three, so the locale editor refuses fil-PH
- lang-utils: duplication, low: three did-you-mean functions with different rules: findSimilar (packages/language/src/compiler/utils/string-similarity.ts:28, ignores case, distance 3), findSimilarClasses (packages/language/src/css/levenshtein.ts:93, case sensitive, distance 2, ties by name), similarDomEvents (packages/language/src/utils/dom-events.ts:63, a copy of the second without the order of ties). They disagree on action names: calling FADEINCARD() suggests fadeInCard, `import { FADEINBOX } from "./lib.eligian"` suggests nothing for fadeInBox (packages/language/src/validators/import-validator.ts:280).
- lang-utils: bug, low: controllerMetadata (packages/language/src/compiler/operations/host-operations.ts:186) keeps only the first type of a host controller's parameter, so by reading the code signature help (packages/language/src/lsp/call-signature.ts:88) shows an untyped `controller Confetti(count)` as `count: string`; a host operation shows all types. Not run.
- lang-utils: bug, low: isOffsetInStringLiteral (packages/language/src/utils/string-utils.ts:32) says strings never span lines, but the STRING terminal (packages/language/src/eligian.langium:1161) allows it: for `selectElement("#a,<newline> .b")` an offset in the second line gives false, so its callers in the CSS completion do not see a string there.
- lang-utils: bug, low: null passes the type check for a required parameter (packages/language/src/compiler/operations/validation/parameter-types.ts:160, comment: 'optional parameters'): `animate(null, null)` and `addClass(null)` are clean in check; smoke did not fail on them either.
- lang-utils: duplication, low: UNIT_SECONDS (packages/language/src/timeline/time-range-actions.ts:19) repeats the factors of convertTimeToSeconds (packages/language/src/utils/time-units.ts:17).
- lang-utils: duplication, low: packages/language/src/utils/automatic-lists.ts is an AST version of eligius:src/lint/automatic-lists.ts, with its own copy of the four event names (RERUN_EVENTS / EVENT_REASONS); I read both and they agree now, but a new event in Eligius has to be added by hand.
- lang-utils: duplication, low: libraryCalls (packages/language/src/utils/library-host-names.ts:89) repeats the rule for the public action of an import entry from resolveActionImport (packages/language/src/utils/action-scope.ts:96).
- lang-utils: docs, low: the header of packages/language/src/compiler/operations/generate-registry.ts:7 says `npm run generate:registry` and the output path packages/compiler/src/operations, which does not exist; the repository uses pnpm only.
- lang-utils: note on this run: I stopped my own timed-out benchmark with `pkill -f` on its unique command line (r1600), not by process id.
- compiler-core: parser.ts:212-219: when a library fails to load, its document stays in the shared workspace although the comment at parser.ts:100 says a failed parse releases everything (reproduced: badlib.eligian is still listed after the failed compile); bounded by the number of library files.
- compiler-core: error-reporter.ts:298: the ^^^ underline uses the full length of a range that spans several lines, so an error on a multi-line argument list prints a row of carets far past the end of the line (reproduced with f7.eligian).
- compiler-core: library-loader.ts:131: a library file that cannot be read gives a ParseError at 1:1 without a file or the import's place, so the snippet shows line 1 of the main program (read, not run).
- compiler-core: packages/cli/src/compile-file.ts:268 and 315: a compile parses, links and validates the program and loads its assets twice (parseSource, then compileWithMap); not measured.
- compiler-core: pipeline.ts:265-343: compileWithMap, compileProgramWithMap and tryCompileProgramWithMap repeat the same result type and assembly three times; "Cannot compile library files directly" is also built twice (pipeline.ts:206, parser.ts:189).
- compiler-core: The locale code pattern exists four times with the same value: compiler/constants.ts:34, labels/types.ts:121, cli mcp/brief/references.ts:17, extension locale-editor/LocaleValidation.ts:16.
- compiler-core: The action name 'timeline-lifecycle' is written out in eight places: timeline-transformer.ts:347, eligian-map.ts:463, controller-balance.ts:70, and in the CLI a11y-features.ts:32, determinism.ts:66, review.ts:71, project.ts:590, assert.ts:310; ROUTE_ACTION_PREFIX shows how to share it.
- compiler-core: 'Lower-case a path on Windows to compare it' is written separately in at least ten files (among them timeline-review.ts:57, library-loader.ts:111, mcp/paths.ts:78, brief/gate.ts:207, known-programs.ts:247, tools/project.ts:329, tools/brief.ts:1074).
- compiler-transformers: bug, low (from reading the compiled output, not run on the engine): in an event action a bare clearOperationData() also clears eventArgs, so a parameter used after it is undefined; usedAgain only looks for isActionDefinition owners (erased-parameters.ts:138) and never keeps eventArgs
- compiler-transformers: duplication, low: mapping call arguments to parameters with a count check exists four times (operation-transformer.ts:316 and :481, timeline-transformer.ts:467 and :934), about 80 lines, with slightly different messages
- compiler-transformers: duplication, low: the loop 'transform every statement of a block and push its operations' is repeated in about 14 places in action-, init-, timeline- and operation-transformer (about 100 lines); buildSourceMap repeats its inner loop 7 times (config-builder.ts:423-470)
- compiler-transformers: duplication, low: media MIME tables disagree: config-builder.ts:606 says ogg is video/ogg, also for `using audio`, while packages/cli/src/serve-file.ts:27 serves .ogg as audio/ogg
- compiler-transformers: dead-code, low: buildNavigateOperations (navigate-operations.ts:266) is used only by its own spec; the 'variable' kind of the TimeExpression IR (types/eligius-ir.ts:273) is never produced
- compiler-transformers: docs, low: LANGUAGE_SPEC.md:2682 shows `at 0s..5s selectElement("#box")` as valid and AGENTS.md says operations and actions are called identically in timelines, but check reports operation-in-timeline-event for an operation called directly in an event (tried with addClass)
- cli-core: duplication: four tables of media extensions and MIME types disagree: packages/cli/src/serve-file.ts:9 (no .mov, .aac, .flac, .m4v), packages/cli/src/bundler/types.ts:281 with NEVER_INLINE_EXTENSIONS:319 and getFileType:362 (no .avif, .ogv, .m4v, .oga, so a small .ogv in a layout would be inlined as application/octet-stream), packages/language/src/compiler/transformers/config-builder.ts:601, packages/extension/src/extension/preview/MediaResolver.ts:24 (no .avif)
- cli-core: bug, low: packages/cli/src/cli-options.ts:51 eligianMapPath has an unescaped dot (/.json$/i): `-o myjson --eligian-map` writes m.eligian-map.json (run); templatesPath at :59 has it right
- cli-core: bug, Windows and macOS: packages/cli/src/bundler/asset-collector.ts:470 compares output names case-sensitively: a/Hero.png and b/hero.png become assets/Hero.png and assets/hero.png (run), which are one file on those systems, so one image overwrites the other
- cli-core: bug, low: parseSrcset (packages/cli/src/bundler/asset-collector.ts:177) splits on a space only: a srcset with a line break between URL and descriptor gives the 'URL' "c.png\n2x" (run), and the bundle would then fail
- cli-core: performance: packages/cli/src/serve-file.ts:41 reads a whole file, or the whole range `bytes=0-` that browsers ask for first, into memory; a video over 2 GB would fail in readFile (from reading, not run)
- cli-core: usability: check-command.ts:185 reports `compile-failed` with only 'Compilation failed' or 'Asset validation failed with n error(s)'; the details in error.formatted / error.errors are dropped
- cli-core: dead-code: extractCSSUrls (packages/cli/src/bundler/asset-collector.ts:138) and lintFile (packages/cli/src/check/lint.ts:23) are used only by tests; ImageInlineError (packages/cli/src/bundler/types.ts:261), InlineDecision (:582) and the 'html-src' source type (:420) by nothing
- cli-core: dead-code: manifest.combinedCSS (always '') and cssSourceFiles are written and read by no source file outside tests; imagesInlined, imagesCopied, cssFilesCombined and the inline overhead stats (inline-overhead.ts) are calculated for each bundle and never shown
- cli-core: dead-code: SecurityError with createSecurityError / isSecurityError (packages/shared-utils/src/errors.ts:48, :115, :161): only tests create one
- cli-core: duplication, low: three walks over all operation lists of a config: extractUsedOperations (packages/cli/src/bundler/runtime-bundler.ts:23), extractUsedSystemEntries (:87), operationLists (packages/cli/src/check/review.ts:519)
- cli-core: unclear intent: `eligian agents setup <dir>` looks for the installed CLI in the current directory and not in \<dir> (packages/cli/src/agents.ts:307), so from a parent directory it writes the npx form although \<dir> has eligian installed; the comments describe it that way
- cli-run: performance/bug, medium: packages/cli/src/serve-file.ts:62 reads the whole requested range into memory; browsers ask `bytes=0-`, so a 1 GB video cost 1051 MB of memory and 645 ms before the first byte in one request, and a 2.2 GB file aborts the Node 22 process with a native assertion (args[3]->IsInt32) (both measured with sparse files); stream it instead
- cli-run: bug, medium: a scenario step { "wait": 10500 } always fails with smoke-step-timeout, because the wait runs under the 10 s step timeout (packages/cli/src/smoke/scenario.ts:328, smoke-runner.ts:371); reproduced
- cli-run: bug, low: two media timelines with the same file: mediaDurations takes the last one's length (packages/cli/src/smoke/media-clock.ts:66), so events of the longer timeline after that time never run and smoke says ok; with different files the same program gives 2 errors; reproduced; `check` does warn media-from-duplicate, and smoke-media.spec.ts fixes the current value
- cli-run: bug, low: files outside the program's directory whose path has a space, quote or parenthesis are not watched, because RELATIVE_PATH stops there (packages/cli/src/dev/outside-files.ts:17); `import { show } from "../my lib/lib.eligian"` is not rebuilt, `../mylib/` is; reproduced
- cli-run: bug, low: an edit during the first build of `eligian dev` is lost, because the watcher starts after that build (packages/cli/src/dev/dev-server.ts:335-344); reproduced, 0 rebuilds
- cli-run: bug, low: when all 11 ports are taken, `eligian dev` ends with an uncaught EADDRINUSE stack trace instead of a message (packages/cli/src/dev/dev-server.ts:454, main.ts:456); reproduced; by reading, startDevServer then also leaves its watchers and temporary directory behind
- cli-run: bug, low, not reproduced: the recursive watcher of the program's directory has no 'error' listener (packages/cli/src/dev/dev-server.ts:344), unlike the outside watchers (:324), so an error event of fs.watch would end the server
- cli-run: bug, low, by reading: the walk of smoke does not destroy its engine when a step fails (packages/cli/src/smoke/smoke-runner.ts:395-421), while the scenario (:456) and determinism.ts:116 do; the engine plays on into the next file
- cli-run: bug, low, by reading: a page opened at http://127.0.0.1:\<port> gets 403 for its runtime reports without any log line (packages/cli/src/dev/dev-server.ts:434)
- cli-run: dead-code, low: the server never sends the `ok` event that the dev client listens to and both header comments describe (packages/cli/src/dev/client-runtime.ts:17 and :254, dev-server.ts:14)
- cli-run: dead-code, low: jsdomMessages is filled for the life of the process and read only by canvas-contexts.spec.ts (packages/cli/src/smoke/dom-environment.ts:21)
- cli-run: duplication, low: isRecord exists three times in the area, once accepting arrays (packages/cli/src/dev/runtime-reports.ts:113, dev/inspection.ts:101, smoke/scenario.ts:170)
- cli-render: duplication (low): the session set-up (temp directory, undo stack, bundle, timeline and language choice, server, browser, open page, reporter, console listener, stopIfAborted) is written three times, about 40 lines each: packages/cli/src/render/render.ts:91, look.ts:75, a11y.ts:273. The wait for the test colour is there twice (render.ts:178, look.ts:112), and the usage and --size check three times (render-command.ts:13, look-command.ts:13, a11y-command.ts:29). The console listener, scroll and BrowserError findings are places where a fix has to be made in several copies, or where the copies differ
- cli-render: dead-code (low): main() of packages/cli/scripts/capture-tour-baseline.ts:127 refuses to run unless packages/cli/src equals commit 5e47ea9, so it cannot run any more; only normalizeBaseline and BASELINE_CALLS are used, by mcp-brief-additions.spec.ts
- cli-render: dead-code (low): packages/cli/scripts/capture-bundle-baseline.ts and capture-smoke-baseline.ts belong to finished phases of spec 058; no package script, workflow or test names them, and the default baseline directory bundle-before of the first does not exist, so its --diff fails for every file
- cli-render: duplication (low): capture-bundle-baseline.ts:61 has its own isLibrary (a scanner) beside packages/cli/src/check/files.ts:11 (a regex); isMain is copied in four scripts, the corpus globs in two scripts and package.json
- cli-render: bug (low): `eligian look` names files with every non-ASCII run of the timeline name replaced by a dash (look-command.ts:80): the timelines "начало" and "конец" both write main---1-0s.png, so the second run overwrites the pictures of the first (tried)
- cli-render: bug (low): `eligian look` and `eligian a11y` have no signal handler, unlike render: a stop halfway leaves eligian-look-* (the whole bundle with its media) and eligian-browser-* in the temp directory (tried with SIGTERM; the MCP tools avoid it with a TMPDIR of their own)
- cli-render: bug (low): launchBrowser has no time limit (packages/cli/src/render/browser.ts:142): with --browser naming a program that starts but does not speak the protocol, the command waits for ever (tried with a script that sleeps)
- cli-render: bug (low, read, not tried): the Tab walk stops when the focus is on the first element again (packages/cli/src/render/a11y.ts:133), so a focus trap in the first control gives a11y-control-not-reached for every other control, with the advice about tabindex, and not a11y-focus-trapped
- cli-brief: bug, low: storyboard-check.ts:69 cuts the provider line at the first '(', so '- provider: raf (the text views), video (a walk-through)' is refused as not listing raf and video, although the template puts the reason in parentheses (reproduced in repro/cli-brief/more.ts)
- cli-brief: duplication, low: URL test is case-sensitive in tree.ts:156 and adopt.ts:420 but not in engine.ts:463 and references.ts:48; D3 with source cdn and file 'HTTPS://f.x/a.css' is refused as not a URL (reproduced)
- cli-brief: duplication, low: isRow / rowsOf are written again in seven files of the area (about 25 lines), comparable() in five files of packages/cli/src/mcp
- cli-brief: bug, low: a storyboard '- assets:' line is split on commas (storyboard-check.ts:58), so a brief with an asset file name that holds a comma can never have its storyboard approved (from reading, not run)
- cli-brief: bug, low: 'same as' is offered for the view of an addition (brief-file.ts:475) but references.ts:135 knows only the added view, so 'same as Hub' is always refused (from reading, not run)
- cli-brief: bug, low: adopt.ts:159 does not count .avif, .bmp and .ico imports as images, so A5 (alt text) is not asked for them (from reading, not run)
- cli-brief: security, low: hook-gate.ts:93 compares names case-insensitively on Windows only; on macOS's default file system a Write to brief.md would pass the rule for BRIEF.md (the signatures still protect the sign-off; not tried on macOS)
- cli-mcp: bug, low: eligian_operations with path and kind controller answers kind internal ('reading length' of undefined) when the program has a half-written `extensions` block (repro/cli-mcp/part/e.eligian); packages/cli/src/mcp/tools/operations.ts:238,273
- cli-mcp: bug, low: eligian_operations {category:"constructor"} answers kind internal (plain object lookup), and an unknown category such as `css` gives an empty answer without a hint; packages/cli/src/mcp/tools/operations.ts:185
- cli-mcp: duplication, low: spawnSmoke (packages/cli/src/mcp/tools/smoke.ts:324) and spawnWithBrowser (packages/cli/src/mcp/tools/look.ts:146) are the same child-process code (timeout, kill, interruption, close), about 90 lines together
- cli-mcp: duplication, low: two readers of `##` headings outside fences with different fence rules: packages/cli/src/mcp/knowledge/load.ts (headingsOf, any ``` or ~~~ toggles) and knowledge/select.ts (sections, closes by length, no ~~~); no docs chunk was found on which they differ
- cli-mcp: duplication, low: the header text `eligian … · eligius … · tool · path` is written out in all twelve tools and server.ts, `plural` in check.ts, verify.ts, verify-accessibility.ts and brief.ts, `comparable` in paths.ts, project.ts and brief.ts
- cli-mcp: bug, low (read, not tried): eligian_init is annotated as not destructive although force: true overwrites the starter files; packages/cli/src/mcp/tools/init.ts:91
- cli-mcp: security, low (read, not tried): the path policy compares path text and does not follow links, so a link inside the project root leads tools outside it; packages/cli/src/mcp/paths.ts:81
- cli-evals: A transcript without tool events passes the tool-call budget with 0 calls: the local run 2026-12-29T20-53-17-105Z has toolCalls 0 and toolSequence [] while its mcp.log has 9 calls. The cause (claude -p without --verbose) is fixed in harness.ts:378, but nothing reports the contradiction if it happens again (transcript.ts:250, harness.ts:461).
- cli-evals: isolationLine is the same function in harness.ts:607 and interview.ts:1773; finalResult (run.ts:418) and lastResult (interview.ts:1524), usageOf (run.ts:488) and addUsage (interview.ts:1532) do the same work too. Small.
- cli-evals: knownCases and RECORD_FILE are each written twice (run.ts:272 and :62, promotion-evidence.ts:79 and :39).
- cli-evals: run.ts:64-255 and gate.ts:29-95 repeat by hand about 200 lines of the bundle's types outside every tsconfig, so a change of the library is not caught by a type check; `import type` would not pull in the source.
- cli-evals: changedAnswer calls translateValue without the element map (interview.ts:845) while nothingAssumed passes it (interview.ts:760); a script that changes A1 or A5 would be compared with untranslated element names. No persona does that today.
- cli-evals: stagger.spaced (assert.ts:1232) counts all stagger actions of a timeline together, so a timeline with two staggers never matches; staggered-list avoids it by requiring one stagger.
- cli-evals: shapeOf (assert.ts:926) stores init actions by name without an occurrence number, so of two init actions with one name only the last is compared.
- cli-evals: CASE_COUNT = 17 (harness.ts:30) is written by hand, and the summary says 'of 17' also when only one case ran.
- cli-evals: run.ts leaves two temp directories per run in the system's temp directory, one with the installed package (run.ts:500, 502, 707, 710), and never says so or removes them.
- cli-evals: The comment 'the 9 REVIEW_CODES' (promotion-evidence.ts:121) is out of date: CHECK_NEEDS lists 13.
- ext-core: bug, low: the requests eligian/blockLabels (packages/extension/src/language/main.ts:280) and eligian/generateJSDoc (main.ts:255) read the AST without waiting for the build of the current text, unlike builtProgram (main.ts:294) that the timeline requests use; the setup / teardown labels can sit at old positions, or be missing just after start, until the next edit (read, not run)
- ext-core: bug, low: `locales './x.json'` with single quotes is valid (terminal STRING, eligian.langium:1160), but locale-link-provider.ts:47 and commands/locale.ts:70 match double quotes only: no link, and 'Cursor is not on a locales import statement'; the same regex and path resolution exist twice
- ext-core: bug, low: 'Eligian: Compile' writes \<name>.json next to the source without asking (commands/compile.ts:105 and :189): main.eligian with `locales "./main.json"` loses its locales file; the CLI derives its default output path the same way (packages/cli/src/output-path.ts:19)
- ext-core: dead-code, low, only defined and never called outside tests: EligiusEngineService.play / pause / stop / restart / seek / switchTimeline / setLanguage / initialized (EligiusEngineService.ts:141-238) with their cases in media/preview.ts; rewriteCSSUrls and loadCSSFile (css-loader.ts:54, :71); injectCSS and getLoadedFiles (webview-css-injector.ts:95, :156); language/test-helpers.ts; templates/error.html (packaged in the .vsix); CSS_ERROR_NOTIFICATION, which nobody sends (language/main.ts:116, asset-update-handlers.ts:88)
- ext-core: security, low: the host bundle is written to the fixed directory \<tmp>/eligian-preview-host (host-bundler.ts:29) without an ownership check and is never cleaned up; on a shared Linux machine another local user can create that directory first and replace the script the webview loads
- ext-core: performance, low: the Eligius lint and the accessibility check each compile the same validated program again (compileClean in eligius-lint.ts and a11y-check.ts, 200 and 400 ms after validation); one compile per validation would do (not measured)
- ext-core: performance, low: css-reference-features.ts:71 (packages/extension/src/extension/css-references) refreshes the CSS CodeLenses on every diagnostics change of any language, without a debounce or a filter on .eligian files
- ext-core: docs, low: packages/extension/TESTING.md is out of date: compile output is said to appear in the Output panel (a .json file is written), it says npm run build, examples/presentation.eligian (it is not there), and hover and custom completion as deferred; langium-quickstart.md is the generator's text with npm commands
- ext-core: note on this audit: one of my shell commands briefly copied a script to packages/extension/src/x and removed it in the same command; git status is clean
- ext-webview: performance, low/medium: EventbusDebugViewer (packages/extension/media/preview.ts:458, :474) keeps every eventbus event with a JSON clone for as long as the preview is open, also when the panel is closed, without a limit; with the panel open it draws the whole list again for each event (preview.ts:581, preview-dom.ts:77). In Chrome a run that sent 3000 events with the panel open did not finish within 120 s
- ext-webview: bug, low: buildKeyTree throws on a null locale or value (key-tree-builder.ts:49 and :76; tried with {"en-US":null} and {"en-US":{"a":null},"nl-NL":{"a":{"b":"x"}}}); it is called from the document change listener and from 'ready', so such a file, or typing null next to the open editor, gives an unhandled error and no update
- ext-webview: bug, low: a locale whose value is a string is read as keys '0', '1' (key-tree-builder.ts:49; tried with {"en-US":"ab"})
- ext-webview: bug, low: a key that is a text in one locale and a group in another shows only as a group (key-tree-builder.ts:124), so the text cannot be seen or edited (tried)
- ext-webview: bug, low: Ctrl+S in the new format while the JSON is invalid: request-save has no labels, so validateLabels(undefined) throws (locale-message-handler.ts:253, locale-config-validation.ts:117) and the promise started with void rejects, although the comment at LocaleEditorProvider.ts:197 says that it cannot
- ext-webview: duplication, low: the validators of group id, language code, label text and key segment exist in media/locale-editor-core.ts:111-191, :521-549 and in LocaleValidation.ts:23-170, and once more at locale-editor.ts:1566; they disagree: '+ Locale' refuses fil-PH (locale-editor-core.ts:544 wants two letters) while the other language code patterns in the repository allow three
- ext-webview: bug, low: '+ Key' checks the segment but not the parent key (locale-editor.ts:1555), so the parent 'nav.' gives nav -> '' -> key (by reading)
- ext-webview: bug, low: '+ Key' with a key that exists already does nothing and says nothing (locale-editor-utils.ts:362, by reading)
- ext-webview: bug, low: every edit writes the whole locale file again with 2 spaces and no newline at the end (LocaleEditorProvider.ts:273), whatever the file had
- ext-webview: bug, low: scrollToKey and displayLocaleValidationErrors put a key unescaped into a CSS selector (locale-editor.ts:1278, :1448), so a key with a double quote throws
- ext-webview: bug, low: applyingWebviewEdits is a Set, not a count (LocaleEditorProvider.ts:58), so when a second edit of the same document runs, the end of the first clears the flag and the second can come back as an external change (by reading)
- ext-webview: bug, low: the preview's language picker does not follow a language-change that the presentation itself broadcasts, for example from a LanguageController (preview.ts:362, by reading)
- ext-webview: duplication, low: restart (stop, 50 ms, play) is written twice (preview.ts:687 and :949)
- devtools: packages/devtools/src/panel/session.ts:37 and :106: the panel itself drops events and operations beyond 5000 without setting `missed` / `operationsMissed`, so the text 'older … were dropped' is not shown then (read, not run)
- devtools: packages/devtools/src/agent/agent.ts:36: the comment says that a hidden page's timers run once a second at best, but Chrome can slow them to once a minute after some minutes; the 5 s lease could then end the recording of a tab in the background (not tried in a browser)
- devtools: packages/devtools/src/agent/selection.ts:23 with recorder.ts operationFailed: an operation whose configured data was refused has no values, so an earlier drop of selectedElement can be blamed although an element was selected again since (read, not run; needs configured data that cannot be copied)
- infra-web: .claude/hooks/guard-ci-gates.cjs:115: a commit whose message mentions --dry-run (git commit -m "explain --dry-run") counts as a dry run and skips the gate; git -C "/a b" commit and git -c user.name="A B" commit are missed too (tried with the function itself)
- infra-web: .claude/hooks/guard-ci-gates.cjs:135: the reader of ci.yml does not know the block form '>-' and takes '>-' as the script; harmless today, as that one step is not run by the hook
- infra-web: website/build.mjs:917: with --serve, a request for /% throws in decodeURIComponent outside the try and stops the preview server (read, not tried); with --lan anyone on the network can do it
- infra-web: website/build.mjs:934: the preview server does not limit the end of a range to the file size in content-range; packages/cli/src/serve-file.ts:41 does it right
- infra-web: .github/workflows/pages.yml:12 and the 'website' rules of scripts/ci-scope.mjs are two lists of the same decision and differ (root package.json, pnpm-workspace.yaml and patches do not redeploy the site)
- infra-web: website/specs.mjs:47,50 and website/devtools.mjs:8,10: LANES and slugOf are copied; the copy in devtools.mjs gives no suffix to double headings
- infra-web: website/host.mjs:178 PageLanguage and examples/eligian-tour/host.js:21 PageText are nearly the same controller
- infra-web: website/build.mjs:724, 796, 858: the skeleton of a page is written out three times
- infra-web: .github/workflows/publish-cli.yml:115 and 163: the install of mcp-publisher with address and checksum is there twice (the comment says so)
- infra-web: .github/workflows/publish-cli.yml:112 uses MCP inspector 2.13.0, the CLI's devDependency is 2.20.0
- infra-web: scripts/generate-html-metadata.ts:410, 417, 595: table entries for script and srcdoc can never be written, as both are refused at 186
- infra-web: AGENTS.md says Biome v2.5, package.json has 2.6.12; the comment in scripts/release-notes.cjs:1 names .pnpmfile.cjs instead of pack-hooks.cjs
- infra-web: TEST_SUITE_ANALYSIS.md describes the tests of November 2025 (Vitest 3.2.4)
- eligius-engine: The event timeline-resize-request (eligius:src/eventbus/events/timeline-resize-request.ts) has no sender and no listener, but Eligian offers it in completion through its generated event metadata
- eligius-engine: primary-language matching exists three times with different fallback rules: eligius:src/adapters/language-preference.ts:209, eligius:src/timelineproviders/position-sources/video-position-source.ts:150, eligius:src/adapters/locale-eventbus-adapter.ts:175 (nl-BE finds nl-NL captions, but ?lang=nl-BE does not find the locale nl-NL)
- eligius-engine: The unknown-route message with its hint and list of names is built three times: eligius:src/eligius-engine.ts:1562, eligius:src/engine-services.ts:589, eligius:src/adapters/route-history-adapter.ts:415
- eligius-engine: isSeekable exists twice: eligius:src/eligius-engine.ts:181 and eligius:src/timelineproviders/types.ts
- eligius-engine: Two separate one-owner-per-window registries: eligius:src/adapters/language-preference.ts:13 and eligius:src/adapters/url-owner-registry.ts:9
- eligius-engine: By reading, not run: a zero-length action at position 0 never runs, because the first position is reconciled with half-open ranges (eligius:src/eligius-engine.ts:400 and :2818), while one at a later position does; Eligian rejects zero-length ranges
- eligius-engine: A start that fails after the play hotkey is only logged, not broadcast as engine-command-error (eligius:src/adapters/engine-input-adapter.ts:186 against eligius:src/adapters/engine-eventbus-adapter.ts:229)
- eligius-engine: EligiusResourceImporter and createImporter repeat the registration loop (eligius:src/importer/eligius-resource-importer.ts:182, eligius:src/importer/create-importer.ts:77)
- eligius-engine: The engine and its eventbus adapter both register the state queries (eligius:src/eligius-engine.ts:2533, eligius:src/adapters/engine-eventbus-adapter.ts:201)
- eligius-engine: vitest.config.ts of Eligius excludes devtool-event-listener.ts, a file that does not exist
- eligius-operations: bug, low: getElementDimensions modifiers lose decimals through parseInt (eligius:src/operation/helper/modify-dimensions.ts:177): '*1.5' leaves 200x100 unchanged, '/0.5' gives Infinity (reproduced, run2.cjs)
- eligius-operations: duplication, low: eligius:src/operation/http-post.ts:55 and eligius:src/operation/http-put.ts:55 are the same 42 lines except for name and method; eligius:src/operation/http-delete.ts:77 reads only application/json, so application/problem+json gives null there and a parsed value in the other two
- eligius-operations: dead-code, low: only tests use setGlobal (eligius:src/operation/helper/set-global.ts:8), removeGlobal (eligius:src/operation/helper/remove-global.ts:3) and assertSafePropertyChain (eligius:src/operation/helper/assert-safe-property-chain.ts:32)
- eligius-operations: duplication, low: reporting an error through eventbus.reportError or else the console is written out in canvas-controller.ts:1154, navigation-controller.ts:571, pinned-label-controller.ts:430 and 453, helper/controller-actions.ts:106, helper/bind-gsap-layer.ts:148 and load-gsap.ts:50
- eligius-operations: duplication, low: eligius:src/operation/animate-parameter.ts:112 repeats getTimelineActionRun of eligius:src/operation/helper/bind-gsap-layer.ts:46
- eligius-operations: bug, low, not run: ProgressbarController reads the duration without the normalising of readPlayback (eligius:src/controllers/progressbar-controller.ts:85), so an unbounded duration could make a click seek to a value that is not finite
- eligius-operations: bug, low, not run: setData stores objects in the global data by reference (eligius:src/operation/set-data.ts:195), while setGlobals stores a deep copy (eligius:src/operation/helper/globals.ts:15)
- eligius-operations: low: scrollToElement and scrollToPosition with behavior 'smooth' ignore services.prefersReducedMotion(), which animate, tween and runChoreography honour (eligius:src/operation/scroll-to-element.ts:74, eligius:src/operation/scroll-to-position.ts:62)
- eligius-operations: bug, low: filterArray never matches primitive items by value, findInArray does (eligius:src/operation/filter-array.ts:88, eligius:src/operation/find-in-array.ts:97)
- eligius-operations: docs, low: getElementDimensions does not say that a height of 0 is replaced by the width (eligius:src/operation/get-element-dimensions.ts:52)
- eligius-operations: docs, low: reparentElement says its selector includes the root as selectElement does, but selectElement only searches below the root (eligius:src/operation/select-element.ts:9)
- eligius-config: duplication: describeValue is copied word for word in eligius:src/configuration/configuration-resolver.ts:240 and eligius:src/configuration/route-resolution.ts:303 (22 lines each); eligius:src/lint/lint-configuration.ts:145 describeKind is a third version that gives 'got a object' for lintConfiguration(new Map()), while eligius:src/importer/registration-shape.ts:100 has the right article
- eligius-config: docs: the JSDoc of lintConfiguration (eligius:src/lint/lint-configuration.ts:47-52) says event actions are not reported by W331, but eligius:src/lint/automatic-lists.ts:19-36 reports those on timeline-time, timeline-route-change, timeline-current-timeline-change and timeline-firstframe (the README is right)
- eligius-config: dead code: eligius:src/tools/schema-tools/html-tag-names.ts:1 htmlTagNames is used nowhere (and has 'h1,' and no h2 to h6)
- eligius-config: low bug: a null entry in actions or startOperations gives a raw TypeError without a JSON path (eligius:src/configuration/configuration-resolver.ts:616, :749); lint then reports E001 with an empty path (tried)
- eligius-config: low: moveStartOperation / moveEndOperation 'up' moves an operation to a later place and wraps around at the ends (eligius:src/configuration/api/action-editor.ts:236, :405); the tests fix this behaviour, the docs do not explain it
- eligius-config: low bug: getTimeline, editAction, editInitAction and addTimelineAction throw a raw TypeError on a configuration without those lists (eligius:src/configuration/api/configuration-factory.ts:495, :685, :714, :746)
- eligius-config: duplication: isPlainObject in eligius:src/configuration/api/sync-in-place.ts:146 does not accept objects of another realm, eligius:src/util/guards/is-plain-object.ts:15 does
- eligius-config: duplication: the set __proto__ / constructor / prototype stands in eligius:src/configuration/api/sync-in-place.ts:7, eligius:src/locale/locale-manager.ts:19, eligius:src/util/gsap/tween-vars.ts:116 and eligius:src/controllers/lottie-controller.ts:57
- eligius-config: duplication: LocaleManager has its own listener store (eligius:src/locale/locale-manager.ts:335) next to TypedEventEmitter (eligius:src/util/typed-event-emitter.ts:87), and LocaleLoader._isReference (eligius:src/locale/locale-loader.ts:430) repeats isLocaleReference (eligius:src/locale/types.ts:53)
- eligius-config: duplication: eligius:src/tools/code-generator/metadata-generator.ts:109-251 and eligius:src/tools/code-generator/ctrls-metadata-generator.ts:108-234 are nearly the same generator frame, index and property functions
- eligius-config: low bug in the schema generator: a constant that is false, 0 or empty is dropped from an operation schema (eligius:src/tools/schema-tools/generate-schemas.ts:405 tests for truth, :390 for undefined)
- docs: LANGUAGE_SPEC.md:2157 and :2159: completeEventName() and event-action-skeleton-generator.ts do not exist (the file is event-action-skeleton.ts).
- docs: LANGUAGE_SPEC.md:4295 lists hasClass as a validated operation; there is no such operation.
- docs: LANGUAGE_SPEC.md:4330 calls selectElement the only operation that takes a selector; reparentElement does too, and the set is derived from the registry (css/css-operations.ts:36).
- docs: LANGUAGE_SPEC.md:4457-4459: the named methods of eligian-validator.ts now live in validators/operation-call/css-parameter-validator.ts and validators/program/asset-import-validator.ts.
- docs: LANGUAGE_SPEC.md:4474: the command 'Eligian: Open Preview' does not exist; it is 'Eligian: Preview Timeline' (packages/extension/package.json:184).
- docs: LANGUAGE_SPEC section 7.4: the list of operations that resolve chains themselves lacks tween and runChoreography (compiler/transformers/runtime-values.ts:101).
- docs: LANGUAGE_SPEC section 6.2: an example with `[ removeClass("visible") ]` as end block without a selection fails with 'selectedElement is not available', against section 4.2; the fadeOut library example of 3.1.2 fails the same way when called.
- docs: LANGUAGE_SPEC.md:396 says a library contains no imports; library files may import actions from other libraries. The grammar in 3.1.1 and appendix A also lacks the languages block, library imports and `else if`.
- docs: LANGUAGE_SPEC: the texts of several error messages (private import, action not found, import collision, alias, empty event name) differ from the real ones.
- docs: curriculum host-modules-contract.md:63 points to hostSignature at host-operations.ts:73; it is at line 87, and a line number in published docs goes stale at every edit.
- docs: AGENTS.md:24 and README.md:729 point to a docs/ directory of Eligius that the clone does not have.
- docs: AGENTS.md:32 says Biome v2.5, package.json has 2.6.12; packages/language/README.md:212 says Eligius 4.9, installed is 4.10.1.
- compare-language: Timeline hover (hover/timeline-hover.ts:18 effectiveDuration) and the `at` snippet (completion/timeline-events.ts:25 previousEventEnd) compute times themselves instead of using resolveTimelineTimes: hover gives no duration for sequences, relative, label or mark times that the compiler knows (5s, 8s, 7s), and shows 0.30000000000000004s for `at 0.1s for 0.2s`.
- compare-language: Argument index at the cursor has three versions: completion/context.ts:390 counts quoted strings, lsp/eligian-signature-help-provider.ts:26 counts commas, css/context-detection.ts:122 uses argument ranges; `addController(@x, "|")` offers controller names for the second argument.
- compare-language: Extension to asset type has three tables: utils/asset-type-inference.ts:24, type-system-typir/utils/asset-type-inferrer.ts:33 (unknown = html, ogg = media, htm = html), hover/hover-builders.ts:376 (unknown = 'unknown'); `./x.ogg` or `./x.json` gets a different type in each, but no visible wrong diagnostic was found.
- compare-language: The owner/list table of timeline events (start and end lists of at, sequence, stagger, each / then) exists in validators/operation-call/canvas-placement-validator.ts:22, validators/operation-call/frame-parameter-validator.ts:57, lsp/move-to-init-fix.ts:84, utils/automatic-lists.ts:148 and dataflow/operation-dataflow.ts (analyzeTimelineEvent); they agree today.
- compare-language: The check 'class name exists in the CSS, with suggestions' is written twice in validators/operation-call/css-parameter-validator.ts (checkActionCallCssArguments and checkClassNameParameter).
- compare-language: checkScrollContainer (validators/timeline-validator.ts:365) reads and scans the layout itself instead of using the cached layoutElementsOf of css/selector-sources.ts, and reports unknown names without suggestions.
- compare-language: Library import paths accept backslashes on every platform (compiler/pipeline/library-loader.ts:75), other imports only on Windows (utils/path-utils.ts:87 and :115): read in the code, not run.
- compare-language: The public action an import entry names is looked up in utils/action-scope.ts:85, utils/library-host-names.ts:89 and eligian-scope-provider.ts:474; the library document in eligian-scope-provider.ts:283 and validators/import-validator.ts:232.
- compare-language: Two error formatters with their own source snippet: errors/formatters.ts:35 and :192 (preview), compiler/error-reporter.ts:201 and :266 (CLI and compile command); formatErrorWithSnippet and formatForVSCode have no caller in the packages' source.
- compare-language: Dead: validators/default-import-validator.ts:41 validateDefaultImports, the live rule is type-system-typir/validation/import-validation.ts:50.
- compare-language: RESERVED_KEYWORDS exists twice with different content (validators/validation-constants.ts:18 and type-system-typir/types/typir-types.ts:27, the latter without true, false, null).
- compare-runtime: Picking the declared operations, controllers, functions, renderers, choreographies and setup from a host module is written twice, about 35 lines each, in step today: packages/cli/src/dev/host-module.ts:152 and packages/extension/media/host-registrations.ts:45; a new kind of resource needs both, plus stubRegistrations and runtime-bundler.ts.
- compare-runtime: Starting the own CLI as a child with a time limit and an interrupt is written twice, about 45 lines each: packages/cli/src/mcp/tools/smoke.ts:324 (spawnSmoke) and packages/cli/src/mcp/tools/look.ts:146 (spawnWithBrowser).
- compare-runtime: Wording a failed compile is written five times, with different content: main.ts:196 (all, with hint and details), dev-server.ts:510 (asset errors without hint and details), smoke-command.ts:158 (messages only), check-command.ts:182 (`compile-failed` with only 'Compilation failed', the formatted messages dropped), extension commands/compile.ts:73.
- compare-runtime: Serving a directory is written twice: dev-server.ts:409 and render/render.ts:270; a malformed escape such as /%zz gives 500 in dev and 400 in render, by reading. website/build.mjs:913 has a third static server.
- compare-runtime: Splitting an aggregate init() / destroy() error and reading its operation context: packages/cli/src/smoke/init-failure.ts:37 and packages/extension/media/preview.ts:407, in step today.
- compare-runtime: Restoring the playhead after a reload: packages/cli/src/dev/client-runtime.ts:197 and packages/extension/media/playhead.ts:31; the preview clamps to the new duration and says when a timeline is gone, dev passes the old position to the engine (whether the engine clamps it was not checked).
- compare-runtime: Finding an installed package by walking up is written several times: check/review.ts:584, bundler/index.ts:108, extension host-bundler-worker.ts:66, smoke/dom-environment.ts:60, mcp/versions.ts:182.
- compare-runtime: Lint, review and accessibility findings are turned into a diagnostic by the same 15 lines three times: check/lint.ts:27, check/review.ts:101, language/src/a11y/a11y-check.ts:306.
- compare-runtime: The regex for values resolved at runtime ($operationdata. / $globaldata. / $scope.) and the name `timeline-lifecycle` are repeated in check/review.ts:73, a11y/program-effects.ts:21, render/a11y-features.ts:32 and mcp/tools/project.ts.
- compare-runtime: The bundler extracts and rewrites HTML asset addresses with two separate sets of regexes and two srcset parsers: asset-collector.ts:70 and html-generator.ts:158.
- compare-eligius: Route rules (name pattern, unique names, shared positions, within the duration) are in packages/language/src/validators/route-validator.ts:55 and eligius:src/configuration/route-resolution.ts:17; they agree today, and an export of ROUTE_NAME_PATTERN would be enough.
- compare-eligius: The targets of setData are listed in packages/language/src/validators/operation-call/set-data-validator.ts:19 and eligius:src/lint/rules.ts:97 (and set-data.ts); they agree today.
- compare-eligius: isLocaleReference in packages/shared-utils/src/locale-guards.ts:16 is a copy of a function that Eligius exports, on purpose because the Eligius root loads jQuery; exporting it from a DOM-free entry would end the copy. packages/language/src/labels/label-entry-generator.ts:161 has a third, looser version (any value of $ref).
- compare-eligius: The hash format of a route (#/name) is written by hand in packages/cli/src/dev/client-runtime.ts:193 and packages/devtools/src/agent/agent.ts:39 next to parseRouteHash in eligius:src/adapters/route-history-adapter.ts:61, which is not exported; they agree for the default prefix.
- compare-eligius: Do-nothing stand-ins for host operations, controllers, renderers and choreographies are in packages/extension/media/host-registrations.ts:114 and eligius:src/lint/lint-importer.ts:20; small, and they serve different purposes.
- compare-eligius: Taking the declared names from a host module is written twice inside Eligian: packages/extension/media/host-registrations.ts:45 and packages/cli/src/dev/host-module.ts:152 (a pair within Eligian, for another task).
- compare-eligius: The simulation of operation data exists as DataFlow in eligius:src/lint/rules.ts:133 and as OperationDataTracker with dataflow/operation-dataflow.ts in Eligian; they work on different trees, and I did not search for an input on which they disagree.
- compare-eligius: The classes that Eligius sets itself are listed by hand in packages/language/src/css/unused-classes.ts:25; the list is complete for 4.10.1.
- compare-eligius: The name 'timeline-lifecycle' is a constant or literal in at least six places in Eligian (a11y-features.ts:32, determinism.ts:66, review.ts:71, project.ts:590, eligian-map.ts, controller-balance.ts, timeline-transformer.ts:347); not shared with Eligius.
- compare-eligius: DevTools' CHANGES_NO_ELEMENT (packages/devtools/src/agent/element-history.ts:16) is a hand-kept list of Eligius operations, but its spec compares it with the metadata of Eligius; it is complete for 4.10.1.
- compare-structure: mcp/tools/brief.ts (2007 lines) repeats the governance rules of the gate: directoryBrief (:1093), entriesIn / timelinesIn (:1077) and additionFrame (:1548) do the same steps as governanceOf (brief/gate.ts:457), timelinesIn (:401) and evaluateAddition (:376); they must agree or the tool and the write gate judge one brief differently. No disagreement found today.
- compare-structure: renderVideo, lookAt and checkAccessibility (cli/src/render/render.ts:91, look.ts:75, a11y.ts:273) each set up temp directory, bundle, server, browser, abort and undo stack (about 40 lines each); one 'open presentation session' helper would remove most of it.
- compare-structure: spawnSmoke (mcp/tools/smoke.ts:324) and spawnWithBrowser (mcp/tools/look.ts:146) are near copies of running the own CLI as a child with timeout, kill and cleanup.
- compare-structure: The header text 'eligian v · eligius v · tool · path' is written again in each MCP tool (seen in check, compile, smoke, look, verify; the inventory says 12).
- compare-structure: The CSS, HTML and label registries have the same shape three times: css/css-registry.ts:33, html/html-registry.ts:49, type-system-typir/utils/label-registry.ts:47 (from the inventory, not read in full).
- compare-structure: Locales are read twice during validation: validators/program/asset-import-validator.ts:252 and operation-call/label-parameter-validator.ts:265 (from the inventory).
- compare-structure: `at 0s..(4s/0s)` is not reported by the validators; only the Eligius lint reports it, as an invalid non-finite duration.end (part of the time model finding).
- compare-tests: dead-code: endableActionProgram, languagesProgram and invalidPositionProgram (packages/language/src/__tests__/test-helpers.ts:914, 965, 999) have no user in any package; createLibraryDocuments (:694) is used only by the spec that tests it
- compare-tests: dead-code: packages/extension/src/language/test-helpers.ts:14 createTestDocument is imported nowhere; packages/extension/AGENTS.md:8 still lists the file
- compare-tests: duplication: codeOf (d.code ?? d.data.code) is defined 14 times in language specs and once in compiler/pipeline/check.ts:368; did-you-mean-data.spec.ts:27 prefers data.code over code, the others the reverse
- compare-tests: bug: event-name-completion.spec.ts:20 is describe.skip; run without skip, 5 of its 13 or so tests fail because they are out of date (they expect 43 events, there are 37) and the others pass
- compare-tests: dead-code: type-checker.spec.ts has eight test.skip with an empty body (lines 112, 117, 133, 138, 143, 161, 166, 224)
- compare-tests: bug: controller-hover.spec.ts:321 checks only that a hover text is not empty, and only if there is a hover, so 'shows parameter description' cannot fail when the hover is missing
- compare-tests: bug: hover-provider.spec.ts:273 is skipped and uses syntax that does not exist ('timeline raf', 'event test at 0..10')
- compare-tests: duplication: createTempDir in five CLI specs (asset-collector, bundler-index, css-processor, runtime-bundler, cli) and tempDir in about fifteen, while tempProject exists in brief-helpers.ts:28
- compare-tests: duplication: cssRegistry.updateCSSFile with a hand-written seven-field metadata object in css-registry.spec.ts (30 times), css-notification-error-handling, css-registry-update and invalid-css, while createEmptyCSSMetadata exists in css/css-parser.ts
- compare-tests: duplication: error-type-checking.spec.ts and errors/__tests__/exhaustive-matching.spec.ts test the same error unions with about 50 equal lines

## Refuted

### Cancelling a seek check while the page still loads leaves its plan behind

- **Status:** Refuted
- **Reason:** In Chromium, driven with Runtime.evaluate and Page.reload (taken to be the calls behind the DevTools API; the extension itself was not run), evaluation waits until the pending load has committed. The second reload therefore never replaced the first: with answers delayed by 300, 1500 and 3000 ms the plan was gone at the next document start and the presentation played. The original repro only simulates a replaced navigation. Firefox was not available to try.

## Coverage

Agents without a result: none.

Files not read:

- lang-core: packages/language/tsconfig.json
- lang-core: packages/language/tsconfig.src.json
- lang-core: packages/language/tsconfig.test.json
- lang-core: packages/language/src/eligian-module.ts lines 1-59 (imports and the start of the service type)
- lang-utils: packages/language/src/compiler/operations/types.ts lines 1-39 and packages/language/src/compiler/operations/validator.ts lines 1-39 (header comments, imports and re-exports; seen only in part)
- cli-core: packages/cli/src/bundler/types.ts (lines 1-170 and 405-602 only as an outline of declarations)
- cli-core: packages/shared-utils/tsconfig.json
- cli-core: packages/shared-utils/tsconfig.test.json
- cli-render: packages/cli/README.md (only the sections on render, look, a11y, dev and part of smoke)
- cli-render: packages/cli/KNOWN_ISSUES.md (searched only)
- cli-render: packages/cli/scripts/diagnostic-code-ranking.json
- cli-render: packages/cli/scripts/operation-ranking.json
- cli-render: packages/cli/server.json
- cli-mcp: packages/cli/src/mcp/knowledge/curriculum/** (the Markdown chunks; only searched, a few lines of storyboard.md seen)
- cli-evals: evals/mcp/cases/*/brief.md (15 fixtures: data in the format of BRIEF.md, not read)
- cli-evals: evals/mcp/cases/*.scenario.json (only parts of deep-links and port-from-json seen)
- cli-evals: evals/mcp/rubric.md (only the beginning)
- cli-evals: packages/cli/src/mcp/evals/promotion-evidence.ts lines 283-303 (the end of the rendered markdown)
- ext-webview: packages/extension/src/extension/locale-editor/templates/locale-editor.html (lines 31-468, CSS, only searched for 'display')
- ext-webview: packages/extension/media/vitest.config.ts
- ext-webview: packages/extension/media/vitest.setup.ts
- devtools: packages/devtools/src/entrypoints/panel/style.css
- devtools: packages/devtools/src/entrypoints/*/index.html
- devtools: packages/devtools/tsconfig.json
- devtools: packages/devtools/tsconfig.agent.json
- devtools: packages/devtools/store/SETUP.md (only the first 40 lines)
- devtools: packages/devtools/store/SOURCE_CODE_REVIEW.md
- devtools: packages/devtools/store/amo.json
- devtools: packages/devtools/store/listing.md
- devtools: packages/devtools/store/review-notes.txt
- devtools: packages/devtools/store/*.png and public/icon/*.png
- infra-web: LANGUAGE_SPEC.md (only the first 60 lines)
- infra-web: CHANGELOG.md (only the first 60 lines, the rest parsed by a script)
- infra-web: TEST_SUITE_ANALYSIS.md (only the first 40 lines)
- infra-web: examples/eligian-tour: tour.eligian, presentation.eligian, layout.html, tour.css, locales.json, hint.html, ELIGIUS_EXECUTION_MODEL.md, storyboards
- infra-web: examples/gsap-animations/flip-jumps.ts (only its list of functions)
- infra-web: examples/race: most of the .eligian files, the HTML and CSS files, film.locales.json
- infra-web: examples/libraries (only partly seen)
- infra-web: examples/slide-deck: layout.html, styles.css
- infra-web: layouts, stylesheets, JSON files, shader and pictures of the other examples
- infra-web: website/index.eligian lines 1-95 (partly)
- infra-web: website/layout.html, website/locales.json, website/styles.css, website/specs.css, website/examples.css
- infra-web: website/engine: index.eligian, layout.html, page.json, recording.json, specimen files, styles.css
- infra-web: website fonts and static files
- infra-web: pnpm-lock.yaml
- infra-web: LICENSE
- eligius-engine: eligius:src/importer/index.ts
- eligius-engine: eligius:src/adapters/index.ts
- eligius-engine: eligius:src/action/index.ts
- eligius-engine: eligius:src/eventbus/index.ts
- eligius-operations: eligius:src/operation/README.md (generated list of links; only the first part read)
- docs: packages/cli/src/mcp/knowledge/curriculum/presentation-patterns.md (read up to the auto-advance recipe)
- docs: packages/cli/src/mcp/knowledge/curriculum/map-routes.md (the beginning)
- docs: packages/cli/src/mcp/knowledge/curriculum/operations/*.md (none read)
- docs: packages/cli/src/mcp/knowledge/curriculum/controllers/*.md (none read)
- docs: packages/cli/src/mcp/knowledge/curriculum/diagnostics/*.md (a sample of about 20 cards read)
- docs: packages/language/README.md (the middle part)
- docs: packages/language/src/css/README.md (the last quarter)
- docs: packages/language/src/type-system-typir/README.md (after the first 9 kB)
- docs: LANGUAGE_SPEC.md lines 2740-2755
- compare-language: packages/language/src files outside the compared pairs were known only through the inventories: locales/, labels/, starters/, jsdoc/, html/context-detection.ts, a11y/, css/css-parser.ts, css/css-check.ts, css/unused-classes.ts, compiler/eligian-map.ts, compiler/controller-balance.ts, compiler/transformers/config-builder.ts, lsp/timeline-edit.ts, lsp/timeline-gantt.ts, lsp/format-rules.ts
- compare-runtime: packages/cli/src/render/page/*.ts: only parts of render-page.ts
- compare-runtime: packages/cli/src/smoke/smoke-runner.ts, determinism.ts, scenario.ts: only parts or the inventory
- compare-runtime: packages/extension/src/extension/base-watcher-manager.ts, css-loader.ts, webview-css-injector.ts: only the inventory
- compare-runtime: packages/extension/src/language/main.ts, import-processor.ts, asset-update-handlers.ts: only the inventory and a few lines
- compare-runtime: packages/language/src/asset-loading/*.ts: only the inventory
- compare-runtime: inventories compiler-*, lang-* except lang-css-a11y, devtools and eligius-*: not read
- compare-eligius: The inventories lang-core, lang-completion, lang-types, lang-lsp, lang-css-a11y, cli-core, cli-mcp, cli-evals, ext-core and infra-web were only searched for terms that touch Eligius, and the output of that search was cut off at the end
- compare-eligius: cli-brief.md (inventory) was not read
- compare-eligius: The last part of eligius-engine.md (between the describe rows of the importer and the position sources) was cut off in the output and not read
- compare-eligius: The jscpd reports were not read: they hold literal copies within one repository each
- compare-structure: Of the inventories cli-evals, infra-web, devtools, eligius-config, eligius-engine and eligius-operations only the shortened lines were read, and the last parts of some were cut off
- compare-structure: Of the twenty largest files these were not read in full: mcp/evals/interview.ts, mcp/evals/assert.ts, media/locale-editor.ts, mcp/brief/engine.ts, scripts/generate-knowledge.ts, media/preview.ts, mcp/brief/brief-file.ts, mcp/brief/tree.ts, main.ts, transformers/timeline-transformer.ts, transformers/operation-transformer.ts, media/timeline-view.ts (only the parts named in the findings, or the inventory lines)
- compare-structure: .audit/2026-12-30/jscpd-source/jscpd-report.json and jscpd-tests/jscpd-report.json were not used
- compare-tests: Most of the roughly 565 test files: only the jscpd clusters, the shared helpers and the specs named above were opened, many of them in part
- compare-tests: jscpd clusters seen only in the list, not opened: controller-validation.spec.ts, bundle-runs.spec.ts, css-ide-features/code-actions.spec.ts, import-processor.spec.ts, cli-library-errors.spec.ts, library-scoping.spec.ts, event-action-parsing.spec.ts, controller-completion.spec.ts, library-completion.spec.ts, optimizer.spec.ts, emitter.spec.ts, cli-library.spec.ts
- compare-tests: packages/language/src/__tests__/mock-asset-loader.ts
- compare-tests: packages/language/src/__tests__/mock-file-system.ts
- compare-tests: packages/language/src/compiler/__tests__/config-baseline.ts
- compare-tests: packages/language/src/compiler/__tests__/operation-inputs.ts
- compare-tests: packages/cli/src/__tests__/mcp-solutions-harness.ts
- compare-tests: packages/cli/src/__tests__/mcp-soak-harness.ts
- compare-tests: packages/cli/src/__tests__/mcp-tool-mix.ts
- compare-tests: packages/cli/src/__tests__/hook-cases.ts
- compare-tests: packages/cli/src/__tests__/error-details-cases.ts
- compare-tests: packages/cli/src/__tests__/fake-event-source.ts
- compare-tests: packages/cli/src/__tests__/bundler/config-fixtures.ts
- compare-tests: packages/cli/src/__tests__/bundler/entry-point-golden-inputs.ts
- compare-tests: packages/devtools/src/__tests__/engine-fixture.ts
- compare-tests: .audit/2026-12-30/inventory/*.md
- compare-tests: the tests of Eligius (../eligius)

Settled by an earlier report: none.

Notes:

- Eligius versions match: ../eligius/package.json and node_modules/eligius/package.json are both 4.10.1.
- git status --porcelain was empty before and after pnpm build and jscpd.
- pnpm build exited 0; log in /home/user/eligian/.audit/2026-12-30/repro/build.log.
- jscpd (source): 58 clones, 751 duplicated lines (0.63%) in 548 files; report /home/user/eligian/.audit/2026-12-30/jscpd-source/jscpd-report.json.
- jscpd (tests): 98 clones, 2035 duplicated lines (1.33%) in 565 files; report /home/user/eligian/.audit/2026-12-30/jscpd-tests/jscpd-report.json.
- The two uncovered files are tracked files in a test-fixtures directory (__test-fixtures-constant-folder-html__) whose name the step 5 filter does not exclude; they look like leftover test fixtures rather than source (not verified).

The tests were read only where jscpd found copies.
