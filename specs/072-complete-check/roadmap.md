# Roadmap: everything that `check` can know (spec 072)

What the code does was tried on 2027-01-02 (branch `claude/kind-gates-tj52fe` at `a6e48f2`, Eligius 4.18.0); re-verify it before use. It builds on specs 070 and 071, and uses their types, solver and layout.

## 1. Goal and non-goals

### Goal

A mistake that can be known from the source gives a finding in `eligian check`, and not only when the program plays. That helps AI models most: they check after every edit, and now have to compile and play a program to learn that a name is wrong, and often do not learn it then either.

### Non-goals

- What only exists while it plays: the answer of a server, what a visitor types, what a host module does to the page or the data.
- New syntax. Global data and events are not declared; what is known of them comes from their uses (D1, D2).
- A limit on the time that `check` takes (D10). It is measured and reported.

### Success criterion

The mistakes in the tables of section 4 each give a finding at the value that is wrong, except those that a phase drops with a reason. The examples, the reference solutions and the website have no finding that is not true.

## 2. What there is now

236 small programs were checked, nearly all with one mistake. About 160 had no finding. 110 of those were also played with `eligian smoke`:

- About 27 fail with an error of the engine.
- Most others do nothing, or the wrong thing, and `smoke` is silent about that too: a wrong selector, a wrong argument of an event, `math([1], "pow")`.

Two bugs came out as well:

- **B1.** `createElement("div") setElementContent($operationdata.template)` gives a `parameter_type` warning, and works. The metadata of Eligius says that `template` is an `object`. CLI 1.20.0 has it too.
- **B2.** In a run of `smoke` over several files, an exception that a program leaves behind in a timer of jQuery is reported for the programs after it.

What can be built on:

- `typing/expression-types.ts`, `step-types.ts` and `parameter-uses.ts`: the type of a value, of `$operationdata` at each step, and where a parameter goes.
- `typing/conditions.ts` and `branch-conditions.ts`: the solver, and the `if`s around a place.
- `html/page-elements.ts` (css-select over the layout) and `html/program-texts.ts` (what a program may put in the page).
- `css/css-check.ts` (css-tree), and the accessibility checks, which read the layout and the stylesheets.
- The metadata of Eligius already has the types of the arguments of its own events.

## 3. Decisions

| # | Question | Decision | Status |
|---|---|---|---|
| D1 | How is global data known? | From the places that set it. Nothing sets the name: a finding. With a host module: silent when its text mentions the name. No syntax | User, 2027-01-02 |
| D2 | And the events of a program itself? | Each broadcast is compared with the `on event` handlers: nobody listens, the number of arguments, their types. Silent when a host module mentions the event | User, 2027-01-02 |
| D3 | How strict for global data? | Set nowhere: an error, also in an `if`. Set somewhere, but certainly later: a warning, and silent inside an `if` | User, 2027-01-02 |
| D4 | How strict for a selector that matches nothing? | An error when the program has no host module and nothing that puts elements in the page. Otherwise a warning, and silent when a text of the program mentions the name, as now. This goes for `selector_not_in_layout` too, which is always a warning now | User, 2027-01-02 |
| D5 | Conditions that are always or never true, and comparing different types? | A warning: the engine does not fail | User, 2027-01-02 |
| D6 | Everything else? | As in specs 070 and 071: an error when the engine throws or does nothing, otherwise a warning. Silent when it is not certain | User, earlier specs |
| D7 | What is suspicious but not certainly wrong? | Info, in the last phase with checks, and only what is quiet on all examples | User, 2027-01-02 |
| D8 | Can an error be silenced? | `// eligian-ignore` works for the errors that rest on what is inferred (global data, selectors). Not for a value that the engine always refuses | User, 2027-01-02 |
| D9 | A translation that one language lacks? | A warning, so that a program can be written in one language first | User, 2027-01-02 |
| D10 | How long may it take? | Completeness comes first. Each phase notes how long `check:examples` takes (3.7 s now), and nothing is dropped for it | User, 2027-01-02 |
| D11 | `smoke`? | B2, and a phase in which `smoke` reports what fails silently | User, 2027-01-02 |
| D12 | Releases? | One of Eligius and one of Eligian, at the end. What is on the branch now (richer expressions, the moved lint rules) waits for it | User, 2027-01-02 |
| D13 | How does it get on `main`? | One PR at the end. `main` is merged into the branch after each phase, so that the two do not grow apart | User; merging `main`: proposed |
| D14 | How do we know what is caught? | The programs of section 2 become a table in a spec: the mistake, its code, and a correct program next to it that has to stay quiet. What is not caught yet is in it as such, so a phase has to change the table | Proposed |
| D15 | Turning it off? | The new warnings about values go with `--no-types`, those about HTML, CSS and accessibility with their own options. Errors stay on | Proposed |
| D16 | What does an agent learn about silencing? | That it is no way to solve a finding. Its goal is always a valid Eligian program: it corrects the cause. Turning a check off as a workaround is wrong, and the MCP server says so | User, 2027-01-02 |
| D17 | When may an agent silence something, then? | When the finding is not true, or the program is meant to be so, and the user has agreed. Never an option or setting that turns a check off for everything. It tells the user what it silenced and why | User, 2027-01-02 |
| D18 | Is that only advice? | No. `eligian_check` and `eligian_verify` list what is silenced, with its line and reason, so that hiding a finding does not look like solving it. A silenced error needs a reason (`-- <reason>`), otherwise the comment does nothing and is `ignore-invalid` | User, 2027-01-02 |

Every new code gets a page in the docs for agents (`eligian_docs`), in the phase that makes the code: the cause, the correct program, and for an error whether it can be silenced at all. It also gets a quick fix where there is one right answer ("Did you mean"), and a row in `engine-failures.ts` when the engine fails, so that a spec runs it against the installed Eligius.

## 4. Phases

### Phase 1: the table and the two bugs

1. The table of D14, as a spec in `packages/language`, and in the CLI for what needs the program checks.
2. B1: the type of `template` in Eligius, in a local copy until the release.
3. B2: `smoke` ends what a program leaves running before the next starts.
4. What the MCP server says about findings (D16 to D18), before there are more of them:
   - **The instructions** of the server and the `AGENTS.md` block that `eligian_init` writes get the rule. Now they say nothing about silencing.
   - **A docs page** on reading and solving findings: what an error, a warning and an info mean, correcting the cause first, and only at the end how `eligian-ignore` works and when it may be used.
   - **The pages of the codes.** Several name the comment right after the fix, as if it were as good. They get the same order as the docs page. A spec checks that no page gives silencing as the fix.
   - **The tools** list what is silenced (D18). Messages and quick fixes never propose to silence.
   - **The evals**: a run fails when the agent silenced a finding or turned a check off that the case does not ask for.

Exit: the table runs, a crash in the first of two programs says nothing about the second, and a silenced finding is in the answer of `eligian_check`.

Done on 2027-01-02. The table is `packages/cli/src/__tests__/mistakes.ts`, in one place, because `checkPaths` runs the validators and the program checks together: 151 mistakes, each with its phase, none found yet. One that is found now makes its spec fail, until it has a code and a correct program. B1 is a type in the metadata of Eligius (branch `complete-check`) and a rule in `fits`. No error can be silenced for now but `selector_not_in_layout`; each phase adds its own to `SILENCEABLE_ERRORS`. `check:examples`: 3.2 s.

### Phase 2: values that the engine refuses

| Mistake | Now, when it plays |
|---|---|
| `math([1], "rond")`, `math([], "PI")` | throws |
| `math([1], "pow")`, `math(["a"], "abs")` | no number |
| `animate({ … }, 500, "power2.out")`, `"ease-in-out"`, `"easInQuad"` | throws, in a timer |
| `getImport("nope")` | throws |
| `selectElement("")`, `announceToScreenReader("")`, `replaceString("", "b")` | throws |
| `formatDate` or `compareDate` with a date that is none | throws |
| `loadJson` of a file that is no JSON | throws |
| `createElement` or `setElementAttributes` with `onclick`, or `href: "javascript:…"` | throws |
| `filterArray()`, `findInArray()` without anything to look for | throws |
| `MutationObserverController` that observes nothing, or asks for old values of what it does not observe | throws |
| `PositionTextController` without a format | throws |
| Two controllers with the same parameter target | throws |
| `sortArray` of a text that `setOperationData` set, `invokeObjectMethod("toUperCase")` on a text | throws |
| `reparentElement` of an element into itself or its own child | throws for a child |
| `animate({ color: "red" })`, `animate({ display: "none" })` | nothing |

Names and numbers of arguments of `math`, and the easings, come from the metadata of Eligius. An easing that a host module mentions is silent. So is one for a program that gets jQuery UI from its host.

Done on 2027-01-02. The rules are in `packages/language/src/typing/refusals.ts` (`refused-value`) and, for what an earlier operation left, in the table of `engine-failures.ts` (`operation-data-type`); `engine-failures.spec.ts` runs both against the installed Eligius. Q2: none of these errors can be silenced. Also found: `null` where the engine needs a value, attributes of a `LabelController`, unknown placeholders of `PositionTextController`, an empty address or storage key. Differences from the table: `substring-reversed` gives a useful result (JavaScript swaps the two), so it moved to phase 11, and a `PositionTextController` with a translation without placeholders does not throw, so it moved to phase 9. The names of the easings are written down, not taken from the metadata, which has none. The check found a real mistake in `examples/libraries/animations.eligian`: five of its actions animated `transform`, which jQuery cannot, so they did nothing. `check:examples`: 3.2 s.

### Phase 3: names that are set in one place and read in another

1. **Global data** (D1, D3): an index of what sets each name (`setData`, `setGlobalData`, in every library that the program uses) with its type. From that: never set, set later, the wrong type, an unknown field. Hover, completion and *Did you mean* use the same index.
2. **`$scope.variables`**: a name that no `setVariable` or `const` on the way sets.
3. **Storage**: a key that is read, but never saved, while a key that looks like it is saved. Only then, because another page can have saved it.
4. **Query parameters**: a field that the defaults of `getQueryParams` do not have.
5. **Operation data**: a name for `setGlobalData`, `clearOperationData` or `removePropertiesFromOperationData` that nothing sets.
6. **`startAction({ … })`**: the names and types of the parameters of the action that `requestAction` names, with the check that calls have.

"Certainly later" in D3 means: everything that sets it is in events of the same timeline that start after this one. A set in `init`, `on enter`, an interaction, an event action or another timeline can be earlier, so that is silent.

Done on 2027-01-02. The index is `packages/language/src/typing/shared-data.ts`, the order in time `typing/play-order.ts`, the checks `validators/shared-data-validator.ts` (`global-data-not-set`, `variable-not-set`, `storage-key-not-saved`). The setter of a `const` that the compiler fills in itself does not count: `$globaldata.size` with `const size = 5` is an error that says to write `@size`. `check:examples`: 3.3 s, no findings.

### Phase 4: events

1. A broadcast that no `on event`, controller or event of Eligius listens to; *Did you mean* for `timeline-sek-request`.
2. The number and the types of the arguments, for the events of Eligius (its metadata) and those of the program (D2). Parameters of a handler get their type from the broadcasts when they have no annotation.
3. A topic that no broadcast uses, and a language for `language-change` that the program does not have.

Done on 2027-01-02, in `validators/broadcast-validator.ts` and `typing/events.ts` (`event-not-heard`, `event-not-sent`, `unknown-language`). The values for a seek, a timeline and a language are followed through parameters (two more kinds of text: `timeline` and `language`). A handler gets types only from the events of Eligius: for an event of the program, the broadcast is checked against what the handler does with it, as in a call of an action. `message-nobody-sends` is no mistake and is out of the table: another presentation sends it.

### Phase 5: selectors

1. The whole selector against the layout: `#a > #b`, `span.box`, `table`, `[data-x]`, `li:nth-child(5)`. `css-select` does this already for the kind of element.
2. Names that are built: `"#card-" + n` is a finding when nothing in the layout starts with `card-`; a value that is known makes it exact. The same for classes and `"step-" + n`.
3. Lists: `stagger 200ms ["#a", "#nope"]`, and the items of a `for`.
4. The container of the timeline: an element outside it is not found. A selector with `useSelectedElementAsRoot` searches inside the selected element.
5. The severity of D4, and a selector that only jQuery knows stays allowed where jQuery reads it.

Done on 2027-01-02. `html/layout-match.ts` leaves out of a selector what the program can change (`html/page-changes.ts` says what it does with the page) and asks css-select for the rest; `typing/texts.ts` gives the texts that an expression can be, and `computedNames` follows them into the actions. Q3: of the selectors that only jQuery knows, `:eq(n)` is counted, any other (`:first`, `:visible`) stays silent. An element outside the container of the timeline is no mistake: the engine looks inside the container of the whole program, which gets the layout. Only `html` and `body` are outside it. `check:examples`: 3.2 s.

### Phase 6: what happened earlier in the block

1. An element after `removeElement()`, and what was inside it after `clearElement()`. It counts for the rest of the block, not for other events: a seek back can put an element in place again.
2. A result that only one branch of an `if`, or the body of a loop, sets, and that is read after it. A warning, because it can have been meant.
3. The types of results: the item of `findInArray`, the attributes of `getAttributesFromElement`, the fields of `mapArray` stay `any`.
4. A field in `filterArray`, `findInArray` or `sortArray` that the items do not have.
5. A controller that is read or removed and was added nowhere, a name that no controller has, and one that is added twice to an element in one block.

Done on 2027-01-02, in `typing/earlier-steps.ts` (`element-gone`, `controller-not-added`, `controller-added-twice`) and the dataflow. Following the elements is a file of its own now (`typing/follow-elements.ts`), which also keeps what is gone; of several ways only what is gone on all of them counts. A loop over a written list with items always runs, so what it sets is there after it. Out of the table: `extendController` with any name (it sets a property of the controller's object, which can be anything), and a class that the end block removes from another element than the start block added it to (a hint, phase 11). `mapArray` stays `any`: its function is in the host. `check:examples` took 6.7 s after this, mostly because the selector checks of phase 5 read each selector again for every element; each is read once now, and a name is only searched with its expression in a text that has it: 3.5 s.

### Phase 7: conditions and calculations

1. An `if` that is always or never true, with the facts of spec 071: `n > 5 && n < 3`, a test that an earlier `else if` already did, a `const`. Silent when a parameter decides it and its callers differ.
2. Comparing different types: text with a number, `true` with `"true"`, `!v == 3`. Values of a form are texts, except a checkbox.
3. A text that cannot be there: `mode == "bgi"` when every caller is known, an option that a `<select>` does not have, also in `setFormValue`.
4. Dividing by 0, also through a parameter.
5. What comes after a `break` or `continue`, and a loop over an empty list.

The expressions of an `if` say what Eligius does with them, so what a comparison of two types gives is tried on the engine first.

Done on 2027-01-02, in `typing/check-conditions.ts` (`condition-always-same`, `comparison-never-equal`, `empty-list`, `unreachable-operation`), `typing/inferred-types.ts` (`parameter-two-types`), `typing/refusals.ts` (0 as a divisor) and `typing/element-kinds.ts` (the values of form fields). `==` of Eligius is `===`, and `<` converts, so there only what can never be a number counts. A text of a form stays `any` with `texts`, because an author may calculate with it. Silent: an `if` that is only a constant, which is a switch; an `else if` that is always true after the one before it (`n > 5`, then `n <= 5`), which is a way of writing; and a condition that the one caller of an action decides, because the action can be meant for more. A text that no call gives is only reported when it looks like one that is compared. Out of the table: `n + 1 + s` with a text `s`, which joins as it should. `check:examples`: 3.3 s.

### Phase 8: small languages inside texts

| Text | What is checked |
|---|---|
| The format of `formatDate` | tokens that Eligius does not know (`yyyy`, `DDDD`) |
| The modifier of `getElementDimensions` | its syntax |
| Regular expressions | whether they are valid, where the operation reads one |
| The format and translations of `PositionTextController` | unknown placeholders, and none at all |
| `validateForm` | an invalid `pattern`, `minLength` above `maxLength` |
| HTML for `setElementContent` and templates | a tag that is not closed or wrongly nested, a `<script>`, an id that the layout has too, an element that cannot be in its parent |
| `setElementText` and `announceToScreenReader` | a tag in the text, which is shown as it is |

Done on 2027-01-02. The HTML is a program check of its own, `html/html-check.ts` (`html-invalid`, `html-duplicate-id`, `html-script`; `--no-html`, `eligian.validation.html`), on the tokens of htmlparser2, because its tree has no trace of a wrong tag. What HTML lets you leave out (`</li>`, `</p>`) is not reported, and nothing inside SVG. Everything else is a rule in `typing/refusals.ts` (`refused-value`). `replaceString` and `replaceText` search for a text, not for an expression, so there a text in slashes is the mistake. A tag in `setElementText` counts when it is closed in the same text, or is a `<br>`: "the <div> element" can be what the text is about. The translations of a `PositionTextController` moved to phase 9. `check:examples`: 3.7 s.

### Phase 9: HTML, CSS and translations

1. Attributes: unknown names and values of ARIA, unknown roles, a name that looks like one that the element has. `data-*` and custom elements are silent.
2. An event that the element does not have: `submit` on a button, `change` on a `<div>` without fields, `ended` on what is no media. An event that comes up from a child counts.
3. CSS: `var(--nope)` without a fallback that nothing sets, an `animation-name` without `@keyframes`, `animateWithClass` with a class without animation. `setStyle` and `CssParameterController` can set a variable.
4. The layout: an id that is there twice, and `for`, `aria-*` and `href="#…"` that point to nothing. A route is a target too.
5. Translations: a used key that one language lacks (D9), and placeholders that differ between languages.
6. `CaptionsToggleController` without `captions`, and two handlers that do the opposite on the same click.

Done on 2027-01-02. Attributes are in `html/attributes.ts`, for the layout (`html-attribute`) and the operations (`refused-value`): only a name that looks like a known one is reported. `disabled: false` in the table was right (jQuery takes the attribute away); the mistake is `"false"`. CSS names are in `css/css-names.ts`, by mention as the unused classes, so a name that a build step writes outside the program is reported: give it a fallback. Events are in `typing/element-kinds.ts` (`event-not-from-element`). Eligius has no fallback for a key that a language lacks (the text is empty), only for a language that is not loaded at all. `stop` and then `play` on one click is no conflict: it starts again. Warnings of the type check: `captions-missing`, `event-not-from-element`, `interactions-conflict`, `translation-missing`, `translation-placeholders`. `check:examples`: 3.9 s.

### Phase 10: `smoke` says what fails silently

1. A selector that matches nothing at that moment, for every operation, with the line in the source.
2. A calculation that gives no number, and global data without a value in an operation.
3. A broadcast that nobody listens to.
4. The same findings in the storyboard step of `eligian_verify`.

They are warnings, and quiet on all examples and reference solutions. What `check` already reports for a program is not said twice.

Done on 2027-01-02, in `packages/cli/src/smoke/silent-failures.ts`. The operation observer of Eligius (made for DevTools) says which operation runs, so the place is exact, and the call is named when it is in an action. Event actions had no id in the engine; that is corrected in Eligius. Quiet where it is not certain: a program without a layout (its elements are in a page that `smoke` does not have), calculations in a program that measures elements (everything is 0 in jsdom), a host module that listens to all events. It found a mistake in the demo fixture: a slide whose content is replaced, and a later event that looks for the title in it.

### Phase 11: hints

Info, which never makes a check fail: `wait(2)` and `animate(…, 2)`, two handlers for the same key, events that overlap and change the same class, a result that nothing uses, two selections in a row, an empty event. Each stays only when it is quiet on all examples; otherwise it is dropped, and this section says so.

Done on 2027-01-02, as a kind of finding of the folder (`analysis/hints.ts`: `milliseconds-expected`, `selected-twice`, `does-nothing`, `interaction-twice`, `result-not-used`; `--no-hints`), and `class-removed-early` in the review pass. All are quiet on the examples. `result-not-used` leaves out `getElementDimensions` and `getScrollPosition`: `scaleIn` in the example library asks for the size to make the browser draw first. Out of the table, because they are ways of writing and no mistakes: `substringText(4, 2)`, which JavaScript swaps; two `animate` calls in a row, which run after each other; `on click` in `on enter`, which the engine adds again each time and `controller-imbalance` already reports; an animation that nothing undoes, which is how something appears and stays; and an animation of something hidden, which a later event can show. `check:examples`: 4.0 s.

### Phase 12: docs and release

1. The pages for the new codes, the patterns and decisions for agents that change, `LANGUAGE_SPEC.md`, `typing/README.md` and the changelog, which starts with what can fail now.
2. Eligius: open its PR, the release by the user, and Eligian on the published version.
3. One PR for Eligian with the version bumps; the user publishes.
4. Optional, and only when the user asks for it: an eval run before and after, to see whether AI models need fewer rounds.

Done on 2027-01-02: 1. `LANGUAGE_SPEC.md` is 1.23.0. Waiting for the release of Eligius: 2 and 3.

## 5. Open questions

- **Q1.** A program that is compiled to JSON can run in a page of somebody's own, whose code sets global data or adds elements without a host module in the program. Then an error of phase 3 or 5 is wrong, and `eligian-ignore` is the way out (D8). Is that enough, or should there be one setting for it? After phase 3: the comment, with its reason, is enough. It names the one thing that is set elsewhere, and a setting would turn the check off for every other name too.
- **Q2.** Which errors of phases 2 and 9 can be silenced under D8? Proposed: none of phase 2, and the warnings of phase 9 as always.
- **Q3.** jQuery selectors (`li:eq(0)`): does css-select know all those that jQuery does? Phase 5 begins with this.

## 6. Risks

- **Wrong findings.** They cost an AI model more than a missed mistake, because it changes what was right. So each mistake in the table has a correct program next to it, and a check that is not quiet on the examples does not go in.
- **New errors in programs that build now.** D3 and D4 do that. The changelog lists them first.
- **A long branch.** Nothing reaches `main` or users before the end (D12, D13), and the PR will be large. Merging `main` after each phase limits that, and the phases are separate commits, so that it can still be split.
- **Silencing instead of solving.** More errors give an agent more reason to hide them. D16 to D18 are against that: a rule, a list of what is hidden, and a reason that an error needs.
- **Time.** There is no limit (D10), but the editor runs these checks as well. What needs the whole program goes with the analysis, 300 ms after the last edit, and not in the validators.
- **A second truth about the engine.** Each rule about what Eligius does is in its metadata or in `engine-failures.ts`, where a spec compares it with the engine.

## 7. Size

Phases 3, 5 and 9 are large, 1, 2, 4, 6, 7, 8 and 10 medium, 11 and 12 small. Phases 2 to 9 do not need each other, except that 7 uses the types of 3 and 6. Only phase 12 needs the user.
