# Changelog

All notable changes to Eligian: the DSL, its compiler, the CLI and the VS Code extension.

The VS Code extension is on the Visual Studio Marketplace as `rolandzwaga.eligian`, the CLI on npm as `eligian`. The MCP server (`eligian mcp`) is part of the CLI and has its version, so its changes are in the CLI sections. Newest first: a release section names its versions and date; the sections before the first release are grouped by period and were put together from the git history (2025-10-14 to 2026-11-01). Numbers like (#38) are the pull requests merged into `main`, and the spec numbers refer to `specs/<NNN>-*/`.

## Unreleased

Uses Eligius 4.18.0 (was 4.17.0).

`eligian check` and VS Code find much more of what goes wrong while a presentation plays, before you play it.

### Can fail now on code that passed before

Everything below is described under *Added* and *Changed*. What is an error stops a compile:

- a value that Eligius refuses or does nothing with (`refused-value`, `operation-data-type`), and arithmetic with what is no number (`runtime_operator_operand`);
- global data and `$scope.variables` that nothing sets (`global-data-not-set`, `variable-not-set`);
- a selector that nothing matches (`selector_not_in_layout`), when nothing in the program puts elements in the page;
- an element that an earlier step removed (`element-gone`), and a controller that nothing adds (`controller-not-added`);
- an event that does not exist and that the host module does not name (`unknown_event_name`), and a language that the program does not have (`unknown-language`);
- an event action with the name of an action.

When a page of your own sets the data or adds the element, and Eligian cannot see that, a comment with the reason keeps the program as it is: `// eligian-ignore global-data-not-set -- the page sets it`. It works for `selector_not_in_layout`, `global-data-not-set`, `variable-not-set`, `element-gone` and `controller-not-added`.

The other new findings are warnings, which fail a check with `--max-warnings 0` or `--warnings-as-errors`: events that nothing hears or sends, conditions that are always the same, HTML, translations, names in CSS. `eligian smoke` has new warnings too. The hints are information and never fail.

### Added

- **Expressions with values that are only known while playing.** Arithmetic (`+ - * / % **`), comparisons, `&&`, `||` and `!` work with parameters, variables, loop values and `$globaldata` now, in the arguments of operations and actions, in a `const` of an action, in a `with` and in an `if`:

  ```eligian
  setData({ "$globaldata.points": $globaldata.points + 1 })
  show(@@loopIndex + 1, !visible)
  setElementText($globaldata.name || "nobody")
  if (n * 2 > limit) { addClass("halfway") }
  ```

  Before, you needed `calc` and `$operationdata.calculationResult`, and a comparison only worked in an `if`. Texts can be joined in a condition too (`if ("#" + id == selected)`).
- Arithmetic with what is certainly no number (`label * 2` with `label: string`) is an error (`runtime_operator_operand`), and an argument that the action calculates with is checked as a number, a warning.
- **Values that the engine refuses are found before you play** (`refused-value`): `math([1], "rond")`, an empty selector, a date that is none, `onclick` or `href: "javascript:…"` in `setElementAttributes`, an easing that jQuery does not have, `animate({ color: "red" })` and every other value that `animate` cannot count, `loadJson` of a file that is no JSON, a `MutationObserverController` that observes nothing, an element moved into itself. Also through constants, fields and actions, and in what an earlier operation left: `setOperationData({ arrayData: "abc" }) sortArray()` is `operation-data-type`. `null` where the engine needs a value is `parameter_type`.
- **Global data that nothing sets** is an error (`global-data-not-set`), with *Did you mean*, also when a library action reads it. So is a `$scope.variables.<name>` that nothing sets (`variable-not-set`). Global data that is certainly set later than it is read is a warning. A name that the code of the host module has is never reported.
- Global data has a type now, from everything that sets it: a wrong field (`$globaldata.user.nme`), a wrong argument and arithmetic with a text are found, and the editor completes `$globaldata.` and its fields.
- A key of `loadFromStorage` that looks like one that the program saves (`storage-key-not-saved`), a field of `$operationdata.queryParams` that looks like a default of `getQueryParams`, names in `setGlobalData([…])`, `clearOperationData([…])` and `removePropertiesFromOperationData([…])` that nothing sets, and the values that a raw `startAction({ … })` gives the action before it.
- **Both sides of an event are compared.** A `broadcastEvent` that nothing listens to (`event-not-heard`) and an `on event` whose topic nothing broadcasts (`event-not-sent`) are warnings, and so are fewer arguments than the handler has parameters, and arguments of the wrong type. What the engine does with an event is checked too: `broadcastEvent(["x"], "timeline-seek-request")`, a timeline that does not exist in `request-timeline-uri`, a language that the program does not have in `language-change` (`unknown-language`), also through the parameters of an action.
- **Whole selectors are compared with the layout**: `#a > #b`, `span.card`, `table`, `[data-x]`, `li:nth-child(5)`, `li:eq(3)`, and `selectElement(".card", true)` inside what is selected. What the program itself adds, sets, moves or removes is left out of the comparison.
- **Selectors and class names that are put together** (`"#card-" + n`) are checked with each value that they get, from a call, a loop or a `stagger` list. When the value is not known, the start has to fit: nothing starts with `card-` is a warning.
- **What happened earlier in the block counts.** Selecting an element after `removeElement()`, or what was in an element after `clearElement()`, is an error (`element-gone`); changing a removed element is a warning. A `$operationdata` value that is only set in an `if`, or in a loop that may not run, is a warning when it is read after it, outside an `if`.
- `controller-not-added`: a controller that is read or removed and that nothing adds. `controller-added-twice`: the same controller with the same settings twice on one element.
- The results of `findInArray`, `filterArray`, `sortArray` and `getAttributesFromElement` have fields now, a field to search or sort by has to be in the items, and an attribute that no selected element has is found. `$operationdata.selectedElement.offsetWidth` is an `unknown-field`: it is a list of elements.
- **Conditions that say nothing** are warnings: one that is always or never true (`condition-always-same`: `n > 5 && n < 3`, an `else if` that repeats an earlier one), and a comparison of two values that are never equal (`comparison-never-equal`: a text with a number, `!v == 3`, an option that the `<select>` does not have, `show("bgi")` where the action only knows `"big"`). The fields of a form are texts, and those of a `<select>`, a checkbox and radio buttons are their values.
- `setFormValue` with a value that the field does not take, and dividing by 0, also through a parameter (`refused-value`, `invalid_constant_expression`).
- `unreachable-operation` (after a `break` or `continue`), `empty-list` (a `for` or `stagger` over nothing) and `parameter-two-types` (a list in one place of the action, a number in another).
- **HTML is checked** (`html-invalid`, `html-duplicate-id`, `html-script`; `--no-html`, setting `eligian.validation.html`): the layout, the HTML imports and the texts of `setElementContent`. A tag that is not closed or closed in the wrong order, `<div/>`, a `<div>` in a `<p>`, an element that cannot be in its parent (also in the selected one), an id that the layout has already, and a script.
- **`eligian smoke` says what does nothing**: it warns of a `selectElement` that matches no element at that moment (`smoke-selector-miss`; it was only in `--strict`, where it is an error), of global data that nothing has set yet (`smoke-no-value`), of a calculation that gives no number (`smoke-not-a-number`) and of a broadcast that nobody listens to (`smoke-event-not-heard`). Each has its exact place, and the place of the call when it is in an action. `eligian_verify` leaves out what its check said already.
- **Attributes, targets and ids** (`html-attribute`, `html-target-missing`): a mistyped name (`tilte`, `aria-hiden`), a value or role that ARIA does not have, `disabled="false"`, and a `for`, `aria-labelledby` or `href="#part"` that points to nothing. In `setElementAttributes`, `createElement` and `LabelController` it is `refused-value`.
- **Names in CSS that nothing has**: `var(--nope)` without a fallback, a custom property that a program sets and nothing reads (`css-unknown-variable`), an animation without `@keyframes` (`css-unknown-animation`), a transition of a property that does not exist, and `animateWithClass` with a class without an animation (`css-class-without-animation`).
- `event-not-from-element`: an event that the element never gets (`submit` on a button, `ended` on a `<div>`). `interactions-conflict`: two interactions on one click of which the second undoes the first. `captions-missing`: a `CaptionsToggleController` in a program without captions.
- **Translations are compared**: a key that one of the languages lacks, or a language without any text (`translation-missing`), and placeholders that differ between languages, or that a `PositionTextController` does not fill in (`translation-placeholders`).
- **The small languages in a text** (`refused-value`): `formatDate("dd-mm-yyyy")`, the modifier of `getElementDimensions`, an invalid `pattern` and a `minLength` above `maxLength` in `validateForm`, a regular expression for `replaceString` and `replaceText` (which search for a text), a `PositionTextController` format without a placeholder, and tags in `setElementText`, `createElement` and `announceToScreenReader`.
- **Hints**, which are information and never make a check fail (`--no-hints`, setting `eligian.validation.hints`): `wait(2)` and `animate({ … }, 2)`, which are milliseconds (`milliseconds-expected`, with a quick fix to `2s`), an element that is selected for nothing (`selected-twice`), an event or action without operations (`does-nothing`), the same interaction twice (`interaction-twice`), a result that nothing uses (`result-not-used`), and events that overlap of which the first takes away the class that the other still needs (`class-removed-early`).
- **What a comment silences is no longer out of sight.** The summary of `eligian check` counts it (`2 silenced`), `--format json` lists it with its reason, and so do `eligian_check` and `eligian_verify` of the MCP server.
- The MCP server tells agents to correct the cause of an error or warning, and that silencing it or turning off a check is no way to solve it. The new docs page `findings` says how to read one, and when a comment is right.

### Changed

- `selector_not_in_layout` is an error when nothing in the program puts elements in the page (was always a warning). `selectElement("body")` is one too: the engine only looks inside the container.
- `unknown_event_name` reads the host module: silent when its code has the name, and an error when it does not (was always a warning in a program with `extensions`).
- An `// eligian-ignore` for an error is a warning that says why it does not work (`ignore-invalid`). It was without effect, and said nothing.
- **What only Eligius' lint found is checked in the program itself now**, at the exact place, in VS Code while you type, and also in a program with other errors:
  - `unknown-requested-action`: a raw `requestAction("nope")`.
  - `unknown-message`: a raw `sendMessage` with a name that is no message, and an `on event "message"` whose topic is none. Its arguments are checked as those of `send` are.
  - `unknown-template`: a text such as `"template:nope"`, which the engine reads as the name of a template.
  - `forbidden-property`: `$scope.constructor.x`, and the same with `__proto__` and `prototype`.
  - `invalid-condition`: a raw `when("…")` whose text is no condition, by Eligius' own parser. What it reads from `$operationdata` is checked too, as in an `if`.
  - `breakForEach()` and `continueForEach()` outside a loop, `runChoreography` with a wrong name in a constant, and a `tween` without a `duration` in an open event have the code of their normal form.
- **An event action with the name of an action** is an error (`event_action_name_conflict`, was a warning): the engine refuses it.
- The lint still runs on what the compiler makes, for what only shows there. The code `runtime_negation_outside_condition` is gone. `eligius-W352` is gone: it is `unknown-message`. An `// eligian-ignore` with that code has to go.

### Fixed

- The actions `slideInLeft`, `slideInRight`, `slideOut`, `scaleIn` and `rotate` of the example library did nothing: `animate` does not know `transform`.
- `setElementText` takes a number or a boolean without a message, as the engine does.
- A text with both kinds of quotes in the condition of an `if` was refused.
- The `template` of `createElement` in `setElementContent` gave a wrong `parameter_type` warning.
- `eligian smoke` reported an error of one program for the next ones too, when an animation of jQuery failed.
- **An `if` with an apostrophe in a text** (`label == "it's" && expression == "a"`) compared a parameter with the name `expression` wrongly after that text.

## CLI 1.20.0 and extension 1.16.0 (2027-01-02)

Uses Eligius 4.17.0 (was 4.16.0).

### Can fail now on code that passed before

- **A `seek` outside the timeline is an error** (`position-out-of-range`), because Eligius ignores it. `navigate … at` a time that the other timeline does not have is a warning: it goes to the start or the end. Also in a library, at the import.
- **An `if` no longer turns off the check of a value.** `if (mode != "none") { setElementContent(text, mode) }` still takes `"none"`, but `"apend"` is an error now, also through the actions that it calls.
- **A step that is longer than its event** is a warning (`longer-than-event`): `at 0s..1s show(5000)` when `show` animates for that long, or a `wait` and an `animate` that take longer together. What goes on after its event on purpose gets `// eligian-ignore longer-than-event`.
- **A number outside its limits** is checked for every operation and controller, also as a sum (`2 - 5`) and through actions: an error when the engine throws or does nothing with it, otherwise a warning.
- **A parameter that is milliseconds for one operation and seconds for another** is an error (`parameter-two-units`).
- **An element that an operation or controller cannot work with** is an error (`element-kind`): `selectElement("#panel") getFormData()` when `#panel` is a `<div>` in your layout, also through `target`, `with` and actions.
- **A selector that nothing matches** is always a warning now (`selector_not_in_layout`), in VS Code too, and for classes as well as ids. What the program creates itself is left alone. The setting `eligian.validation.selectorNotInLayout` is gone; `--selector-not-in-layout`, and `selectorNotInLayout` of `eligian_check`, do nothing any more and go away in a later version. `--no-types` turns it off.
- **A field that the form does not have** is a warning (`unknown-field`), in the rules of `validateForm` and after `$operationdata.formData`.
- **The CSS in `setStyle`, `animate` and `tween`** is checked as that of your stylesheets is, also through actions: `setStyle({ colr: "red" })` is `css-unknown-property`, and `opacity: 7` or `setStyle({ fontSize: 20 })`, which jQuery sets without a unit, is `css-invalid-value`. Warnings, which `--no-css` turns off.

### Added

- **Times with a unit as values**: `show(500ms)`, `wait(@beat / 2)` and `tween(null, { x: 5, duration: 500ms })`. The compiler converts them to what the operation counts in. Where no time is asked for, as in `log(2s)`, they stay an error.
- **In VS Code**:
  - Hover on a number in a call shows its unit and what fits: `ms: milliseconds, 0 to 1000 in this event`. Hover on an id or class shows its elements in your layout: `#a: <div>`.
  - Completion of a selector puts the elements that the operation can work with first, and the rules of `validateForm` get the fields of the form.
  - Quick fixes make a step shorter or its event longer, put a number inside its limits, turn `500` in a `tween` into `500ms`, and correct the CSS of `setStyle`, `animate` and `tween`.
  - The timeline view draws a line after a bar for what goes on after the end of its event.

### Fixed

- `eligian render`, `look` and `a11y` on a slow computer: an animation at the start of the presentation, or one that began while something was loading, could be over before the first picture.

## CLI 1.19.0 and extension 1.15.0 (2027-01-02)

Uses Eligius 4.16.0 (was 4.15.0).

### Can fail now on code that passed before

- **A call of an action is checked against what the action does with each value**, also without annotations, and also through the actions that it calls: `place("x", "apend")` is an error when `place` hands it to `setElementContent`. It is an error when the operation throws or does nothing with the value, and otherwise a warning, which `--max-warnings 0` turns into a failure. `--no-types` and the setting `eligian.validation.types` turn the warnings off, errors stay.
- **Fields that are not there** are a warning (`unknown-field`): `@@card.titel`, `$operationdata.dimensions.widht`, and a field that is missing, wrong or too many in an object that a call writes (`parameter_type`).
- **A name in `$operationdata` that nothing set** is a warning at that name (`operation-data-not-set`), and an operation in a place where it does not work is an error (`operation-place`), also in a library.
- **`extensions` is compared with the module**: a declaration that contradicts the types of the module, or that the module does not export, is a warning (`host-module-mismatch`) with a quick fix.
- **These codes of Eligius' lint are gone**, because the checks above find the same at the exact place: `eligius-E111`, `E160`, `E161`, `E340`, `E342`, `W110`, `W151` and `W160`. An `// eligian-ignore` with one of them needs the new code.

### Added

- **More types for parameters**: lists of values (`"append" | "prepend"`), lists of items (`string[]`) and objects with fields (`{ title: string, year?: number }`). They stay optional: types are inferred.
- **What a host operation returns** can be declared: `operation track(kind: "a" | "b"): { sent: boolean }`. What you leave out comes from the types of the TypeScript module. For this the CLI brings TypeScript as an optional dependency (about 36 MB); VS Code uses the one of the `eligian` in your project.
- **The fields of a file that `loadJson` reads** are known, for a local file. In VS Code a change of the file checks the programs that read it again.
- **In the editor**: hover shows the type of a parameter, a constant, a loop item and a field; completion offers the fields of a value, and the values and fields that a call takes, for your own actions too; *Add type* writes what an action uses a parameter for; and the same type is shown after a parameter that has none (setting `eligian.inlayHints.parameterTypes`).
- **The settings of `tween`, `validateForm` and others** are checked field by field, as are the values that `saveToStorage`, `httpPost` and `filterValue` take. Those accept a text or a number as well now.

### Changed

- **`eligian check` is faster**: 2.1 s for the tour, where it was 2.6 s.

## CLI 1.18.0 and extension 1.14.0 (2027-01-01)

### Added

- **Delete and rename a key in the Locale Editor**, with two buttons next to the selected key. It first says which programs use the key.
- **`eligian check` reports what nothing uses**: imports, actions, constants, parameters, event labels, declarations of a host module and translations, over the whole folder that you check. They are warnings, so **a build with `--max-warnings 0` can fail now on code that passed before**: remove what it names, keep one with `// eligian-ignore unused-action -- <reason>` on the line above, or turn them all off with `--no-unused`. An action of a library that no program in the folder uses is only a hint. `--only unused` shows nothing else.
- **In VS Code it fades out**, with a quick fix that removes it (setting `eligian.validation.unused`). The playground lists it too, and agents get it from `eligian_check` and `eligian_verify`.
- **VS Code shows the review** that `eligian check` already had: classes and controllers that nothing removes, changes that a seek does not undo, and pictures, films and captions that do not exist (setting `eligian.validation.review`).
- **The playground lists every error and warning**, also those about stylesheets, accessibility, Eligius' lint and the review. It showed only the errors of the language and what nothing uses.
- **Pictures, stylesheets and other files that no program uses** are a warning (`unused-file`) when you check a directory. A file that any other text in the folder names, such as the README, counts as used.
- **What is written twice**: three or more operations in a row that are also somewhere else, where only values differ, with the other places and the values that would be parameters (`repeated-operations`). This is information: it never fails a check. `--no-duplicates` and the setting `eligian.validation.duplicates` turn it off.
- **Actions in the wrong place**, also information: the same action in two programs (`same-action`), and an action of a shared library that one program uses (`action-for-one-program`). `--no-structure` and the setting `eligian.validation.structure` turn it off.
- **Actions that are too big**, also information: more than 25 operations, more than 5 parameters, or nested more than 3 deep (`large-action`). `--no-complexity` and the setting `eligian.validation.complexity` turn it off.
- **`eligian project`** shows which program uses which library, action and file, and the biggest actions and timelines; `eligian project --touches fadeIn` shows what a change of that action reaches: programs, timelines and events. It takes a file as well. Agents get the same from `eligian_project`.
- **`// eligian-ignore <code>` works for every warning** in an `.eligian` file. An error cannot be ignored.

### Changed

- **An error in an imported library stops the programs that use it**: `eligian`, `--bundle`, `check`, `smoke`, `dev` and the preview report it in the library, at its line. Before, such a program passed every check, and the presentation got the wrong values. **A program that compiled until now can fail for an error that was always there.**
- **A file or pattern that matches nothing is an error** (exit 2) in `eligian check`, `smoke`, `fmt` and `a11y`, and in the tools for agents, also next to others that match. Before, a program that was renamed was no longer checked, and nothing said so. **A script that names files that are not there stops now.**
- **Every selector and class name is checked in the same way**, also that of `using scroll "…"` and of `on click "…"`: with suggestions, a quick fix, the setting `eligian.validation.selectorNotInLayout`, and only the string underlined. The code `unknown_scroll_container` is gone: it is `unknown_css_id_in_selector` or `unknown_css_class_in_selector` now.
- **Selectors and class names in the actions of a library** are checked too, against each program that uses them: a warning at the import. `--max-warnings 0` can fail for one that was always wrong.
- **Eligius 4.15.0** (was 4.14.0), which changes how two operations work. **`validateForm`**: a field that is left empty only has to pass `required`, as in HTML, so give `required: true` to a field that `minLength`, `email` or `pattern` had to refuse when it was empty. **`setFormValue`** with a text chooses the radio button or checkbox with that value, where it overwrote the value of each. See its [change log](https://github.com/rolandzwaga/eligius/blob/main/CHANGELOG.md).
- ***Did you mean* follows one rule**, that of Eligius: case does not count, a longer name may have more mistakes, and a name of three letters or fewer only one.
- In VS Code the codes of Eligius' lint are the same as on the command line: `eligius-E140`, not `E140`.

### Fixed

- **With Eligius 4.15.0** the engine pauses when the browser pauses or fails to play the film or sound of a timeline, a switch of timelines starts and ends every action once, and `eligian render`, `look`, `dev` and the preview no longer report an error for a canvas that is removed while it still loads.
- A `setData` to a read-only field of `$scope`, such as `$scope.action`, is an error of `eligian check` (`eligius-E161`). It was a warning, and the action stopped there.
- The documentation says what the checks do: which event names are known, that a parameter without a type is not checked, that libraries also hold messages, and that **`eligian smoke`** plays media timelines. Its examples compile, and a test keeps them that way.
- `eligian smoke --determinism` no longer fails on something that always moves, such as a clock of a host module. It waits up to 3 s for the page to come to rest, leaves out what never does and says so in a warning (`position-not-compared`). It also waits for operations that still run.
- The preview shows times just below a full minute as `2:00.0`, not `1:60.0`.
- **`eligian dev`** answers 400 to an address that it cannot decode. It was an error 500.
- **The Locale Editor** keeps the line breaks of a text, saves what you typed just before Ctrl+S, and keeps the indentation and the last line of the file, so a change of one word is a change of one line. A text that is `null` is one to write, and a value that is no text is reported instead of hidden.
- **The preview** loads fonts and stylesheets from https, as the bundle does, and its list of events no longer slows a long presentation down: it keeps the last 200.
- **`\u00e9`, `\u{1f600}` and `\x41` in a string** are the character. They were the letters after the backslash.
- **`on toggle "#details" …`** works: the event of a `<details>` was read as the verb.
- The hover of an operation no longer shows internal names of types, the Timeline view no longer draws events without a length on top of each other, and a doc comment in a library belongs to the statement below it only.
- **`eligian dev`** keeps the files of a build as long as a page shows it, and a page that was away for some builds loads the newest one.
- **`eligian present`** tests the files that phones may ask for after the address is resolved.
- **The playground** finds the packages that a host module really imports, always answers a request of the page, and does not lose a change that is made during a build.
- **The brief interview** takes over from an existing program what it says: its one language, its routes, its keys. An addition is no longer refused because of an answer that the program already gives.
- **The checks of `eligian_verify`** read alt texts with HTML entities in them, and the plugin's hook also guards files that a tool would create.
- **Quick fixes** leave a program that compiles: *Insert selectElement* is only offered where there is a list to insert into, and *Move to init* keeps an emptied event that other times count on, and the comments of the `init` block.
- **Rename** keeps an import alias (`import { go as run }`) when the action is renamed, and renames only the alias when the cursor is on it.
- **Completion** offers what fits at the cursor, no longer what belongs to the action, block or call that ended before it. After `@@` it knows the item of a `stagger` and of every loop around the cursor. In `createElement` it gives the values of an attribute with their quotes, the parameters of the action, and the attributes `list` and `form`.
- The documentation says what `@@loopLength` is: in a `for` loop the index of the last item, in a `stagger` the number of items.
- **What a script moves looks in `eligian render`, `look` and `a11y` as it does in a browser**: animations that it pauses, reverses, finishes or gives another speed, `scrollTop = …` with a smooth scroll, and the captions of an audio timeline. A background image is in the video from its first frame on.
- **`eligian a11y` walks long pages to their end**: date fields, players and areas that scroll take more than one press of Tab, and the controls after them were reported as not reached.
- **Host modules work in the same way everywhere**: `eligian smoke`, the preview and the bundle read the same exports, and a module may import `eligius` and `jquery` in a project that has not installed them.
- **`eligian present` works from the npm package.** One file was missing in it, so the command stopped at once.
- **A compiled file never replaces a file of the program.** `locales "./talk.json"` in `talk.eligian` was overwritten by the default output, and a layout by `-o layout.html`. The command line, `--bundle`, the MCP server and VS Code now refuse it, and a brief does not replace text of yours when only one of its two markers is there.
- **`event` and the details of an event are there in the whole handler.** After `selectElement` in an `on event` action they were gone.
- **Loops over values of the presentation itself**: `for (item in $operationdata.items)` and the like got the text instead of the value.
- **Private actions of a library that a click or a key starts** are found: `addController("DOMEventListenerController", "click", ["helper"])` in a library named an action that does not exist in the program. They count as used, for accessibility and for what a seek undoes too.
- **`message-as-html`** also follows the text of a message through `$operationdata`, loops and other operations.
- **A half-typed program** no longer stops completion, the checks or the tools for agents.
- **One broken check does not hide the others**: when one of the checks of a program fails, that is a warning (`check-failed`) and the rest still reports. An unfinished stylesheet does not stop the CSS check.
- **`eligian smoke`** reports an error in a timer, an animation frame or an event listener of a host module (`smoke-uncaught-exception`) and goes on with the next program; it stopped there. `--timeline` keeps the routes to the other timelines, a scenario can press `ctrl+b`, a `wait` may be longer than the limit of a step, and two timelines with one video both play to their end.
- **`--timeline` takes the name of a `video` or `audio` timeline** in `eligian render`, `look`, `a11y` and `smoke`. It only took the file, and with two timelines over one file only the first could be chosen. VS Code's *Render Video* starts at the playhead for those too.
- **Pictures in `image-set("a.png" 1x)`** are in the bundle and the preview. Pictures in `srcset` and in a `src` without quotes no longer count as files that no program uses.
- **An error in a library has its own place**: `eligian check`, `smoke`, the annotations in GitHub and the preview show it in the library, at its line, and once when several programs import it. It was at line 1 of the program, or at the library's line in the program. A library that is missing or that imports itself is reported at the import.
- **`eligian check` takes about half the time**: a program is read and validated once, it was four times. `eligian`, `--bundle` and `dev` do it once too.
- **A wrong argument of an action** is the code `parameter_type` everywhere, with one short message per argument (`type-mismatch` is gone), and a warning in every block: in a block of `sequence` or `stagger` it stopped the compilation. The editor no longer gets slower and bigger when two files have the same actions.
- **Calls that always fail are reported**: an action that clears the operation data and then needs an element, and a number or an object where an operation only takes a fixed list of texts. A parameter of the host module that is required after an optional one gets a warning, `required-after-optional`.
- **A name with a dot in a locales file** (`"nav.home"`) is no translation key any more: Eligius never finds it, and the page showed an empty text. It is reported, with how to nest it (`locale-name-with-dot`).
- **Files with a byte order mark** work: a locales file is no longer refused, and a stylesheet no longer loses its first rule in the bundle. CSS with `</style>` in it, such as an SVG as a data address, no longer breaks the page of a bundle.
- A locales file without keys no longer gives the advice to import it. A mistyped host operation gets a suggestion.
- **Library actions are checked against the program**: a `navigate` to a timeline that the program does not have, and a `customFunction` that its `extensions` does not declare, are reported on the import. A library no longer gets a warning for a `customFunction` that it cannot fix.
- **`eligian render` hides a progress bar that an action attaches** (`progress("#bar")`): it stayed in the video.
- **`setElementText` counts as a text**: a button that gets its text with it is no longer reported as a button without a name, and a text that it leaves behind is now reported as `state-not-restored`, as with `setElementContent`.
- **A constant in an inner block leaves the one around it alone**: after a `with`, a `for` or an `if` with a `const` of the same name, the outer one had the wrong value or none. A local constant also comes before an import with its name, and a constant of the program with the name of an HTML or shader import is an error.
- **An optional input that you leave out stays empty**: `createElement("span")` in an action with a parameter `text`, or in an action that such an action calls, got the text of the parameter.
- **Several classes in one string**: `addClass("card is-open")` is fine now, and each class is checked, completed by its quick fix and found by Go to Definition. It was one unknown class.
- **A scroll container is judged by the element its selector ends at**: `scroll "#page .box"` was silent when `#page` scrolls and `.box` does not.
- **The layout is read once per check**, not for every selector.
- **`css-unused-class`** leaves a class alone that another program with the same stylesheet uses, in any folder that you check.
- **VS Code**: an open Git diff no longer counts as a second program (every action was written twice then), and two findings of one kind at the same place are both shown.
- The playground keeps your own pictures also when you left an earlier page quickly. Chrome could lock its picture database for good then. Pictures from before this version have to be added again.
- `eligian dev` stops also when a page connects at that moment. It could wait for that page without an end.
- The playground opens when the picture database of the browser does not answer. It stayed empty.
- The playground shows your own pictures also when the browser takes more than three seconds to give them. They stayed away until the next visit.

## DevTools 0.4.0 (2027-01-01)

### Changed

- **Seek check**: of an element with something that always moves, such as the text of a clock, only that part is left out of the comparison. Its classes and its style are still compared.

### Fixed

- The history of an element and the seek check name the operation that changed something last, also when an older operation that still runs did it, or when the text of an element inside it changed.
- An operation that still runs when the recording stops is shown as such, and no longer gets what changes later.
- Choosing another engine and going back at once no longer leaves the panel without timelines, and the details of an action close with its engine.
- Times just below a full minute are `2:00.00`, not `1:60.00`.

## CLI 1.17.0 and extension 1.13.0 (2026-12-31)

Uses Eligius 4.14.0 (was 4.13.0).

### Added

- **Phones in the room**: `eligian present dist/stage --audience dist/phone` gives a presentation from its bundle and lets everyone on the same network join with a QR code. The programs stay as they are. The big screen is on your computer only; the network gets the bundle for the phones, at an address with a secret part, and never a source. A phone can only send the messages that its own program sends, and they reach the big screen only. A phone that was asleep gets the question that is on now.
- **Your notes and controls on your own phone**: `eligian present dist/stage --speaker`, at a secret address of its own.
- **One vote per phone**: a handler can have one parameter more than its message, who sent it: `on message vote action count(answer, sender)`. It is an anonymous text. `examples/live-quiz` counts one vote per phone with it. In a smoke scenario, `"from"` gives a message step another sender.
- `--bundle` also writes `messages.json` for a program with messages: `eligian present` reads it.
- Preview: presentations with the same `channel` hear each other when both previews are open, and the row *Send message* under the controls sends a message by hand.
- `eligian smoke`: a scenario can send a message as another presentation would, with the step `{ "message": "vote", "args": ["A"] }`. Also in `eligian_smoke` and `eligian_verify`. A message that the program does not declare so is `scenario-message-invalid`.

## DevTools 0.3.0 (2026-12-31)

### Added

- **Messages between presentations**: the events show the messages that are sent, and the ones that are refused with the reason. This needs Eligius 4.14 in the page.

## CLI 1.16.0 and extension 1.12.0 (2026-12-31)

Uses Eligius 4.13.0 (was 4.12.0).

### Added

- **A speaker view**: your notes, the time and what comes next on your own screen, the presentation on the projector. `eligian dev` has it at `/speaker`. It controls the presentation: *Next*, *Back*, *Play*, and a list of every route and mark to jump to; the arrow keys and a presenter's remote work too. You can reload either window during the talk. It says when the presentation does not answer, is hidden behind another window, or needs a click before it may play sound.
- **Notes in the program**: `note "Ask who has used it" at 5s` in a timeline, with the times of a route or mark. They are not in the compiled presentation, so the audience never gets them. The editor shows them in the outline and on hover.
- **`--bundle --speaker`** also writes `speaker.html`, for a talk without the source. The notes are in that file: who has its address can read them.
- **Presentations that send each other messages** (spec 067): a big screen that counts what people answer in another window, a control panel, a second screen. Declare a message in a library, `message vote(answer: string)`, import it in every program that takes part, give each the same `channel "quiz-night"`, and write `send vote("A")` and `on message vote action count(answer) [ … ]`. The names, the number of arguments and their types are checked on both ends. With `kept` at the end of the declaration, a window that opens later gets the last one. `examples/live-quiz` is a complete one. For now the windows have to be in one browser: phones follow later.
- **`send` as the verb of a click or a key**: `on click "#a" send vote("A")`.
- **The editor knows messages**: completion after `send` and `on message`, hover, Go to Definition, Rename (in every file), the parameters while typing, the outline and the formatter.
- **The text of a message cannot run a script here.** It comes from another window, so putting it in the page with `setElementContent`, which reads HTML, is an error (`message-as-html`), also through a `+`, a constant or an action. The new operation `setElementText` shows any text as it is.
- **`eligian dev` takes several programs**: `eligian dev stage.eligian phone.eligian` serves each on a port of its own, and they hear each other's messages.
- The brief interview of the MCP server asks for a presenter-led presentation whether it works together with other windows (question I7) and which notes the presenter wants (I8), and agents have a page about it (`map-messages`).

## CLI 1.15.1 (2026-12-31)

### Fixed

- **`eligian dev` no longer reloads the page while `eligian render` writes a video beside the program.** Every part of the video counted as a change. A finished video still reloads the page when the program plays it.

## Extension 1.11.0 (2026-12-31)

### Added

- **Eligian: Render Video…** makes an MP4 of the open presentation, without the options of `eligian render` to remember. It asks for the timeline (when there are several), whether the video starts where the preview is, the size, and in a save dialog where the video goes. The progress is in a terminal, where Ctrl+C stops it. It runs the `eligian` of the project (1.10 or later), offers to install it when it is not there, and needs a trusted workspace. When the preview has the focus, it renders what the preview shows.

### Fixed

- **A program opened in the group of its preview stays visible.** The preview came to the front again and covered the editor.
- **The commands are in the Command Palette as “Eligian: …”**, no longer as “Eligian: Eligian: …”.

## DevTools 0.2.1 (2026-12-30)

### Fixed

- **No link to the editor for a file on another computer, however its path is written.** A page could get around that rule with a path like `/.//server/share/x.eligian`. A click on that link could make an editor on Windows contact that server.
- **A long `style` can no longer hold up the history of an element.** The text is now read once, from start to end.

## CLI 1.15.0 (2026-12-30)

### Breaking

A project can get new errors after this update. Nearly every program they reject did not do what it says.

- **An event that would never play is an error**, also when its time comes from a label, a mark or a relative time: `at intro.end..6s` after an intro that ends at 8s, or `at intro.start - 3s..`. It was left out of the presentation without a message.
- **A relative duration or delay in a `sequence` or `stagger` is an error**, as it was in `at … for`: `sequence { show("#a") for +2s }`, `stagger +200ms …`. It gave a length of the start time plus 2 seconds.
- **An endable action that a loop event calls ends with its range**: `at 0s..2s for (id in ids) { hi(@@id) }` now does what `at 0s..2s hi("#a")` did. What such an event showed stayed after its range. To keep it until the timeline is left, give the event no end (`at 0s..`). In `at … if (…) { hi("#a") }` nothing ends it, which is a warning now (`endable-action-not-ended`).
- **The addresses in a layout are relative to the layout file**, as the documentation said and as those in a stylesheet are. They were relative to the `.eligian` file, which only differs when the layout is in another directory: `src="./logo.png"` in `parts/layout.html` is `parts/logo.png` now. `eligian check` reports a file that is not there (`asset-file-missing`).
- **New warnings about the types of arguments** (`parameter_type`): they were only checked for a literal, and for an action call that is an event itself. Now the type is followed through constants, annotated parameters and operators, and action calls are checked in blocks, in actions, in `stagger … with` and in `run`. `eligian check --max-warnings 0` can fail on them; a later release makes them errors. `setElementContent(5)`, which works, is no error any more.
- **Raw `when` and `forEach` calls have to nest** (`control_flow`): a second `otherwise()` in a `when`, and a `when(…)` in a `with` block that is not closed there, are errors now; they played. So are blocks that cross and an `otherwise()` in a `forEach`, which failed when they played. `if` and `for` close themselves. Eligius refuses these programs in its next major version.
- **Diagnostic codes that are gone.** They reported a mistake a second time, so programs are accepted or refused as before; change scripts that look for them. `locales-parse-failed` is `locales-import-error`, and a missing locales file is only `missing_labels_file`; the translation keys of the program are not reported as long as the file cannot be used. `languages-duplicate-code`, `languages-missing-default` and `languages-multiple-defaults` are `duplicate_language_code`, `missing_default_marker` and `multiple_default_markers`, which stands at each `*` too many.

### Added

- **`eligian check` warns about a `@@name` that nothing sets** (`unknown-scope-name`), such as `@@item` in `for (id in ids)`. It had no value at runtime, without a message. **A project without warnings can get some after this update.**
- **`eligian check` warns about a picture, sound, video or `loadJson` file that does not exist** (`asset-file-missing`), in the layout and in operations. It also warns when an address is put together while the presentation plays, such as `"./img/" + name + ".png"` (`asset-address-computed`): a bundle cannot have that file, so write the whole address.
- **A bundle has the pictures, sound and video that operations put in the page**: `setElementAttributes({ src: "./photo.png" })`, an argument of an action, the list of a loop, a `url(…)` in `setStyle`, a texture of a canvas, and HTML that you import. They were missing, without a message. The bundler names what it cannot find.

### Changed

- **Eligius 4.12.0** (was 4.10.1). A few things play differently: `alt=""` and `tabindex="0"` in `createElement` are written, and a date without a time is that day everywhere, also west of UTC. A video can seek, pause or restart from its end. See its [changelog](https://github.com/rolandzwaga/eligius/blob/main/CHANGELOG.md).
- **An operation called directly in a `sequence` or `stagger … with` is an error**, as it was in `at`: `sequence { addClass("on") for 2s }`. It compiled, and failed when it played. Put it in a `[ … ]` block, or in an action.

### Fixed

- **An approved brief stays approved when its files arrive.** Adding a missing picture or video, or a placeholder for it, undid the sign-off, and the plugin's hook then refused the program. Briefs that are signed now stay valid, and a changed answer still asks for a new sign-off.
- **An approved brief of `eligian init <dir>` is not "open" for the command line and the hook** when the MCP server runs in the directory above it.
- **`getElementDimensions("+10h")` compiles**: its modifier is a string.
- **A compile error prints its own hint, or none.** The hint was chosen by words in the message and was often wrong: a timeline that was there twice gave "Each action must have a unique name", and a library file had no hint at all.
- **`eligian smoke` names a video or audio timeline as the program does**, in the report and in `--format json`; it used the file name, which `--timeline` refuses, and its line could say `ok` above an error of that timeline.
- **`eligian smoke` starts each engine and each file with a clean page**: a class that a host module put on `<body>` or `<html>` stayed, so a scenario or `--determinism` could fail or pass wrongly.
- **`eligian smoke` survives any value**: a promise rejected without a reason ended the command, and logging a circular object was reported as an error.
- **`eligian dev`**: `--open` without a program to open a browser no longer ends the server; a page whose engine does not finish starting reloads after a fix; a tab left open from an earlier run gets the new build.
- **`eligian render`, `look` and `a11y` show what a browser shows**: a smooth scroll goes with the time of the video, and `look` shows where it ends; what lies outside a page that cannot scroll is reported; a page that waits with `setTimeout(0)` in a loop no longer hangs them; console errors from the start of the page are reported; `--language en` takes the region that visitors get.
- **The brief of an addition asks about its choreographies** (H5), as the brief of a presentation does; an addition that is approved stays approved.
- **Adopting a program sees its player controls**: `PlayToggleController` and `ScrubberController` are transport controls, a `DOMEventListenerController` is a reaction, and the `init` block counts too. What the code does not tell is asked, not recorded as "none".
- **`eligian_project` answers for an unfinished program**, for example one with only `styles` on a line; such a file made the call fail for its whole directory.
- **`eligian_compile` shows the `id` values that you wrote** in the selected part of a program, for example those of `createElement`; its update advice names the package manager of `package.json`.
- **Names in single quotes and comments no longer mislead the tools**: a library whose first comment has a `/*` in it is a library again for `eligian check` and `eligian smoke`, and `eligian_verify` finds `timeline 'main'`.
- **`eligian_verify` reads every program that shares a STORYBOARD.md**, also the ones it does not verify in that call, so it no longer asks to remove their beats.
- **A selector in an event action that matches nothing is reported at its place** by `eligian smoke` and `eligian dev`.
- **All files of a program are found**, also with a space or an accent in the name, behind `@import "theme.css"`, or named by a library: `eligian dev` rebuilds when they change, `eligian check` no longer reports a class that such a layout uses, and `eligian a11y` names the place in it.
- **Long reports arrive whole through a pipe.** `eligian check --format json | …` was cut off after 64 KB; `fmt`, `look` and `a11y` had the same fault.
- **`eligian a11y` goes on after a program that breaks its page** and reports it as failed; it stopped with a stack trace, without the results of the other programs.
- **A directory such as `demo (1)` is found**, a glob such as `demo/*` takes only the `.eligian` files, and another file that is named is refused with exit code 2 (`check`, `fmt`, `smoke`, `a11y`).
- **`eligian fmt` keeps the line endings of a file**: it wrote LF in the changed lines of a CRLF file.
- **`eligian init --title` takes any title**: a double quote or a backslash gave a program that does not parse.
- **No `css-invalid-value` for relative colors, `attr()` and `calc-size()`**, which browsers know (`rgb(from red r g b / 50%)`).
- **Accessibility findings are at the right place in a file with a byte order mark**, so the quick fix takes away the right text.
- **A parameter can have the name of an input of a statement.** `with selector { … }` with a parameter `selector`, `for (x in collection)` and `if (expression)` did nothing or the wrong thing, and a parameter named `name`, `value`, `result`, `strings` or `properties` lost its value after a `const` or a string built with `+`.
- **What a `for` body erases is gone after the loop and in its next iteration.** `selectElement("#a") for (x in [1]) { clearOperationData() } addClass("on")` passed the check and failed when it played; it is an `erased-property-access` error now.
- **Actions that call each other inside `with` are a recursion error**, as they already were outside it.
- **`on event` with an event of your own works when a library action or a constant names it** in `broadcastEvent`. It was an error, `unknown_event_name`. When a host module may broadcast the event, it is a warning.
- **A `const` can refer to one that is written after it** in arithmetic. It gave an error about runtime values.
- **A time that is divided by zero is an error** (`at 2s..4s / 0`). It compiled to a configuration that does not load.
- **A loop inside a loop can use the item of the outer loop** by its name. It read nothing.
- **`@@item` and `@@loopIndex` of a `stagger` work everywhere in it**: in an `if`, in a string built with `+`, in a `for` inside the stagger, and in the arguments of `with action(…)`.
- **Translation keys from a `$ref` in the locales file are known.** A program that used one did not compile (`no_labels_import` or `unknown_label_id`).
- **`eligian_check` notices that a `locales` import was removed.** It kept the keys of an earlier check in the same MCP server.
- **`--bundle` reads `url(…)` as a browser does.** An SVG data URI with a `url(…)` inside, such as a gradient, stopped the bundle, and a picture with parentheses or a quote in its name was missing from it.
- **`--bundle` reads the layout as a browser does.** A picture in a comment or an address with `%20` or `?v=2` stopped the bundle, a `data-src` before the `src` broke the picture, and the captions of a `<track>`, an `<image>` in an SVG and a `url(…)` in a `style` were missing.
- **A web address as the `from` of a video or audio timeline** is no longer reported as a missing file.
- **An address with `%20`, `?…` or `#…` finds its file everywhere**: also in an `@import`, in a layout, and in the `from` of a timeline (`from "./talk.mp4#t=10"`). **A `%`, `?` or `#` in the name of a media file now has to be written as `%25`, `%3F` or `%23`**, as browsers need it.
- **All common media files are treated the same**: a small `.ogv` or `.m4v` in a layout is copied into the bundle as a video, `eligian dev` serves `.m4v`, `.mov`, `.aac` and `.flac` with their type, `eligian render` hears `.aac` and `.flac`, and an audio timeline plays an `.ogg` as sound.

## CLI 1.14.0 (2026-12-30)

### Added

- **Captions for your videos.** Name a WebVTT file per language in the timeline: `captions { "en-US" "./media/intro.en.vtt" }`. The browser shows them in the language of the page, and `captions shown { … }` has them on from the start. A button with a `CaptionsToggleController` switches them. They also work in a bundle that you open from disk. `eligian check` warns about a file that is missing (`captions-file-missing`) or that no browser reads, such as an `.srt` (`captions-not-webvtt`).
- **Animations follow the visitor's setting for less motion.** With `tween`, `animate` and choreographies, what moves, grows or turns jumps to its end; fades still play. `keepMotion` on a `tween` or `runChoreography` keeps the motion when it is the content. `eligian smoke --determinism` checks such a program for these visitors too, so it takes up to twice as long.
- **`eligian check` warns about accessibility**: what the source can tell about people who use a keyboard or a screen reader, or who want less motion. **A project without warnings can get some after this update, and its CI may fail on them**; `--no-a11y` skips the check. The codes:
  - `a11y-image-without-alt`: an `<img>` without `alt` (`alt=""` is for decoration).
  - `a11y-control-without-name`: a button, link or field without a text, label or `aria-label`.
  - `a11y-click-target-not-operable`: `on click` on an element that the keyboard cannot reach.
  - `a11y-motion-without-reduced`: CSS that moves something, in a program without a `prefers-reduced-motion` rule. Fades do not count.
  - `a11y-focus-outline-removed`: `outline: none` for a control that has the focus, with nothing in its place.
- **`eligian a11y` checks the page itself.** It opens a presentation in the installed Chrome or Edge and looks at the end of every beat: the WCAG 2.2 A and AA rules of axe-core, such as contrast, a walk with the Tab key, and the page with reduced motion. What the rules cannot decide, such as a text over a picture, is listed for you to look at. No findings does not prove that a presentation is accessible: try the keyboard and a screen reader too.

### Changed

- **Eligius 4.10.1** (was 4.9.1).
- **`setFocus` no longer moves the focus when you seek**, so somebody who drags a slider keeps it.
- **The `video` starter has caption files and a captions button** instead of texts that play the part of captions.
- **The starters hide, move and focus accessibly.** What is not shown yet is hidden for a screen reader and the Tab key too, reduced motion takes away what moves and keeps the fades, and the keyboard focus shows. The `chapters` starter moves the focus to the heading of a view that opens. The examples and the tour are corrected in the same way.

### Fixed

- **A bundle has the language of the presentation** in `<html lang>`. It was always `en`, so a screen reader read a Dutch presentation with English pronunciation. Declare `languages` for a presentation in one language too: without it, the language is `en-US`.

### MCP server

- **Agents make accessible presentations without being asked.** The interview recommends WCAG 2.2 AA in its first round, and asks why when you choose less. The docs have a new page, `accessibility`, with a pattern for each situation, and their other examples use the accessible form.
- **`eligian_check` gives the accessibility warnings**, and the docs have a page for each.
- **`eligian_verify` has a step `accessibility`**: `eligian a11y`, and whether the program does what the brief asks. Without a browser the page check is skipped, and the result says so.

## Extension 1.10.0 (2026-12-30)

### Breaking

- **A program can get new errors**: the ones under *Breaking* of the CLI section above, also in the preview.

### Added

- **A warning for a `@@name` that nothing sets** (`unknown-scope-name`), such as `@@item` in `for (id in ids)`.

### Changed

- **The preview reloads at once**, also during a long `animate` or `wait` (Eligius 4.12.0).
- **Typing is lighter in a workspace with many programs.** A change checks the changed file and what depends on it; it checked nearly every program. A change of a shared stylesheet, layout or locales file checks the programs that use it once.
- **The locale editor no longer opens the old format, a list of label groups.** It showed an empty editor; now it says so and offers the text editor. Eligian itself has not accepted that format for some time.

### Fixed

- **The preview no longer takes the keyboard focus** when you go back to its `.eligian` editor: what you typed went to the preview.
- **Completing a translation key replaces the whole key**: `"nav.h"` became `"nav.nav.home"`. The same for the names of parameter targets, renderers, choreographies, controllers and easings.
- **The quick fix *Create labels file* writes a file that the program can use**, with an example text per language. It wrote a list of label groups, which is refused.
- **Completion shows the parameters of an operation in the order of the call**, as the hover does.
- **`getElementDimensions("+10h")` compiles**: its modifier is a string.
- **The locale editor finds every use of a key** before it deletes it: also in a route's `label key`, in single quotes and as an argument of an action, and no longer in comments.
- **The preview follows every file of the program**: a change of the layout, the locales, a library, a host module and what it imports, or an image shows at once, also when it is made outside VS Code. Only saving the program, its host module or a shader did.
- **A stylesheet that was away for a moment** (another git branch, a delete and restore) reloads in the preview again.
- **The preview loads the host modules that the CLI bundles**: `./panel.js` written as `panel.ts`, and npm packages that are only there for `import`.
- **Translation keys from a `$ref` in the locales file are known**, and a change of the referenced file is noticed.
- **The preview keeps its playback bar** when the layout has an element with an id like `controls` or `scrubber`. The bar did not appear, and the preview moved the presentation's own slider.
- **The preview returns to its position after a compile error.** It started again at 0 s, also with *Keep position on reload* on.
- **The locale editor shows a key or locale that you add**, and selects the new key. You had to close and open the editor to translate it.
- **The locale editor shows what is wrong when you save**: at the field, at the key in the tree, and in a list. Empty translations no longer stop the editor's own save.
- **The locale editor accepts every language code that Eligian does**, such as `fil-PH`, and no longer replaces a locale that is in another file (`$ref`) when you add it again.
- **The preview shows an SVG data URI with a `url(…)` inside**, and pictures with parentheses or a quote in their name.
- **The preview shows the pictures of the layout and loads the files of `loadJson`.** It uses the same rules as a bundle now.
- **A click that navigates to a video or audio timeline works in the preview.** It did nothing.
- **The preview plays every media file that a bundle does**, such as `.m4v`, `.oga` and `.aac`, and reports the ones that are missing.
- **An `@import` with an escaped address** (`my%20theme.css`) no longer makes the classes in it unknown.
- **A name that you still have to type no longer gives twenty errors.** `run ("#t")`, `import { as x }` and an `if` without its condition made the checks, the outline, hover and completion fail, and every fix disappear. Now there is one syntax error.
- **Completion inside the quotes of `on event "…"` and `topic "…"`** shows the events and topics. It showed nothing.
- **Compiles that overlap no longer fail with "Library file not found".** A preview and *Compile*, or two previews, of programs that import the same library now wait for each other.
- **Classes and ids have completion and a hover wherever they are checked**: also in `with "#…"`, `target "#…"`, `on click "#…"`, the container of a timeline and an argument of your own action. The hover names the stylesheet that has the rule, also behind an `@import`.
- **A typo in the container of a timeline has the right fix.** For a class, *Change to* wrote a second dot; for an id there was no fix.
- **An accepted completion leaves the rest of the string alone.** A timeline or route name with a space left a part of the old name behind, and an id or class in the middle of a selector (`"#he| .btn"`) removed what came after it.
- ***Move to init* takes the element that is selected at the canvas**, also when a constant names it. It took another one, and is not offered now when the selector cannot move. *Insert selectElement* fills in the element of the start block in a `sequence` and `stagger` too.
- **The hover on a timeline shows its duration** also with a `sequence`, a `stagger`, a relative time or a label, and without rounding errors such as `0.30000000000000004s`.
- **The compiler fixes of the CLI release above**, in the preview and in the compiled output: parameters with the name of an input of a statement (`with selector`, `if (expression)`), the item of an outer loop inside an inner one, and `@@item` in conditions, strings and loops of a `stagger`.

## Extension 1.9.0 (2026-12-30)

### Added

- **The `captions` block** of a video or audio timeline: colours, completion, checks of the languages and paths, and the preview shows the captions.
- **The preview follows your system's setting for less motion** in `tween`, `animate` and choreographies.
- **Accessibility warnings**, the same as `eligian check` gives, in the program, the layout and the stylesheets, with the source *Eligian accessibility*. A quick fix removes an `outline: none` that hides the focus. The setting `eligian.validation.accessibility` turns the warnings off.

## CLI 1.13.0 (2026-12-28)

### Added

- **`eligian check` reads your CSS.** It warns about what a browser would skip without a word: a property that does not exist (`colr`), a value that its property does not take (`width: 10pz`), a mistyped at-rule (`@keyframe`) and a mistyped media feature (`max-widht`). Each warning is at its line in the stylesheet, with the name you probably meant. Stylesheets that yours `@import` are checked too.
- **It also finds dead CSS**: a class that is not in the program, its libraries, its layout or its host module. Names that code puts together (`"card-" + i`) count as used, and so does any mention in a comment.
- **`--no-css`** skips it. CSS inside `@supports` is never checked, so a feature that is newer than the check goes there.

### Fixed

- **The `video` starter no longer has a rule for a title it does not show.**

### MCP server

- **`eligian_check` and `eligian_verify` check the CSS as well**, so an agent corrects its typos before it calls a presentation done. The docs have a page for each of the five warnings.

## Extension 1.8.0 (2026-12-28)

### Added

- **Warnings in your stylesheets**, the same as `eligian check` gives: properties that do not exist, invalid values, mistyped at-rules and media features, and classes that nothing uses, which are faded. They are in Problems with the source *Eligian CSS*, and a change shows when you save the stylesheet. The setting `eligian.validation.css` turns them off.

## CLI 1.12.0 (2026-12-28)

### Added

- **A play button, a slider and a clock without JavaScript.** Eligius 4.9 brings `PlayToggleController`, `ScrubberController` and `PositionTextController`. The button shows whether the timeline plays, waits or has ended, and the slider seeks by dragging, touch and keys.
- **The timeline can write CSS variables.** With `addController("CssParameterController", "race")`, `animateParameter("race", "hare", 0, 232)` sets `--hare` on the element in every frame, and your stylesheet draws the rest.
- **A language picker**: `LanguageController`, on the element with your language buttons (`<button value="nl-NL">`). A bundle, and `eligian dev`, of a program that uses it also remember the choice, in the address (`?lang=nl`) and for the next visit, and keep the `lang` of the page right.
- **The docs for coding agents have a page part for each of these five controllers**, and point to them where agents wrote a host module before. A search for "clock", "slider" or "language picker" finds them.

### Changed

- **Eligius 4.9.1** (was 4.8).
- **A `PlayToggleController` counts as a start button**, so `media-timeline-first-without-start-gesture` no longer asks for `on click … play` next to it.
- **The examples and the tour use the new controllers** instead of copies of their own in a host module.

## Extension 1.7.0 (2026-12-28)

### Added

- **The five new controllers of Eligius 4.9** in completion, hover, checks and the preview: `PlayToggleController`, `ScrubberController`, `PositionTextController`, `CssParameterController` and `LanguageController`.
- **Completion and hover for the event `timeline-play-state-request`.**

### Changed

- **The locale editor knows the labels of the player controls.** It counts a text as used when a play button, a slider or a clock uses it.

## CLI 1.11.1 (2026-12-28)

### MCP server

- **The docs for coding agents have one rule for what shows during a whole view.** It goes in `on enter`, and on the `enter:` line of the storyboard. A row in the storyboard's table is for what changes at a time, and is always an `at` line. Agents wrote the same thing in both places, so the storyboard did not match the program.
- **The docs point to `ProgressbarController` where a progress bar is planned**: on the storyboard page and in the cheatsheet. Agents built the bar from a range per step, so it jumped, and a click on it did nothing.
- **The docs show how to type a text and count a number**: one `stagger` with an action, in the cheatsheet. Each step ends where the next one begins, and only the last value stays. Agents wrote an event per letter by hand.
- **The storyboard page says how a `stagger` or `sequence` is written down**: one row per element, from the first start to the last end.
- **The docs say that `eligian smoke` cannot place a pinned label**, because a canvas has no size there. It always counts as hidden.

## 2026-12-28: the MCP evals

The eval harness in the repository (`pnpm evals:mcp`). It is in no published package, so it has no version.

### Fixed

- **The eval gate accepts a storyboard beat that ends in `open`.** The docs for coding agents teach `open` as the end of what stays until the view is left, but the gate could only read seconds, so it failed programs that followed the docs. An open range (`at 5s..`) that starts in time and touches the element now covers such a beat. A range with an end does not, and neither does `on enter`.
- **The case `scrollytelling` counts open ranges.** It asks for illustrations that appear and stay, and still wanted four ranges with an end.
- **A storyboard without timed rows is accepted** when it has interaction rows. In a deck of plain slides, nothing changes at a time.
- **The case `video-subtitles` accepts more ways to size the video**: `#player .eligius-video`, as the docs write it, and `#player video`, not only `.eligius-video`.
- **Ranges back to back cover a storyboard beat together**, such as the items of a `stagger`. The gate wanted one range over the whole beat.
- **Animating a parameter of a canvas counts as a change of the canvas element.**
- **A refused check is no round of check and correct**: a call before the file exists, or before the storyboard is approved.
- **Three cases no longer ask for more than their task says.** `replay-safe` accepts every way to seek to the reveal (`seek reveal`, `seek 12s`) and needs no reset before a restart, which the docs call unnecessary; `typewriter-counter` accepts a `stagger` and does not prescribe operations; `canvas-labels` does not expect to see a pinned label in smoke, where every one is hidden.

## CLI 1.11.0 (2026-12-27)

### Added

- **Your coding agent can see the presentation.** The new tool `eligian_look` gives it pictures of a timeline, made in the Chrome or Edge you have, and says what looks wrong in the page: an element outside it, text that is cut off, an image that did not load. On the command line: `eligian look talk.eligian --at 0,4,9.5`.
- **One call that says whether it is done.** The new tool `eligian_verify` checks, formats, plays every timeline, compares playing with seeking and tries your scenario. A clean `eligian_check` now says that this comes next: agents took a clean check for the end.
- **Your coding agent can run the seek check of Eligius DevTools.** `eligian_inspect` compares, in the page you have open, every jump with playing, and names the operation behind each difference with its line. The docs for agents now also say which question to ask for each part of Eligius DevTools.
- **`eligian check` finds more of what only playing showed.** `state-not-restored` is a warning for a class, text, style or attribute that a range changes and its own end block does not change back, so that a jump shows something else than playing does.
- **A warning for an event that never starts** (`event-starts-after-timeline`). An open range does not make a timeline longer, so `at 6s..` after a last event that ends at 5 s did nothing, and nothing said so. State the length: `using raf duration 10s`.

### Changed

- **The docs for coding agents take less room.** `eligian_docs` leaves out the JSON that the examples compile to (`compiled: true` adds it), gives one section with `controllers#LottieController`, and takes the bare name of an operation or example. The list of all operations is less than half as long.
- **The docs teach open ranges** (`at 5s.. [ start ] [ end ]`) for what appears and stays. They still showed the older ways, which a jump leaves in the wrong state.
- **`event-ends-after-timeline` also counts relative times, labels, and the items of a `stagger` or `sequence`.** Before, only an event with plain times was checked.

## Extension 1.6.1 (2026-12-27)

### Added

- **A warning for an event that never starts**, because it lies after the end of its timeline. An open range (`at 6s..`) does not make a timeline longer: state its length with `duration`.

### Changed

- **The warning for an event that ends after its timeline** also counts relative times, labels, and the items of a `stagger` or `sequence`.

## Extension 1.6.0 (2026-12-27)

### Added

- **Drag to edit in the timeline view.** Drag a bar to move an event, or one of its edges to make it longer or shorter, and its times change in the source. Everything that is attached to it moves along while you drag, and when you let go, everything stays where you see it. Routes and marks are dragged by their name, as far as the end of the timeline; past it they would be an error. One that is past it already is red.
- **Your times stay as you wrote them.** Only the number changes: `intro.end + 2s` becomes `intro.end + 2.5s`, `500ms` stays in milliseconds, and `@beat` becomes `@beat + 0.5s`, so the constant keeps its value for the rest. One drag is one undo step.
- **A bar stays in its row.** The bar you drag is orange, and what moves along with it has a dashed outline. When it overlaps another bar, that one is shown directly below it, and goes back when there is room again.
- **Give an open range an end**: drag the right edge of `at intro.start..` and it becomes `at intro.start for 4s`. This is not possible when a later event is timed from the event before it (`+1s`, a sequence), because it would move.
- **Edges snap** to other events, routes, marks and the playhead of the preview. Alt turns that off, Escape cancels the drag.
- **The same with the keyboard.** Click a bar, or go to the bars with Tab; the arrow keys go from one to another. Space takes a bar (S only its start, E only its end), the arrow keys move it, Space lets go and Escape puts it back. Shift makes the steps ten times as large, Ctrl makes them 0.01 s. The view shows these keys at the bottom.
- **Undo without leaving the view**: Ctrl + Z and Ctrl + Y there undo and redo in the source.
- **Zoom in** on a timeline with Ctrl + scroll wheel, or a pinch on a trackpad. The more you zoom in, the finer the steps of a drag.

### Changed

- **The timeline view keeps its rows and its scale while you edit.** A bar no longer changes rows because another one moved. *Fit* shows the whole timeline again after it has become longer or shorter.
- **A click on a bar, route or mark leaves the focus in the timeline view.** It still shows the source, but the editor no longer gets the focus. Press Enter, or click the name of the timeline, to go to the editor.
- **The names of routes and marks no longer cover each other**, and are not cut off at the side of the view.
- Click a route or mark in the timeline view on its name. Its line lies over the bars and is no longer in the way of a click on one.

### Fixed

- **No more messages like "Request textDocument/inlayHint failed"** when you open a file or type quickly. A request that was cancelled, because the text had changed again, was reported as an error.

## CLI 1.10.0 (2026-12-27)

### Added

- **A presentation as a video.** `eligian render talk.eligian` makes an MP4 of a presentation, for places that take a video and not a web page. It uses the Chrome or Edge you have, and nothing else to install. The time of the page stands still while each frame is made, so a slow computer gives the same video as a fast one, with CSS animations, GSAP and WebGL. The sound is in it too, also of a timeline that follows a video or a recording. The play button and the progress bar are left out (`--keep-controls` keeps them, `--hide <selector>` hides more). `--timeline`, `--route`, `--language`, `--from`, `--to`, `--size`, `--fps` and `--no-sound` choose what is in it.
- **A stylesheet can lay out for the video.** While `eligian render` works, `<html>` has the attribute `data-eligian-render`: `[data-eligian-render] #back { display: none; }` hides a button that nobody can click there. An element with `data-eligian-keep` always stays.
- **Coding agents know how to make a video.** `eligian_docs` has a new page, `render-video`: the command, which timelines can be rendered, and the CSS for it.

### Known limits

- Chrome on Linux cannot encode AAC, so a video made there has Opus sound, with a warning. QuickTime does not play that.

## DevTools 0.2.0 (2026-12-26)

### Added

- **Seek check.** The new tab compares the page after a jump to a position with the page after playing to it, at every start, end and route of a timeline. For each difference it names the element, what is different, and the operation that made it so, with a link to its line on a page of `eligian dev`. It is `eligian smoke --determinism` in the real browser, also for a published presentation.

### Changed

- **Firefox 142 is the oldest version it runs in**, was 128. Mozilla supports none of the versions in between any more.

## DevTools 0.1.0 (2026-12-26)

The first version of [Eligius DevTools](https://eligian.dev/devtools/) for the browser stores: a panel in the developer tools of Chrome, Edge and Firefox with the timelines, operations and events of a presentation, and a tab in the Elements panel with the history of an element. Each store reviews it before it can be installed from there; until then, [its README](packages/devtools/README.md) says how to build and load it.

## CLI 1.9.2 (2026-12-26)

### Fixed

- **Two `eligian dev` servers in one directory keep their runtime errors apart.** Both wrote `.eligian/dev-errors.json`, and the last one to write won. A server that starts beside another one now writes `.eligian/dev-errors.<port>.json`. It says so when it starts, and removes the file when it stops. A server that runs alone still writes `dev-errors.json`.

## CLI 1.9.1 (2026-12-26)

### Fixed

- **Two `eligian dev` servers can run on the same program.** They built into the same temporary directory and overwrote each other's bundle, so runtime errors lost their place in the source and Eligius DevTools showed no source links. Every server now has a directory of its own. It is removed when the server stops; the one of a server that was killed goes the next time `eligian dev` starts on that program.

## CLI 1.9.0 (2026-12-26)

### Added

- **Your coding agent sees what the operations did.** `eligian_smoke` has a `trace` part: which operations ran at a position, with their data before and after and the line they are written on. For a failed operation it names the one that took the selected element away, and for an element it lists what changed it. It needs no browser. On the command line: `eligian smoke --format ndjson --trace`.
- **Your coding agent can look into the open page.** The new tool `eligian_inspect` asks the page of a running `eligian dev`: where the presentation is, the recorded operations, the history of an element and the events. It can play, pause, seek, step, go to a route and reload. The browser extension is not needed for it. A page that nobody asks about does no extra work, and other websites cannot use it.

## CLI 1.8.0 (2026-12-26)

### Added

- **Presentations can be inspected in the browser.** Bundles and `eligian dev` pages now contain Eligius 4.8.0, whose engines report to Eligius DevTools: a panel in the developer tools of Chrome, Edge and Firefox with the timelines, their running actions, scrubbing, stepping, the event log and a recording of every operation with its data before and after. A tab in the Elements panel shows which operations worked on the chosen element. The extension is not in the browser stores yet; [its README](packages/devtools/README.md) says how to build and load it. A presentation without the extension does no extra work worth measuring. Bundles made with an earlier version have to be made again to be inspected.
- **From an operation in the browser to its line in the editor.** Pages of `eligian dev` tell Eligius DevTools where the program is written. Every action and operation gets a link to its `.eligian` file, also in libraries, and the marks of a timeline are shown. Only the page itself can ask for this.
- **Marks in the Eligian map.** `--eligian-map` also writes the marks, with their timeline, position and source location.

## CLI 1.7.0 (2026-12-26)

### Added

- **The MCP server says when Eligian is out of date.** `eligian_project` has a `versions` part: the `eligian` of the project, the one of the server and the newest on npm. When one is older, the agent gets what changed in between and the update command, and is told to ask you first. `eligian_check`, which an agent runs after every edit, says it once per session, so it also comes up in an existing presentation. The server asks npm at most once a day and sends nothing about you or your project; `ELIGIAN_NO_UPDATE_CHECK=1` turns it off. What changed is known from the first release that has this on.

## CLI 1.6.1 (2026-12-26)

### Fixed

- **`eligian smoke` plays three.js.** A correct program with a three.js renderer was reported with an error (`Cannot read properties of undefined (reading 'precision')`), because the WebGL context of a smoke run did not answer what three.js asks before it draws. It now answers with the limits of an ordinary computer, and `document.fonts` and `img.decode()`, which jsdom does not have, are there too.

## CLI 1.6.0 and extension 1.5.0 (2026-12-24)

### Added

- **Marks: names for the moments of a timeline.** `mark vscode at 39s` in a timeline body gives a position a name, and the name works wherever a time does: `on click "#to-vscode" seek vscode`, `navigate "Hub" at cards`, `at vscode + 2s..`. A mark can follow an event (`mark vscode at editor.start + 3s`), so the jumps move along when the event does. A name that does not exist comes with the closest one that does, and a quick fix; a mark outside its timeline is an error (`mark-time-out-of-range`, `mark-time-unknown`). Marks are in the outline, the timeline view, hovers, completion, rename and *Preview from …*.
- **A label on its own is the start of its event.** `seek intro` is `seek intro.start`.
- **Routes and marks past the end of a clip are errors.** On `video` and `audio` timelines the compiler now reads the length from the file (MP4, WebM, MP3 and WAV); before, a position there was not checked. Without a readable file there is still no check.
- **Keyboard timelines.** `timeline "Deck" in "#stage" using keyboard step 5s { … }` is moved by the arrow keys instead of a clock: Right and Left go one step (a second without `step`), with Shift ten steps, Home and End to the start and the end, and Down and Up to the next and previous `route`. With `loop` the keys go on past the end. It works in the bundle, `eligian dev`, `eligian smoke` and the preview, which says that it waits for a key. New codes: `timeline-step-not-keyboard` and `timeline-step-invalid`. The brief's question on what drives a view's time offers `keyboard` (tree version 5; a confirmed brief stays confirmed). It needs Eligius 4.7.1, which this version uses.
- **GSAP animations (Eligius 4.7).** `tween({ opacity: 0, y: 20 })` in a timeline event animates the selected elements from there to their own style, `tween(null, { x: 100 })` away from it, and `tween(from, to)` between the two. The timeline owns the clock, so a pause, a seek and a loop show the right picture. The compiler loads GSAP once in a generated init action, so a deep link shows its animations at once. GSAP is not part of Eligius or Eligian: install it in the project with `npm install gsap` (see its [licence](https://gsap.com/standard-license)). `eligian check` warns `gsap-not-installed` when it is missing, and reports a misplaced tween or a refused var at its source (`eligius-E340`, `eligius-E341`, `eligius-E342`).
- **Host choreographies.** `choreography Hop` in the `extensions` block declares a class of the host module that builds a GSAP timeline, and `runChoreography("Hop", { height: 60 })` runs it on the selection. Names are completed, hovered and checked (`unknown-choreography`, with a did-you-mean), also in library actions.
- **Host code that gets the engine.** `setup` in the `extensions` block declares that the host module exports `setup({ engine, eventbus })`. It runs for every engine before `init()`, in the bundle, `eligian dev`, the preview and `eligian smoke`. With it a presentation can morph elements between views with GSAP's Flip plugin and the recipe Eligius ships; `examples/gsap-animations` shows a tween, a choreography and Flip.
- **GSAP in the preview.** In a trusted workspace the VS Code preview runs the GSAP of the presentation's project; the extension does not contain it. In an untrusted workspace the presentation plays without these animations.
- **Host controllers in libraries.** A library action can now attach a host controller, as it could already use a renderer or a choreography: `addController("Scrubber")`. The program that imports the action declares the controller in its `extensions` block. A name it does not declare is reported at the import (`unknown_controller`, with a did-you-mean). `examples/controls` is a library of a play button and a slider that eight examples share.
- **Host operations in libraries.** A library action can now call a host operation, `trackEvent("start")`, as it could already use the other host declarations. The program that imports the action declares it. An operation that it does not declare, or arguments that do not fit, are reported at the import. In the library itself, a call that looks like a misspelled operation is now a warning instead of an error.
- **`eligian dev` follows shared files.** A change of a library outside the program's directory, or of the layout, stylesheets, host module and images it brings along, now rebuilds the presentation too.
- **GSAP for coding agents.** `eligian_docs` gains the chunk `map-gsap-animations` and pages for the three operations and the new codes, `eligian_project` lists `choreographies` and `setup` under `host`, and the brief asks about choreographed animations (question H5, tree version 4; a confirmed brief stays confirmed).

### Changed

- **Eligius 4.7.1.** A `setParameter` where an `animateParameter` of the same parameter ends keeps its value, also after a jump, and a keyboard timeline shows what is due before the first key press. The names `tween`, `loadGsap` and `runChoreography` are now built-in operations: an action or host operation with one of these names needs another name.
- **`eligian smoke --determinism` compares a Flip morph where it ends**, and no longer reports a text that differs only in whitespace.

### Fixed

- **`@import` in a stylesheet works in a bundle.** `--bundle` and `eligian dev` left the `@import` as it was and did not take the file along, so its rules were missing. Now the imported rules, and the images they use, are in the bundle.
- **No false warning about a play button.** `media-timeline-first-without-start-gesture` also counts an `on click … play` or `toggle` in `init`, and in an action that `init` or `on enter` calls.
- **`eligian smoke` plays programs that load a data file.** `loadJson("./data.json")` failed there, because a smoke run has no server; now the file is read from the program's directory, as `--bundle` and `eligian dev` serve it. A file that is not there is still reported.
- **`eligian smoke` has a browser storage.** `saveToStorage`, `loadFromStorage` and `clearStorage` failed there with `localStorage is not defined`. Every engine starts with an empty one.
- **`eligian smoke` plays WebGL renderers that check their shaders.** The stand-in context now answers that a shader compiles and a program links; a renderer that asked, and stopped when they did not, was reported as an error.
- **Images of a layout in a bundle.** `--bundle` copied the images and wrote their new address in `index.html`, but the engine draws the layout again from `bundle.js`, which still had the old one. The images disappeared once the presentation started.
- **A bundle that opens with a video or a recording no longer reports an error.** A browser plays sound only after a click, so the bundle logged `NotAllowedError` and `window.EligiusBundled.ready` failed, although the play button worked. `ready` now gives the engine, which waits for that click.

## Extension 1.4.1 (2026-12-23)

### Fixed

- **Play works for scroll timelines in the preview.** For a `using scroll` timeline, Play only made the preview follow the scroll position, so nothing moved. It now scrolls the container in real time, one second of the timeline per second. Scrolling, clicking or typing in the presentation takes over, and Play goes on from there; Stop and Restart go back to the start. The check whether the container can scroll runs again on every play.
- **The preview of a program with a host module loads while the extension is debugged.** Started with F5 from the repository, the preview of a program with an `extensions` import stayed on "Compiling timeline...". The installed extension did not have this problem.

## CLI 1.5.0 and extension 1.4.0 (2026-12-23)

### Added

- **Suggestions and a quick fix for a misspelled action.** An unknown name in a call is compared with the program's own and imported actions too, closest first: `at 10s..16s haer("runs")` says `Unknown action: haer. Did you mean: hare?`, and VS Code offers *Change to 'hare'*. The quick fix also corrects misspelled operation names.

### Changed

- **One diagnostic for an unknown action in a timeline event.** `at 0s..1s haer()` reports `unknown-action-in-timeline-event` only, no longer `unknown_operation` as well: an operation cannot be called there.
- **Fewer far-fetched suggestions.** Names of up to 8 letters get suggestions at most 2 edits away (1 edit up to 3 letters), so `haer` no longer suggests `calc`, `math` or `wait`.
- **Eligius 4.6.1.** The events that a forward jump of the playhead skips now run in position order.

### Fixed

- **A jump no longer undoes a later event.** When two events called the same endable action (`at 10s..30s` and again `at 53s..62s`), a jump over the first into the second, such as a scroll in a `using scroll` timeline, ended the first after the second had started and left the action off (fixed in Eligius 4.6.1).

## CLI 1.4.0 and extension 1.3.0 (2026-12-22)

### Added

- **Routes in the DSL (spec 061 phase 1).** `route "<name>" at <time>` in a timeline body names a place in the presentation, with at most one menu option: `label "<text>"`, `label key "<key>"` (checked against the `locales` import) or `unlisted`. The time is resolved at compile time (constants, relative times, the timeline's own labels), and the routes compile to Eligius' `routes` in program order; the first one is the home route. The errors are `route-name-invalid`, `route-name-duplicate`, `route-time-unknown`, `route-time-out-of-range` and `route-position-shared`, and `route-home-not-at-start` is a warning. Outline, hover, completion (locale keys included), formatting, highlighting and inlay hints know routes, and the timeline view marks them. `route`, `label` and `unlisted` stay usable as names.
- **`navigate to route` (spec 061 phases 2 and 4).** `on click "#next" navigate to route "chapter-2"` (and `on key …`) goes to a route on any timeline and adds a history entry, so Back returns; `navigate "<timeline>"` stays a switch without one. It keeps the play state; with the suffix `play` (`navigate to route "chapter-2" play`) it plays from the route. Route names are completed, hovered and checked, also in `navigateToRoute("…")` calls: `route-unknown` is an error with a did-you-mean. Four warnings: `route-navigation-reruns` (a navigation the engine runs again on every seek), `route-navigation-stays-stopped` (a click in a timeline that ends at once, without `play`), `navigation-controller-without-routes` and `route-menu-unknown-route` (a `data-route` in the layout that names no route). `to` stays usable as a name.
- **Checks of `addController` arguments (spec 061 phase 4).** A literal argument of the wrong type, or outside a fixed list of values (`KeyboardController`'s `scope`), is a `parameter_type` error, for every Eligius controller and for host controllers with declared types, and a class name such as `NavigationController`'s `currentClass` is completed and checked against the imported CSS (`unknown_css_class`). An existing program can get new errors from these two checks.
- **Deep links in the bundle and `eligian dev` (spec 061 phase 3).** With routes in the program, `eligian <file> --bundle` and `eligian dev` follow and write the URL hash: `#/<name>` opens the presentation at that route, and Back and Forward move between the places the user went to. Playback and seeks add no history entries. After a rebuild `eligian dev` resumes at the saved playhead, not at the hash.
- **Preview from a route (spec 061 phase 3).** A `▶ Preview from` CodeLens above each route, and a double-click on a route marker in the timeline view, start the preview there.
- **`eligian smoke --determinism` jumps to every route (spec 061 phase 3)** on a fresh engine and compares the page with the other paths, so it finds a deep link that misses something an earlier event put on screen. Route errors are reported at their source, in `eligian smoke` and in `eligian dev`.
- **Routes for coding agents (spec 061 phases 3 and 4).** `eligian_project` lists the routes with their positions, `eligian_compile` with `explain: true` names the declaration behind each, and `eligian_smoke` has the route path of `determinism`. `eligian_docs` gains the chunk `map-routes`. The brief asks whether each view gets a link of its own (question I6, tree version 3; a confirmed brief stays confirmed), and when the approved brief says yes, `eligian_init` writes the `chapters` starter with a route per chapter and a route menu; `eligian init` writes the same starter as before.
- **Routes in the documentation, the snippets and the tour (spec 061 phase 4).** LANGUAGE_SPEC 1.11.0 documents routes in section 6.1, with the rule for what a deep link shows. The extension's snippets gain `route` and `navigate to route`. In the tour every chapter has a route, the hub's cards are a route menu, and *Engine Reach* shows a deep link to another chapter.

### Changed

- **Eligius 4.6.0.** `NavigationController` takes three optional arguments, `play`, `itemTemplate` and `currentClass`, and uses the elements with `data-route="<route>"` in the selected element as the menu when there are any, so a hub can keep its own cards. `navigateToRoute("<route>", true)` plays from the route whatever the play state is; without it a chapter opened from an ended timeline stays stopped.
- **Eligius 4.5.0.** The operation `navigateToRoute` and the event `timeline-route-change` come in with the generated metadata. `NavigationController` now renders a menu of the program's routes (see Added) and no longer takes the arguments it had; `RoutingController`, `before-request-timeline-uri` and the nine video-url and navigation events (`before-request-video-url`, `request-video-url`, …) are gone, and `on event` with one of them is now an unknown event. The compiled configuration no longer carries `timelineFlow`. LANGUAGE_SPEC 1.10.1 lists the 33 events.

### Fixed

- **Event names with a long description.** `on event "engine-error"`, `"engine-command-error"`, `"timeline-route-change"` and the request events (`"request-translation"`, …) were reported as unknown events and missing from completion: the metadata generator took the whole Eligius description as the name.
- **`eligian_docs` responses stay readable for the client.** With `detail: true` it returned up to 6,000 words, which for pages with much code came to 68,000 characters, and Claude Code refuses a result of that size. It now returns at most 40,000 characters and names the other pages in `notReturned`; the first page asked for always comes back.
- **`eligian mcp` waits for its project scan on close**, so a client that deletes the project folder right after closing the server no longer races the scan's `.eligian/` writes.

## CLI 1.3.0 and extension 1.2.0 (2026-12-21)

### Added

- **Canvas operations in the DSL (spec 060 phase 1).** Constant-list values are completed and checked: the 13 easings of `animateParameter`, `insertionType` and every other operation parameter with a list of allowed values get completion, and a value outside the list is a `parameter_type` error with a did-you-mean on a misspelt value. A `PinnedLabelController` anchor that is neither an array of numbers nor a non-empty string is `invalid-pinned-label-anchor`. The label-ID check and the label-ID completion now cover every label-ID controller parameter, `PinnedLabelController`'s `translationKey` included. `animateParameter` called directly outside the start operations of a timeline action (in an action body, for instance) is the error `animate-parameter-placement`; in `on enter` it is the warning `animate-parameter-open-range` (the ramp runs over the whole timeline), and in `on leave` or an end list the warning `animate-parameter-in-end` (it acts at most once: use `setParameter`). The first argument of `setParameter` / `animateParameter` completes the targets declared by the program's `CanvasController` and `LottieController` calls, and a target that none declares is the warning `unknown-parameter-target` (no warning when a host controller is called). `eligian smoke` can attach a `CanvasController` and loads `lottie-web` (canvas stand-ins), so a `LottieController` whose animation is in the operation data plays, while one loaded with `loadJson` from a relative url still does not (smoke serves no fetch). The preview posts the exact pause position.
- **The `init` block (spec 060 phase 2).** `init [ … ] [ … ]` at program level compiles to the init action `init`, after `init-globaldata`; the start list runs once at `engine.init()`, the optional end list once at `destroy()` (not on stop, loop, seek or a timeline switch). At most one per program (`duplicate-init-block`), not in libraries; `init` stays usable as a name. Outline, formatting, completion, hover and highlighting know it, and an error in an init operation is reported at its source by `eligian smoke`, the preview and `eligian dev`.
- **`canvas-controller-in-timeline`** (spec 060 phase 2): a `CanvasController` attached in a timeline event (`at`, `sequence`, `stagger`) is a warning,
  with the quick fix *Move to init*.
- **Host renderers (spec 060 phase 3).** `extensions "./host.ts" { renderer Globe }` declares a renderer class exported under `renderers`. A `CanvasController`'s renderer must be a declared string literal (`unknown-renderer`, `renderer-not-literal`, also checked through library imports), completed and hovered. `PinnedLabelController`'s target completes and checks the program's `CanvasController` targets. Renderers are registered in `eligian compile --bundle`, `eligian dev`, `eligian smoke` and the preview (a stand-in that draws nothing in an untrusted workspace). `eligian_project` lists them, the brief asks about a canvas (tree version 2), and the canvas controllers are `constrained` in `eligian_operations`. `renderer` stays usable as a name.
- **Shader imports (spec 060 phase 4).** `import globe from "./globe.frag"` imports a shader: the asset type `shader` (`.frag`, `.vert`, `.glsl`, or `as shader`); `shader` stays usable as a name. `@globe` in the `rendererOptions` of a `CanvasController` compiles to `template:shader/<path>`, which Eligius resolves to the shader's source; anywhere else it is `shader-outside-renderer-options`, a shader imported with `layout` or `as html` is `shader-file-as-html`, and a missing file is `shader-import-error`. `eligian compile --bundle`, `eligian dev`, `eligian smoke` and the preview put the shaders in the engine's templates map (the preview recompiles when a shader is saved); a plain compile writes them next to the config as the sidecar `<out>.templates.json` (`-o -` writes none and says so), and `eligian_compile` returns them as `templates`. A misspelt `template:` literal is `eligius-E001`. Go to Definition on the import path opens the shader file and on `@name` goes to its import statement; the hover on either shows the first lines.
- **Canvas rendering documentation (spec 060 phase 5).** LANGUAGE_SPEC version 1.9.0 documents renderers in 3.2.5, shader imports in 3.2.6, the canvas and pinned labels in 8.1.2 and the frame parameters in 8.1.3. `eligian_docs` gains the chunks `map-canvas-rendering`, `map-pinned-labels`, `map-frame-parameters` and `map-shaders`, and the AGENTS.md index is shorter to make room: one line per kind (curriculum, reference, starters), ids after the path pattern, titles left to `index.json`. The `new-presentation` prompt's host-module step points a canvas to the renderer, `init` and pinned-label chunks. The tour's *Engine Reach* chapter gains two canvas beats (a host renderer on a `CanvasController`, a `PinnedLabelController`) and now names eleven controllers instead of nine. The extension's snippets gain `init` and `canvas`, and the MCP eval harness the case `canvas-labels`.
- **Open time ranges.** `at <start>.. [ … ] [ … ]`, with nothing after the `..`, keeps an event active from its start until the timeline is left: it compiles to a timeline action with `duration: { start }` and no end (like `on enter` / `on leave`), so Eligius runs the end block when the timeline is left, stopped, or a seek goes back before the start. Every `at` form can be open (a call, `target`, `as` labels, relative and constant starts), and an anchored stagger can have open items: `stagger 250ms items at t1.start + 1.5s.. [ … ] [ … ]` or `… at <anchor>.. with reveal()` (`..` without an anchor, or with `for`, is a syntax error that says so). An open range is not counted in the inferred duration and is not "the previous event" of a later relative time; `keep.start` of a labeled open range resolves, `keep.end` is the error `event-label-open-end`; `animateParameter` in its start block is the `animate-parameter-open-range` warning. The Outline shows `5s..`, the timeline view draws the bar to the timeline's end (dashed), inlay hints show computed open starts, the live playhead marks an open range once it has started, the formatter writes `at 5s.. [`, and `eligian smoke --determinism` locates a difference on an open range at it. LANGUAGE_SPEC 1.10.0 (section 6.2); `eligian_docs` teaches it in `map-timeline-and-providers`.

### Changed

- **Host name clashes are compile errors** (spec 060 phase 3): every name clash between declarations of different kinds in one `extensions` import (and a renderer named like an Eligius operation or controller) is now the error `host-name-clash`, where Eligius rejected it at registration before. A host controller named `CanvasController` or `PinnedLabelController` is `host_controller_builtin`.

- **Eligius 4.4.1**: a stop right after a seek that ended an `animateParameter` ramp no longer warns "no parameter target named … is registered yet" when `on leave` removes the controller.
- **Eligius 4.4.0.** The operations `setParameter` and `animateParameter` and the controllers `CanvasController` and `PinnedLabelController` come in with the generated metadata, and `LottieController` takes a third argument, `target`. They compile; a `CanvasController` needs a renderer class, which an `extensions` block declares since spec 060 phase 3 (`renderer`, see Added). A `LabelController`'s `translationKey` is now typed as a label id in the metadata.
- **Controllers no longer pass their arguments on** (Eligius 4.4.0): after `addController` attached a built-in controller, its own arguments are removed from the block's operationData, and every controller keeps a copy of the data it was given. A second `addController` in the same block that left out an argument and relied on the first one's value now gets the default (a second `LottieController` without `target`, a second `LabelController` without `attributeName`): repeat the argument. Values an earlier operation produced, such as the `json` of `loadJson`, still reach every controller after it. The compiler cannot tell such a reliance from a deliberate omission, so there is no warning.
- **Pause is exact** (Eligius 4.4.0): a paused raf or video timeline stays at the exact time of the pause instead of the last 100 ms tick, and a video timeline reports its duration once more before it ends.

## CLI 1.2.0 and extension 1.1.0 (2026-11-23)

CLI 1.1.0 was not published; 1.2.0 is the first release with the `mcp` command.

### Added

- **The brief interview, `eligian_brief`** (spec 059, phases 1 and 2; the ninth MCP tool, loaded up front): before anything is generated, the agent interviews the user. The server owns the question tree (purpose, context of use, structure, one branch per view, interaction, visual design, languages, assets, custom behaviour, accessibility, delivery, the working agreement) and hands out rounds of the questions whose prerequisites are settled, at most 7 by default (`max`); the agent asks each with its recommended answer, worded so that "yes" accepts it, looks up facts itself and records the replies with `action: answer` (`delegated: true` for "you decide"). Five actions: `status`, `answer`, `confirm`, `approve-storyboard` and `accept-existing`. Answers are checked for shape and cross-references; a rejected answer does not block the others. Only the tool writes `BRIEF.md`, next to the program: Markdown a person can read and edit, one section per branch and per view, every answer with who gave it and in which round. `eligian_project` gains a `brief` section (state, counts, next step), and each telemetry line carries the brief state.
- **The gate on the generation tools** (spec 059, phase 2): `eligian_init`, `eligian_check`, `eligian_fmt`, `eligian_compile` and `eligian_smoke` refuse a program file until its brief is approved, with a tool failure of the new kind `gate` that carries the code (`brief-required`, `brief-incomplete`, `brief-not-confirmed`, `storyboard-not-approved`, `brief-changed`, `addition-not-briefed`), the brief's state and the next round. Existing work is not gated: the first run in a project records every `.eligian` program it finds in `.eligian/programs.json`, which survives restarts, and from then on a program enters the record only through an approved brief or addition, or `accept-existing`, which takes in programs the user wrote or `git pull` brought once the user confirms. `library` files are never gated; `eligian_docs`, `eligian_operations` and `eligian_project` never are. `eligian init` writes the record too, minus the `main.eligian` it just wrote.
- **Sign-offs the agent cannot give** (spec 059, phase 2): `confirm` (once no question is left) and `approve-storyboard` ask the user in an elicitation dialog (boolean and string fields only, so every client renders it; a 5-minute time limit; accepted, declined, cancelled and unanswered told apart). A client without elicitation, or a dialog no one could answer, falls back to the agent passing the user's reply verbatim in `confirmation`; the brief records which way it was confirmed (`elicitation` or `agent-reported`). `approve-storyboard` first checks `STORYBOARD.md` against the brief (it parses with no ignored rows, one section per view, a header that agrees with the providers, languages, assets and host module, an end block on every beat, a row for every navigation, key, control and reaction). The confirmation and approval lines carry an HMAC over the answers with a per-user key outside the project (`ELIGIAN_STATE_DIR`, else the platform's state directory), so a line typed into `BRIEF.md` or answers changed after signing count as not confirmed; a changed brief is re-confirmed with only the changed answers shown.
- **Additions to an existing presentation** (spec 059, phase 2): edits inside existing views stay free, but a new timeline, a new language or a first `extensions` block is refused with `addition-not-briefed` until a short scoped interview is approved: `eligian_brief` with `scope: { addition: 'view' | 'language' | 'host-module', name }` asks only that view's, language's or host module's questions, reads the rest from the code, and writes an `## addition` section into `BRIEF.md` (created with only that section in a project that had no brief).
- **Adopting an existing presentation** (spec 059, phase 2; opt-in): `eligian_brief` with `scope: adopt` reconstructs a brief from the code. The views, the entry view, the navigation, the providers, the languages, the assets, the host module, the keys and the transport controls are recorded as facts from the compiled program and `eligian_project`'s inventory; the interview asks only what the code does not settle, and a fact that disagrees with an answer is reported as a conflict. Adopting never closes the gate on a program that was open.
- **The CLI warns, never refuses** (spec 059, phase 2): `eligian check`, `compile`, `smoke`, `fmt` and `dev` print one line on stderr for a program governed by a `BRIEF.md` that is not approved, or missing from the record of known programs: the brief's state and the `eligian_brief` call that shows the open questions. The exit code and stdout do not change (`--format github`, `json` and `ndjson` stay machine-readable), and the CLI never writes the record (except `eligian init`).
- **The Claude Code plugin hook and `eligian brief gate`** (spec 059, phase 3): the plugin (`plugins/claude/eligian/`) ships a `PreToolUse` hook on `Write`, `Edit` and `MultiEdit` (`hooks/hooks.json`) and its server entry moves to `npx -y eligian@^1.2 mcp`. A dependency-free `hooks/prefilter.cjs` exits at once unless the target is one of the four guarded kinds, and otherwise runs `npx -y eligian@^1.2 brief gate`, the hook's command (not one for people), which reads only what is on disk and blocks, with the reason: a write to `BRIEF.md` (only `eligian_brief` writes it), an agent write to `.eligian/programs.json`, a write to any `.claude` `settings.json` / `settings.local.json`, user level included, that adds a hook answering an elicitation (`Elicitation`, `ElicitationResult`), and a new `.eligian` program before its directory's brief is approved. Set `ELIGIAN_STATE_DIR` where Claude Code runs, not only in the server entry, or the hook cannot read the key. CLI 1.2.0.
- **Teaching the interview** (spec 059, phase 3): the server instructions put `eligian_brief` first for a new presentation and for an addition (nothing is written before the brief is approved; decisions are the user's, facts are the agent's), and the `AGENTS.md` block that `eligian init` and `eligian agents setup` write repeats them. The `new-presentation` prompt now runs the interview, the storyboard draft and its approval before any code, and a new prompt `add-to-presentation` (argument: what to add) runs the scoped interview for an addition. New `eligian_docs` chunks: `interview` (the round format, how to form a recommendation, facts against decisions, delegated answers, presenting the sign-off) and `brief-questions` (every question of the tree with its prerequisites, generated from the tree); `storyboard` derives its header from the brief and ends with the approval step.
- **The interview eval** (spec 059, phase 3): `pnpm evals:mcp --persona terse|detailed|vague [--runs n] [--user-model m]` (all three: `pnpm evals:interview`) runs a multi-turn interview, `claude -p --resume` turn by turn, against a second model that plays the user from a persona sheet (`evals/mcp/personas/`, `evals/mcp/simulated-user.md`), with an `Elicitation` hook that gives the sign-offs the simulated user's answer. Per run: no generation before approval, every persona fact in `BRIEF.md` and every other answer delegated, no question a tool could answer, a recommendation on every question (judged with `evals/mcp/interview-judge.md`), rounds and questions per round, and a changed answer with its dependents asked again; results under `evals/mcp/results/<run-id>/interview/`. The 12 cases without a start program each get a `brief.md` fixture, written into the fresh project as a confirmed brief, and the harness accepts the storyboard sign-off, so the 14 cases still measure generation from a settled spec. Local only, never in CI.
- **The MCP registry entry `io.github.rolandzwaga/eligian`** (spec 058, phase 5): `packages/cli/server.json` describes the server (the npm package `eligian`, launched as `npx -y eligian@<version> mcp` over stdio), and the package's `mcpName` names the entry, which the registry checks against npm. The `Publish CLI` workflow publishes `server.json` to the MCP registry after `npm publish` (`mcp-publisher`, GitHub OIDC, retried while npm catches up); if only that step failed, a re-run with `registry_only` skips npm and the release.
- **The Claude Code plugin** (spec 058, phase 5): `/plugin marketplace add rolandzwaga/eligian`, then `/plugin install eligian@eligian`, adds the `eligian` MCP server as `npx -y eligian@^1.1 mcp` (`.claude-plugin/marketplace.json`, `plugins/claude/eligian/`). `eligian init` and `eligian agents setup` remain the per-project route, which pins the project's own compiler.
- **VS Code registers the Eligian MCP server** (spec 058, phase 4): Copilot agent mode lists the eight `eligian_*` tools with no `.vscode/mcp.json` when the folder has `eligian` 1.1 or later in its own `node_modules` (`node node_modules/eligian/bin/cli.js mcp`, one server per folder, updated when the install changes). A folder with `.eligian` files and no install, or a 1.0.x one, gets one prompt with **Install** (the folder's package manager, found from the nearest lockfile or `packageManager` field, adds `eligian@^1.1`, or runs a plain install when the folder's `package.json` already asks for it) and **Don't Ask Again**. Settings `eligian.mcp.enabled` and `eligian.mcp.command`. Nothing is registered in an untrusted workspace. A server the user configured (`.vscode/mcp.json` or the workspace `mcp` configuration) wins and is not duplicated. In Cursor the server is registered through Cursor's own API.
- **`eligian dev` reports runtime errors** (spec 058, phase 4): the page posts engine errors, console errors and warnings, selector misses, page errors and unhandled rejections back to the dev server, which prints them in the terminal, engine errors and selector misses located at their source (`at <file>:<line>:<column>`) through the build's Eligian map, each once per build (repeats are only counted). They are also written to `.eligian/dev-errors.json` (kind, message, count, first and last time, location), reset on every build that reloads the page, so an agent can read what the page did; `dev` writes `.eligian/.gitignore` so the directory ignores itself. Smoke and dev share the message format.
- **MCP resources and a prompt** (spec 058, phase 4): every `eligian_docs` chunk is also an MCP resource `eligian://docs/<id>` (operations, examples and starters included), so a client can @-mention it, and the prompt `new-presentation` takes an idea and starts the authoring workflow (storyboard, decisions, check, fmt, compile with `explain: true`, smoke with `determinism: true`, `dev`), in Claude Code as `/mcp__eligian__new-presentation "<idea>"`.
- **`eligian smoke --determinism`** (spec 058, phase 3): checks that the DOM at every start and end time depends only on the time. Three fresh engines per timeline reach each time by linear play, a straight seek and a seek back from the end, and the classes, text, style and visibility of every layout id are compared; each difference is a `position-nondeterministic` error (one per class), reported once at the event that selects the element. Combines with `--timeline`, `--scenario`, `--strict` and every format. `eligian_smoke` takes `determinism: true`.
- **Smoke plays video and audio timelines**: a media clock stands in for jsdom's media element (positions only: the compiled timeline's duration, seeks, real time between `play()` and `pause()`; no file is read or decoded, no autoplay policy), so media timelines are walked, scenario steps on them run, and `--determinism` covers them. They were skipped before ("media timelines need a browser"), and `scenario-media-timeline` is gone.
- **`domEquals` scenario assertions**: `{ "freshAt": <s> }` or `{ "linearAt": <s> }` compares every layout id at a step with what a fresh engine shows at that time.
- **`eligian_compile` `explain: true`**: each returned operation with its JSON path and its `origin`, the construct that generated it (`source`, `call`, `target`, `with`, `erased-save`, `interaction`, `lifecycle`, `sequence`, `stagger`, …), and once per origin the rule with the `eligian_docs` id to read; the summary view gets the counts per origin. The origin is carried by the compiler through the Eligian map (`--eligian-map`), never into the compiled config.
- **The MCP eval harness** (`evals/mcp/`, `pnpm evals:mcp`): 14 cases, each run by `claude -p` in a fresh project with the packed CLI installed, in three arms (`A1` the MCP server, `A0` the AGENTS.md block and the docs on disk without the server, `A-none` neither), then gated (check, fmt, smoke with the case's scenario and `--determinism`, compile with the case's assertions, the tool-call budget) and scored against a rubric (A0 and A1); results under `evals/mcp/results/<run-id>/`. Runs locally under your Claude subscription, never in CI. Every case has a reference solution that passes its gate (`mcp-solutions.spec.ts`).
- **The curriculum is complete**: an overlay for every operation and every diagnostic code, and reference chunks for the DOM events, key names and HTML elements.
- **Three more MCP tools** (spec 058, phase 2; eight in all). `eligian_compile`: the compiled Eligius JSON of a program as a summary, a fragment (one timeline, one action, or the action around a source line, each with its source location) or the full config, with the Eligian map on request. `eligian_project`: the inventory of a program or a directory (CSS and layout names, the selectors a program may use, locale keys, host names, asset problems, the outline, the STORYBOARD.md beats against the compiled timeline actions). `eligian_smoke`: `eligian smoke` run in a child process, with a scenario, per-step snapshots, a `timeoutMs` that returns a partial result, and cancellation; the host module runs only in that child, never in the server.
- **Smoke scenarios**: `eligian smoke <file> --scenario <file.json>` replays steps (`seek`, `click`, `key`, `navigate`, `wait`, `snapshot`) on a fresh engine after the walk and checks assertions on the snapshots of the layout ids (classes, text, visibility, controllers, the active timeline, the position within 0.1 s). One program file per scenario. Failures are `scenario-*` problems at the step they concern. Also `--timeline <name>` (repeatable) and `--step-timeout-ms <n>`.
- **`eligian smoke --format ndjson`**: one JSON object per line as the run goes (`file`, `timeline`, `problem`, `step`, `summary`), nothing else on stdout.
- **`eligian agents setup [dir] [--client claude|cursor|vscode|codex]`**: writes or merges the `eligian` MCP server entry (`.mcp.json`, `.cursor/mcp.json`, `.vscode/mcp.json`, `.codex/config.toml`) and the agent instructions (`AGENTS.md` and `.github/copilot-instructions.md` between `<!-- eligian:begin -->` / `<!-- eligian:end -->` markers, `.cursor/rules/eligian.mdc`, the `@AGENTS.md` line in `CLAUDE.md`). Only Eligian's own key, table or block changes; a second run changes nothing; invalid JSON is refused and left alone.
- **`eligian mcp --print-config <client>`**: prints the server entry for a client (JSON, or TOML for Codex) and starts no server.
- **Seven review checks** in `eligian check` and `eligian_check`: `media-file-missing`, `media-from-duplicate`, `timeline-container-not-in-layout`, `media-timeline-first-without-start-gesture`, `entry-timeline-without-enter`, `host-operation-in-block-without-select` (not in named-action bodies, which use their caller's selection) and `lottie-web-not-installed`.
- **`unknown-listener-action`**: an error, in the editor and the CLI, on a name in the action list of a `DOMEventListenerController` or `KeyboardController` that the program neither declares nor imports, with suggestions.
- **The curriculum of `eligian_docs`**: the rest of the language map (program and config, erased parameters, control flow and data, event actions, imports and assets, locales and languages), the runtime chunks (timing models, runtime quirks, state pitfalls, every claim a probe test), the authoring chunks (layout HTML, CSS conventions, provider choice, presentation patterns, assets and host modules, the host-module contract, the verification ladder), overlays for the most-used operations, all nine controllers and every new code, and example markers in the tour.
- **`eligian mcp`: an MCP server for coding agents** (spec 058, phase 1). A Model Context Protocol server over stdio in the `eligian` package, so Claude Code, Cursor, VS Code (Copilot agent mode) and Codex can learn Eligian and check what they write. Five tools: `eligian_docs` (curated knowledge, shipped in the package under `dist/docs` and generated from the compiler's own data), `eligian_operations` (operation lookup with NEEDS / PROVIDES / ERASES), `eligian_check` (every diagnostic with its fix), `eligian_fmt` and `eligian_init` (a starter plus `.mcp.json`, `AGENTS.md` and `CLAUDE.md`). Tool paths stay under the project root; one telemetry line per call on stderr, and in `ELIGIAN_MCP_LOG` when set. The client snippets are in the CLI README.
- **The review pass** of `eligian check` and `eligian_check`: warnings over each compiled program that the validation cannot see, at their source: `controller-imbalance` (a timeline's `on enter` adds controllers that its `on leave` does not remove; a quick fix inserts the removals) and `class-never-removed` (an `addClass` that nothing in the timeline removes). `--no-review` skips it.
- **`@eligian/language/mcp`**: a separate entry of the language package with what the MCP server reads beyond the package root (the operation walker, controller balance, parameter roles, the generated controller and timeline-event metadata).

- **The tour: eight chapters** (`examples/eligian-tour/`). Two new chapters, *Files & Imports* (program vs library, the `languages` block, default, named, library and `extensions` imports, comments and JSDoc, keywords) and *The Command Line* (a mock terminal with the real output of every `eligian` command), and *Tooling Magic* rewritten as *The Editor* (a mock VS Code, one beat per extension feature). The six existing chapters were corrected against the grammar and the engine and now also teach time constants and labels, `target` / `with`, sequence items with `each` / `then`, the anchored inline stagger, dataflow contracts, erased parameters, `else if`, loop control, interactions and `on key`, nine controllers, a real LabelController with a live language switch, and a host module (`host.js`). Every chapter can be left and re-entered cleanly (`on leave` resets and unwires it), paused with `space` and replayed with `r`; the hub opens a chapter with `1`–`8`; the progress bar is the engine's ProgressbarController. A test checks that every controller a lifecycle block attaches is removed again (`tour-controllers.spec.ts`). The storyboards and `ELIGIUS_EXECUTION_MODEL.md` (verified against eligius 4.2.0) were rewritten to match.

### Changed

- **The VS Code extension requires VS Code 1.145 or later** (was 1.140): `engines.vscode` follows `@types/vscode` 1.145.
- **Compiler-service recycling tuned from measurements** (spec 058, phase 5): the MCP server recycles the compiler's documents and services every 200 compiler calls, so its heap stays flat in long sessions; 200 is the largest N in {25, 50, 100, 200} whose heap growth over 500 mixed tool calls stays at or under 25 MB and whose calls that trigger a recycle, and the calls right after one, take at most three times the tool's usual latency (median) (`specs/058-mcp-server/phase-5-hardening-reach/baseline/recycle-measurements.txt`). The soak (`pnpm -C packages/cli run test:soak`) also runs mixed tool calls on the tour.
- **`eligian smoke --format json`**: every problem carries its `code` (`smoke-engine-error`, `smoke-selector-miss`, …); the output is otherwise unchanged.
- **`eligian init` writes agent files**: the MCP server entry and the instructions of each `--client` (default `claude`), merged into existing files as by `eligian agents setup`; `--no-agents` writes none. The `video` starter carries one `media-file-missing` warning until `media/intro.mp4` exists.
- **`eligian_init` merges agent files**: an existing `.mcp.json`, `AGENTS.md` or `CLAUDE.md` is merged (only the `eligian` entry, the marked block and the import line change) instead of left untouched; `client` picks the clients and `agents: false` writes none.
- **The `mcp` command needs CLI 1.2.0**: on a 1.0.x install `eligian mcp` is taken as `eligian compile mcp` and fails.
- **`eligian check` defaults**: the review pass runs by default (`--no-review`), and `--selector-not-in-layout` defaults to `ids` for a program that imports a `layout` (`off` turns it off), as in `eligian_check`. `examples/demo.eligian` is checked on its own, without the selector check, in `check:examples` and the publish workflow.
- **Starters**: `eligian init` projects depend on `eligian` `^1.1.0`.

### Fixed

- **`--bundle` and `eligian dev` carry `loadJson` files**: the local, relative `url` of a `loadJson` operation (for example the animation of a LottieController) is copied into the bundle and rewritten to the copy, and `dev` serves it.

## CLI 1.0.0 and 1.0.1, extension 1.0.0 (2026-11-02)

### Changed

- **Marketplace packaging**: the extension is named `eligian` (the scoped name was refused by vsce) and has an icon, a license, a repository and keywords. `pnpm -C packages/extension run package` builds it minified, without source maps, and packs only the runtime files (21 files, 5 MB), with the LICENSE and this changelog copied in.
- **CLI 1.0.1**: Effect 4.0.7.
- **The CLI on npm**: the package is `eligian` (version 1.0.0; `npx eligian init my-talk`). It is self-contained: the language and shared packages are bundled into one minified file, and the package holds only that, the launcher, the README and the LICENSE (455 KB). The `Publish CLI` workflow builds, tests, installs the packed tarball and runs it on the examples before publishing it with npm trusted publishing. `eligian init` projects depend on `eligian` `^1.0.0` instead of the unpublished `@eligian/cli`.
- **Publishing**: the `Publish extension` workflow (`.github/workflows/publish.yml`, run by hand on `main`) builds, tests and publishes the extension to the Visual Studio Marketplace with Trusted Publishing (OIDC, no stored token), optionally as a pre-release. The extension is at version 1.0.0.
- **Eligius 4.2.0**: engine errors carry the path of `startAction` / `endAction` calls to the failing operation (`operationPath`). The preview and `eligian smoke` follow it to the one operation that failed, where before an operation at the same index in the caller and in a called action could not be told apart ("or 1 other place"). Without a path the old search remains.

## 2026-10-22 to 2026-11-02: the audit follow-up (#183)

This work follows the codebase audit of 2026-10-22 (`docs/audit/2026-10-22-codebase-audit.md`): its findings and most of its feature ideas.

### Added: the language

- **Time ranges with a duration**: `at 5s for 3s`. End blocks are now optional, and a code action converts a range to `for` (spec 048).
- **Timeline header options**: `using scroll "#scroller"` (scroll-driven timelines), `loop` and `duration 30s` (spec 049). Scroll containers are checked at compile time and in the preview.
- **Timeline lifecycle blocks**: `on enter [ … ]` and `on leave [ … ]` (spec 050).
- **Time constants, labels and anchors**: `const beat = 7s` used as `@beat`, event labels with `as intro` and references to `intro.start` / `intro.end`, and `stagger … at <time>` (spec 051).
- **Sequence items**: inline items, `each [ … ] then [ … ]` preludes and postludes, and labelled items (spec 052).
- **`target` and `with`**: `at … target "<sel>"` selects an element for an event's start and end operations; `with <sel> { … }` selects one for a block (spec 055). A quick fix inserts a missing `selectElement`.
- **Interactions**: `on <event> "<sel>" navigate | play | pause | toggle | stop | seek <time> | run action(args)`, and `on key "<keys>" (in "<sel>")` for keyboard shortcuts (spec 057, Eligius 4's KeyboardController).
- **Runtime string concatenation and runtime value forwarding** (spec 046).
- **Operation-data dataflow**: missing dependencies are reported, with contracts inferred for actions (spec 047).
- **`setData` targets are validated**, with a quick fix for a missing `$`.
- **Host modules**: `extensions "./host.ts" { operation trackEvent(eventName: string)  controller Confetti(count: number)  function formatPrice }` declares your own operations, controllers and functions. They are validated, completed and compiled like Eligius' own, and are bundled into `--bundle`, `eligian dev`, `eligian smoke` and the VS Code preview (trusted workspaces only).

### Added: the editor

- **Signature help and inlay hints**: parameter names (audit idea 7) and the resolved times of timeline events (audit idea 4).
- **Snippets**: timeline events and other common constructs (audit idea 13).
- **Navigation**: timeline names as symbols for `navigate` targets (audit idea 16); a timeline-aware Outline, breadcrumbs and Go to Symbol (audit idea 20); Go to Definition and Find References between `.eligian`, CSS and layout HTML, plus a CodeLens with reference counts on CSS rules (audit idea 22).
- **Selectors through action parameters**: class names and selectors passed to an action's parameters are checked against the CSS and the layout and completed there (spec 056). An optional warning flags selectors that are in the CSS but not in the layout (`eligian.validation.selectorNotInLayout`).
- **Formatter**: whitespace-only Format Document (spec 054).
- **Readable syntax errors** instead of Chevrotain's token lists. A keyword used as a name is explained.
- **Timeline (Gantt) view**: the events of each timeline as bars in a panel, with the preview's playhead (audit idea 20).
- ***Eligian: New Presentation…*** creates a project from a starter (blank, chapters, video, library).
- **Eligius lint while you type**: 200 ms after an edit, every program without errors is checked by Eligius' configuration lint, with findings in the editor and in Problems, with or without the preview (setting `eligian.validation.eligiusLint`).

### Added: the preview

- **Scrubber and time readout**, plus pickers for the timeline and the language (audit idea 5).
- **Preview from here**: `▶ Preview from 22s` CodeLenses above timelines and events.
- **Keeps its place**: the playhead stays where it was when the program is recompiled (audit idea 8).
- **Runtime errors in the source**: an engine error becomes a diagnostic on the operation that failed, through the new Eligian map. When the operation's name and index match several places on the call chain, the others are listed as related information (spec 053).
- **Running events marked**: the events playing at the current time are highlighted in the editor.

### Added: the CLI

- **`eligian check <patterns>`**: every diagnostic of many files, in pretty, JSON, SARIF or GitHub annotation output. It also runs Eligius' configuration lint (`eligius/lint`) on the compiled programs; `--no-lint` skips it.
- **`eligian fmt`**: `--check` (the default) or `--write`, with GitHub annotations through `--format github`.
- **`eligian smoke`**: plays every timeline headlessly in jsdom on the real engine and reports runtime failures at their source.
- **`eligian dev`**: the presentation in the browser, rebuilt on every change, with live CSS and a reload that keeps the playhead.
- **`eligian init`**: writes a starter project.
- **`--eligian-map`**: writes the map from the compiled JSON back to the source.
- **CI** checks, plays and format-checks every example (`check:examples`, `smoke:examples`, `fmt:examples`).

### Changed

- **Eligius 4.0.0**: the native `<video>` replaces video.js, which was removed.
- **Eligius 4.1.0**: bundles import from `eligius/runtime` and register only the operations, controllers and providers a presentation uses, through `createImporter`. The tour's minified, gzipped bundle went from 102.8 KB to 84.9 KB.
- **Dead code removed**: the bundler's unused video and lottie provider paths.

### Fixed

- **The audit's findings**: 15 high-severity, 53 medium and 78 low.
- **Action parameters erased by operations**: `selectElement` erases `selector`, and a parameter with that name was gone for the rest of the block. Found by `eligian smoke`.
- **Scroll timelines in bundles**: a bundled scroll timeline failed at start-up, because its position source was never registered.
- **A stuck preview**: TypeScript's output could overwrite the bundled webview script, leaving the preview on "Compiling timeline…".
- **Name arguments rejected**: string arguments to parameters typed as names (`systemName`, `controllerName`, URLs, label ids) were refused, so `customFunction("name")` could not be written.
- **Nameless declarations in scope**: actions, constants and imports without a name (while typing) no longer reach the scopes, which made the editor crash.
- **Global setData targets**: program-level runtime constants now compile to `$globaldata.` targets.

## 2026-09 to 2026-10: toolchain upgrades and the tour

- **TypeScript 7** (#146), with the TS 6 API kept only for the one script that needs it.
- **Effect 4** (#172).
- **Eligius 3.0.1** (#175), after Eligius 2.3.2 (#143).
- **vitest 5** (#148) and **chalk 6** (#138).
- **The Eligian tour** (#178), a presentation about Eligian written in Eligian, deployed to GitHub Pages (#179).
- **Operation metadata**: now imported from `eligius/metadata` (#150).
- **typegraph-mcp** for TypeScript navigation by AI agents (#165).
- **Dependency updates** through Dependabot (#132, #138, #140, #143, #144, #151, #155, #156, #159, #160, #164, #166, #170, #171, #173, #174, #177, #180, #181, #182).

## 2026-04 to 2026-07: code-analysis cleanup

- **Correctness fixes**:
  - six Tier 1 correctness bugs (#56)
  - Typir type inference (#57) and a double invocation in it (#98)
  - compiler correctness defects (#75)
  - two batches of smaller defects (#79, #80)
  - a phantom-CSS leak into production builds (#80)
- **Fixes in the editor and preview**:
  - the locale editor (#58)
  - the preview webview (#59)
- **Duplication removed**, in many small steps:
  - import-path resolution (#60), file watchers (#61), library document resolution (#62), revalidation triggers (#63)
  - Levenshtein suggestions (#64), control-flow validators (#65), AST traversal (#66), LSP notification types (#67)
  - CSS registry queries (#68), CSS operation names (#69), time expressions (#70), validators and the type system (#71)
  - the errors module (#72), the bundler (#73), and a final batch (#74)
- **Large modules split up**:
  - the extension's `main.ts` into commands (#84)
  - the validator into focused validators (#85)
  - the operation-call validator (#99), the AST transformer (#102), and other oversized modules (#103)
- **Anti-patterns and types**: anti-pattern, encapsulation and unsafe-cast cleanups (#81, #83); deferred type migrations (#82).
- **Performance**: imported actions memoized, and a redundant media check dropped (#97).
- **Tooling**:
  - the Effect language service (#100)
  - pnpm 11 workspace settings
  - Dependabot, with the Langium toolchain kept in lockstep (#115)
  - hardened CI workflows
  - an early TypeScript 7 native preview
- **Dependency updates** (#45, #49, #50, #52, #54, #55, #77, #78, #88 to #93, #96, #106, #113, #114, #118, #120, #123, #124, #126, #127).

## 2025-11 to 2025-12: libraries, events, labels and bundles

- **Library files**: `library name` files with only actions, `private` actions, and `import { a, b } from "./lib.eligian"` (#21, specs 023 and 032), with validation of imported actions (#22, spec 024).
- **Event actions**: `on event "name" (topic "t")? action handler(params) [ … ]` (#26, spec 028), with event-name validation (#29) and completion (#28).
- **Labels and languages**:
  - label imports (#31) and typed labels (#32)
  - the `languages { * "en-US" "English" … }` block (#35, spec 037)
  - quick fixes for languages, label files and label entries (#36, #37, #39)
  - a label editor (#34) and the locale editor (#44), where labels moved to locale files (spec 045)
- **Controller syntax**: `addController("LabelController", …)` (#33, spec 035).
- **Standalone bundles**: `--bundle` writes a self-contained HTML and JavaScript presentation (#38, spec 040).
- **Imports and completion**: looser import paths (#40); completion for HTML element names (#41).
- **Eligius 2.1** and its 2.0 API (#42, spec 044), then **Eligius 2.2**. Eligius went from 1.4.1 to 1.5.3 during these months.
- **Tests and cleanup**: placeholder tests replaced by real ones (#43); dead code removed with knip; test suite refactors (#20, #23) and a code duplication refactor (spec 031); package upgrades (#25, spec 027), then Vitest 4 and newer Typir and Langium.

## 2025-10: the first version

- **The language**: a Langium grammar for Eligius presentations with timelines, timed events, actions with start and end operations, `if` / `else`, `for` loops with `break` / `continue`, variables and constants, action parameters, `stagger` blocks, and relative times.
- **The compiler**: an Effect-ts pipeline (parse, validate, type-check, transform, optimize, emit) that writes Eligius JSON configurations. It has an operation registry generated from Eligius' metadata and dependency validation of operation lists.
- **The CLI**, and a VS Code extension with syntax highlighting, validation and hover documentation.
- **The live preview** with the Eligius engine (#1, spec 001).
- **Code completion** (#2).
- **The type system** on Typir (#3), extended later (#19, spec 021).
- **Constant folding** (#5).
- **Unified calls**: actions and operations are called the same way (#6, spec 006).
- **Go to Definition** for actions (#7), and completion for them (#8).
- **Asset imports**: `layout`, `styles` and named imports (#9, spec 009), with validation (spec 010).
- **CSS**:
  - `styles` imports injected into the preview with live reload (#10, spec 011)
  - class and selector validation against the CSS, with "did you mean" suggestions (#11, spec 013)
  - CSS completion and hover (#12, spec 014)
- **HTML variables** (#13, spec 015).
- **JSDoc comments** for actions, shown on hover (#18, spec 020).
- **Internal consolidation**: a shared utilities package (#14), one CSS module (#15), one error type (#16) and one validation pipeline (#17).

## Eligius versions

| Date | Eligius |
|---|---|
| 2025-10 | 1.2.1, then 1.3 (`break` / `continue`) |
| 2025-11 | 1.4.1 to 1.5.3 |
| 2025-12 | 2.1.0 (#42), 2.2.0, 2.2.1 |
| 2026-09 | 2.3.2 |
| 2026-10-22 | 3.0.1 (#175) |
| 2026-11-01 | 4.0.0, 4.1.0 |
| 2026-11-02 | 4.2.0 (`operationPath` on engine errors) |
