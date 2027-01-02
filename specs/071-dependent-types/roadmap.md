# Roadmap: types that depend on where a value is used (spec 071)

What the code does was read and tried on 2027-01-02 (branch `type-system` at `5a449cc`, Eligius 4.16.0); re-verify it before use. It builds on spec 070, and starts after that is released (D10).

## 1. Goal and non-goals

### Goal

A type gets a condition, and that condition may use the place where the value ends up. A timeline has a length, an event lies within its timeline, and an animation lies within its event. So the type of a duration is not "a number", but "milliseconds, at least 0, and no more than what is left of this event". An element has a type too: what it is in the layout decides which operations work on it.

One small solver decides all conditions. The checks of this kind that exist now, each written by hand, become conditions for the same solver.

### Non-goals

- Proofs that an author has to give. Where a value is unknown until it plays, Eligian is silent (D4).
- Syntax for conditions. `0..1` or `event.length` cannot be written in a type (D2).
- Conditions that need more than sums and comparisons, such as the product of two unknown values. There the solver does not know, and is silent.
- Replacing the checks that are about the whole program and not about a value: unused code, duplicates, most of the accessibility checks, `class-never-removed`.

### Success criterion

None of these mistakes gives a finding in `eligian check` now. Afterwards each gives one, at the value that is wrong. The examples have no finding that is not true, and the findings of the checks that are rebuilt are the same as before.

```eligian
action show(ms) [ selectElement("#a") animate({ opacity: 1 }, ms) ]
// at 1s..2s show(5000)                                        longer than this event (1s)
// at 1s..2s show(-5)                                          less than 0
// at 1s..2s [ wait(600) selectElement("#a") animate({ opacity: 1 }, 600) ] [ ]    1.2s in an event of 1s
// on click "#a" seek 99s                                      the timeline ends at 3s
// selectElement("#a") getFormData()                           #a is a <div>
```

And this, which is an error now, works: `show(500ms)` and `show(@beat)`.

## 2. What there is now

Tried with small programs, `eligian check` and `eligian smoke`:

| Mistake | `check` | When it plays |
|---|---|---|
| `at 1s..2s show(5000)` | nothing | goes on after the event |
| `show(-5)`, `animate(…, -100)` | nothing | no error |
| `wait(99999)` in an event of 1 second | nothing | holds up the rest of the block |
| `tween({ opacity: 0, duration: 500 })` in an event of 1 second | nothing | cut off: the engine takes the tween away when its event ends |
| `on click "#a" seek 99s`, the timeline ends at 3s | nothing | the engine ignores it |
| `navigate "two" at 50s`, that timeline ends at 5s | nothing | not tried |
| `getFormData()` or `validateForm(…)` on a `<div>` | nothing | throws |
| `setFormValue("x")` on a `<p>` | nothing | no error |
| `validateForm({ nme: … })`, a field the form does not have | nothing | the rule does nothing |
| `$operationdata.formData.nme` | nothing | no value |
| `setStyle({ opacity: 7, colr: "red" })` | nothing about the values | no error |
| `getTextContent()` of an element that only the CSS names | warning `selector_not_in_layout`; off in the editor | throws |
| `animate` or `addClass` on such an element | the same warning | no error |
| `show(2s)`, `show(@beat)` | errors `time_value_placement`, `time_constant_misuse` | |

- **G1.** `Type` (`typing/types.ts`) has values, fields and items, but no limits and no unit, and nothing in it can refer to a place.
- **G2.** The metadata of Eligius says `number`. It has no minimum, maximum, unit or kind of element, for none of the 87 operations.
- **G3.** Dependent types exist, by hand, for one case each: `outsideTimeline` (`compiler/transformers/route-times.ts`) for marks, notes and routes, the checks of events, staggers, sequences and labels in the timeline validator, and the selectors against the CSS and the layout. `seek` and `navigate … at` were left out of them.
- **G4.** An `if` that looks at a value turns a check off (`ParameterUse.depends`), because nobody can work out what the condition means for it.
- **G5.** The layout is read for ids, classes, scrolling and route names (`html/layout-elements.ts`), not for what kind of element something is.
- **G6.** Times are seconds, `animate` and `wait` take milliseconds, and `tween` takes seconds. Nothing in the language tells them apart.

## 3. Decisions

| # | Question | Decision | Status |
|---|---|---|---|
| D1 | How much may a type depend on? | Full conditions, also between several values (`delay + duration` within the event), decided by a solver | User, 2027-01-02 |
| D2 | New syntax for types? | None. Conditions are only inferred; the hover and the messages show them | User, 2027-01-02 |
| D3 | Which solver? | A small one of our own: sums, comparisons, and / or / not, and fixed lists of values. No dependency, and it runs in the editor, the CLI and the playground. Z3 (41 MB, about 230 MB of memory, 6 ms for each question) is only what it is compared with in phase 1 | User, 2027-01-02 |
| D4 | When is there a finding? | When a value that is written in the program goes wrong, also if that is on one of several ways. A value that is unknown until it plays is silent | User, 2027-01-02 |
| D5 | Which facts does the solver get? | The places (length of timeline, event, list) and the conditions of every `if` around the value. Inside `if (ms > 0)`, `ms` is above 0 | User, 2027-01-02 |
| D6 | Error or warning? | As in spec 070: an error when the engine throws or does nothing (`seek` past the end), otherwise a warning | User, 2027-01-02 |
| D7 | An animation that is longer than its event? | A warning, which `// eligian-ignore` can silence | User, 2027-01-02 |
| D8 | Where is the message? | At the value in the call, with the numbers that make it wrong and the operation that needs it: `5000 ms is longer than this event (1s); 'animate' in 'show' uses it as its duration` | User, 2027-01-02 |
| D9 | Seconds and milliseconds? | The unit is part of the type, and `500ms`, `2s` and `@beat` work as a value wherever a time is asked for: the compiler writes the number that the operation takes. A plain number keeps its meaning | User, 2027-01-02 |
| D10 | When? | Spec 070 is released first. This gets a branch and a release of its own | User, 2027-01-02 |
| D11 | What else may a type depend on? | The kind of element, whether the element exists, the fields of a form in the layout, and the values of CSS properties | User, 2027-01-02 |
| D12 | Where do limits, units and kinds of element come from? | The metadata of Eligius, with a release (4.17.0). Until then the branch uses a local copy | User, 2027-01-02 |
| D13 | The checks that exist? | Rebuilt as conditions, with the same codes, severities and messages. The code that did it by hand goes | User, 2027-01-02 |
| D14 | One parameter for operations with different units? | `show(2s)` is then an error that names both operations: one number cannot be 2000 and 2. See Q1 | User, 2027-01-02 |
| D15 | An element that is not in the layout and that nothing creates? | A warning, on by default everywhere. Silent when a host module, or HTML that is put in the page, can have created it. The setting `selectorNotInLayout` goes. See Q2 | User, 2027-01-02 |
| D16 | The editor? | Hover, completion, quick fixes, and the timeline view shows how far an animation goes on after its event | User, 2027-01-02 |
| D17 | Turning it off? | What is new and a warning goes with `eligian.validation.types` and `--no-types`; errors stay on. A rebuilt check stays as it is now | Proposed |
| D18 | A time where no time is asked for, as in `log(2s)`? | Stays the error that it is now | Proposed |
| D19 | The values of CSS properties? | Always a warning, as in the stylesheets | Proposed |
| D20 | How long may it take? | A check of the tour, and a check after one keystroke, at most 10% longer than before this spec | Proposed |

### How a condition is decided

A use asks for a condition, such as `0 <= value and started + value <= event.length`. `started` is the time that the steps before it take, because `wait` and `animate` hold up the next operation. The facts are what is known at that place: `event.length = 1000`, and the conditions of each `if` on the way. For every written value that can arrive there, the solver gets the facts, the value and the condition:

- They can be true together: silent. A length that is not known leaves room, so it never gives a finding.
- They cannot: a finding. First the facts alone are tried, because a place that is never reached has no mistakes.
- The solver does not know, or there are too many ways: silent.

So D4 needs no rules of its own. A parameter keeps its condition until a call gives it a value and a place, also through nested actions and libraries, as the types of spec 070 do now.

## 4. Phases

Each phase ends with the examples clean, with a recording of all findings over the `.eligian` files of the repository compared with the one before, and with the time of D20 measured.

### Phase 1: the solver (done 2027-01-02)

1. `typing/conditions.ts`: conditions as plain values, and a pure function that answers *possible*, *impossible* or *unknown*. Exact numbers, no floating point: `0.1 + 0.2` is 0.3.
2. A limit on the number of ways, and what it does to the time.
3. Compared with Z3 on thousands of random conditions. That runs by hand: Z3 does not become a dependency.
4. What the engine does with a value outside its limits, for each number of each operation: negative and very large durations, `substringText` past the end, `calc` by 0. This extends the table of `engine-failures.ts` and its spec, and decides error or warning (D6).

Exit: no answer that contradicts Z3, and the table of step 4.

**Outcome.** `typing/conditions.ts` and `typing/fractions.ts`, about 400 lines together. No check uses them yet, so nothing changes for users.

- It takes away one name after the other (Fourier–Motzkin), and follows each way of an *or* apart. What cannot be worked out (a product of two names) is `unknown`, unless the rest is impossible already.
- Compared with Z3 on 15,000 random conditions (`phase-1/compare-with-z3.ts`): no wrong answer. With the limits below it gave up on 10 of 9,000. It takes less than 0.1 ms on average, where Z3 takes about 7 ms.
- It gives up after 100 ways or 100 limits. With 500 and 300 the worst case that was tried took 280 ms, now 15 ms; one random condition took 130 ms. Phase 2 measures it on real programs.
- It uses BigInt, and esbuild warns about that for the target ES2017 of the language and the extension bundle. Phase 2 raises both to ES2020.
- The names are real numbers. That a position in a list is a whole number is not used, so a mistake that depends on it is not found.
- The limits of numbers are in `engine-failures.ts` (`NUMBER_LIMITS`), and `engine-failures.spec.ts` runs the engine against them. Scrolling and long waits were tried in Chromium.

| Outside its limits | What happens |
|---|---|
| `animate` or `wait` with a time below 0 | over at once |
| `wait` longer than 2,147,483,647 ms (24.8 days) | over at once, in a browser too |
| `substringText` with a position below 0 | taken as 0; an `end` before the `start` swaps the two |
| `splitString` with a limit below 0 | no limit |
| `scrollToPosition` with `y` below 0 | the top. `x` below 0 is right on a page from right to left |
| `validateForm` with `minLength` below 0, or `maxLength` 0 | the rule does nothing |
| `compareDate` with a number that is no date | throws |
| `step` and `pageStep` of `ScrubberController`, `maxPixelRatio` of `CanvasController`, 0 or below | throws |
| `tween` with a `duration`, `delay` or `repeatDelay` below 0 | throws, and is an error in Eligian already |
| `calc` divided by 0 | `Infinity` or `NaN`, which the next operation gets |

### Phase 2: places, and the checks that exist (G3, G4) (done 2027-01-02)

1. The facts of a place: the length of a timeline (also of a media file, with its margin of 0.1 s), an event, an item of a `sequence` or `stagger`, and a list that is written in the program. An open range, an `on leave` and the verb of an interaction have no event length.
2. The conditions of the `if`s around a value, in the action and in the actions that it calls.
3. Rebuilt with the same codes (D13): `event-starts-after-timeline`, `event-ends-after-timeline`, `event-start-negative`, `event-end-not-after-start`, `event-duration-not-positive`, `mark-`, `note-` and `route-time-out-of-range`, the durations of `stagger`, `sequence`, `timeline` and `step`, and labels that come later.
4. New: `seek` and `navigate … at` outside the timeline.

Exit: the recording is the same, apart from step 4. `outsideTimeline` is gone.

What came out:

- The places are in `typing/places.ts`, the conditions of the `if`s in `typing/branch-conditions.ts`. `ParameterUse.depends` became `when`, a condition on the parameters of the action; each call fills in its values.
- The recording of every program in the repository (600 findings) is the same, and nothing in it had a wrong `seek`.
- By D6, `seek` is an error and `navigate … at` a warning. Tried on the engine: `seek(99)` and `seek(-1)` leave the position alone, `switchTimeline(uri, 50)` goes to the end and `-1` to the start. Both have the code `position-out-of-range`.
- In an action, a `seek` is about the timeline that plays then, so it has to be wrong in all timelines of the program.
- A condition on a value that is only known while playing (`if ($globaldata.compact)`) leaves both ways open, so a wrong value inside it is a finding (D4). A condition on a field of a loop item says nothing certain, because each item can be another one.
- Labels that come later are still found by their order in the file. That is about a name, not about a value, and a condition would only hide the comparison.
- The facts of an event, an item and a list wait for phase 4, the first that asks for them: a fact that nothing uses is dead code.
- `eligian check` on the tour: 2.03 s, before and after.

### Phase 3: what Eligius describes (G2) (done 2027-01-02)

1. In Eligius: the unit, the minimum and maximum of a number, and the kind of element that an operation or a controller needs, for all operations and controllers.
2. The metadata is checked against the engine, so that it cannot say something that is not so.
3. In Eligian: the registry carries it, and `generate-registry.ts` writes it.

**A release of Eligius (4.17.0)**, made by the user. Phases 4 to 7 do not wait for it (D12).

Exit: every parameter that is a number has a unit, limits, or a note that it has none.

What came out:

- In Eligius (branch `dependent-types`, 4.17.0): `number` (`unit`, `minimum`, `maximum`, `above`, and `otherwise`: `throws`, `nothing` or `another value`) and `element` (`selector`, `otherwise`). They are tags in the source, such as `@unit=seconds`. The metadata cannot be made when a number has no unit, or a limit says nothing about what happens outside it.
- `engine-agrees.spec.ts` in Eligius runs the operations and controllers with a number outside every limit, and with every HTML element for each kind of element. It fails when a limit or a kind has no trial.
- Ten need a certain element: `getFormData`, `validateForm` (a form), `setFormValue`, `toggleFormElement`, `setFocus`, `setElementContent`, `setElementText`, `getTextContent` (one that can have content), `ScrubberController` (a slider), `LanguageController` (one with buttons).
- In Eligian a number has its meaning in its type (`Type`, `number`), as a text has its kind. So it goes through fields, lists and parameters by itself. The table `NUMBER_LIMITS` of phase 1 is gone: Eligius has it now.
- Until 4.17.0 is released, CI fails on this branch: it installs 4.16.0, which does not have the new metadata.

### Phase 4: durations and units (G1, G6) (done 2027-01-02)

1. Conditions on the numbers of operations, and through the parameters of actions, with the message of D8.
2. The time that the steps of a block take together. After an `if` the shortest way counts; the steps of a `for` only when the length of its list is known.
3. `500ms`, `2s` and `@beat` as values (D9). The grammar reads them already, so it is the validators and the compiler that change. `LANGUAGE_SPEC.md`, the formatter and the docs follow.
4. Relations between settings, such as `delay` and `duration` of a `tween`, which is cut off at the end of its event.

Exit: the first three mistakes of the success criterion, and the two calls that should work.

What came out:

- `typing/durations.ts` follows each event from its first step, into the actions that it calls and with what it gives them. `typing/time-values.ts` says which unit a place asks for; the validators and the compiler both ask it, so they agree.
- New codes: `longer-than-event` (a warning) and `parameter-two-units` (an error). Limits are `parameter_type`.
- **The count for D7: none** in the examples and the reference solutions. Fourteen in the programs of our own tests, which all do wait for too long: thirteen on purpose, and one in an old demo. So the decision stands.
- At most one finding per event: the first step that goes on for too long. What comes after it is late because of it.
- `repeat`, `stagger` and `keyframes` of a `tween` are not counted.
- A `tween` only works in the event itself, so `parameter-two-units` needs a host operation or a controller that counts in seconds to be more than a second message about the same mistake.

### Phase 5: elements (G5) (done 2027-01-02)

1. The elements of the layout with their kind, attributes and form fields. A selector gets the type of everything that it matches; when that is more than one kind, all of them have to be wrong for a finding.
2. What a program creates: `createElement`, HTML in `setElementContent`, HTML imports, host modules, controllers. The last three make the check silent only for what they can have created.
3. The kind of element of operations and controllers, also through `target`, `with`, parameters and libraries.
4. Whether the element exists (D15).
5. The fields of a form: `validateForm`, and the fields of `$operationdata.formData`.

Exit: the last mistake of the success criterion, and no finding in the examples for an element that is created while playing.

What came out:

- `typing/element-kinds.ts` follows each event and action with the selector that was used last; `html/page-elements.ts` says what that can match in the layout. New code: `element-kind`, an error, because Eligius throws or does nothing for every element that it names.
- **What a program creates is known by its texts**, not by following `createElement` and the others one by one: a name that a string, a JSON or HTML file or a host module mentions, whole or in part (`"row-" + i`), keeps the check silent. That covers controllers and host modules in the same way.
- `selector_not_in_layout` has no setting any more (D15) and includes classes. The option of the CLI and the argument of `eligian_check` are accepted for one more version, do nothing, and say so (Q2, as proposed).
- **Nothing new in the examples and the reference solutions.** Two examples in our docs for agents were wrong: a `LanguageController` on an element without buttons, and a `ScrubberController` on a button.
- The values of form fields have no type: a visitor can write a number, which `calc` takes. Only the names count.

### Phase 6: values of CSS properties (done 2027-01-02)

1. The objects of `setStyle`, `animate` and `tween` with css-tree, which already checks the stylesheets. GSAP and jQuery have names of their own (`x`, `+=20`, `toggle`), which are allowed there.
2. A number without a unit, as in `width: 5`: what jQuery makes of it decides.
3. css-tree stays in the bundle where it is now; the validators do not load it.

Exit: `colr` and `opacity: 7` are found, and the examples stay clean.

What came out:

- `typing/style-values.ts` collects what a program writes in those objects, through actions and libraries; `css/style-check.ts` is part of the program check `css`, so the codes are those of the stylesheets and `--no-css` turns them off, not `--no-types` (D17).
- jQuery 4 only makes pixels of a number for widths, heights, margins, paddings, borders and positions. `setStyle({ fontSize: 20 })` does nothing, and is found. `animate` and `tween` keep the unit that the element has, so a number is right there.
- `animate` also takes the numbers of an element (`scrollTop`, `volume`), so an unknown name is only reported when it looks like a CSS property.
- Nothing new in the examples and the reference solutions.
- Not done: `animate({ color: "red" })`, which is right CSS, but jQuery cannot animate a color.

### Phase 7: the editor (done 2027-01-02)

1. Hover: `ms: milliseconds, 0 to 1000 in this event`, and `#a: <div>`.
2. Completion: the elements that fit the operation first, and the fields of the form.
3. Quick fixes: make the event longer, make the number fit, and `500` in a `tween` becomes `500ms`.
4. The timeline view draws what goes on after the end of an event. A drag keeps working as it does (spec 064).

Exit: each of the four in a spec. Trying them in a real VS Code is for the user.

What came out:

- `typing/durations.ts` answers all of it: `roomFor` a time (hover, and the shorter time), `neededSeconds` of an event (the longer event) and `busySeconds` (the timeline view). The specs: `typing/__tests__/times-and-elements-in-the-editor.spec.ts`, `lsp/__tests__/timeline-gantt.spec.ts` and `media/__tests__/timeline-view.spec.ts` of the extension.
- The longer event is the edit that a drag of its end makes, so `at 1s..@beat` becomes `@beat + 0.5s`, and a time keeps its unit. It gives room to every step of the event, not only to the first that is too long.
- The room for a time counts the steps before it. There is no answer for one that counts more than once in an event (in a `for`, or a parameter that is used twice).
- The line after a bar lies in the gap under its lane, so nothing moves for it. The view gets how long the steps take, not where they end, so a drag shows the line that is there afterwards.
- A `tween` ends with its event, so it has no line, but it has the quick fixes.
- The CSS findings come back from the editor without their data, so their quick fix reads the suggestion in the message.

### Phase 8: the docs and the release (docs done 2027-01-02, the release is the user's)

1. Pages for the new codes, and the pages and patterns for agents that still say that durations are plain numbers.
2. `typing/README.md` gets the conditions and the solver.
3. The changelog starts with what can fail now. The CLI, the extension and the playground go out.

Exit: the success criterion.

What came out:

- All five mistakes of the success criterion give a finding at the value, and `show(500ms)` and `show(@beat)` work. `show(-5)` is a warning: jQuery makes 0 of it, so the engine does not fail (D6).
- The pages of the codes were written in the phases that made them. What was left: the pages about timelines and timing still called durations plain numbers, and `unknown-field` said nothing of forms.
- **Before the release:** Eligius 4.17.0 has to be on npm. Then its version goes into the `package.json` files, the lockfile and the recording of the website's engine page, and the CLI and the extension get their new versions.

## 5. Open questions

- **Q1.** (Answered by phase 1.) D14 needs code: besides `tween`, the `step` and `pageStep` of `ScrubberController` are seconds, and a controller can be added in an action.
- **Q2.** When the setting goes, what happens with the option `--selector-not-in-layout` and with `selectorNotInLayout` of the MCP tools? `eligian check` and the MCP server have had it on (`ids`) all along; only the editor has it off. Proposed: they stay for one version, do nothing, and say so.

## 6. Risks

- **Wrong findings.** They are worse than missing ones. An error in the solver gives wrong findings everywhere at once, hence the comparison with Z3, and silence when it does not know.
- **Animations that go on after their event on purpose.** D7 makes each of them a warning. Phase 4 counts them in the examples and the reference solutions; if most are fine as they are, the decision comes back to the user.
- **Messages that nobody understands.** A condition over several values is hard to read. A message names the values and the place, never the condition.
- **Too many ways.** Nested `if`s multiply. The limit of phase 1 stops that, at the price of a mistake that is not found.
- **Rebuilding what works.** Twenty checks change inside and may not change outside. The recording is made before phase 2 begins.
- **The layout is not the page.** What a host module or a controller does to the page is unknown. When in doubt, phase 5 is silent.

## 7. Size

Phases 2, 4 and 5 are large, phases 1, 3 and 7 medium, and phases 6 and 8 small. Only phase 3 needs something from the user in between: the release of Eligius.
