# Roadmap: one engine for all analysis of Eligian code (spec 069)

What the code does was read and tried on 2027-01-01 (Eligius 4.14.0, CLI 1.17.0, extension 1.13.0); re-verify it before use. "Fallow" is the tool that does this for our TypeScript (`pnpm run check:unused`), and the example for this one.

## 1. Goal and non-goals

### Goal

Look at an Eligian project as a whole: what is unused, what is written twice, how the files hang together, and what has grown too big. And bring everything that Eligian already checks into the same engine, so that there is one list of rules, which the command line, VS Code, the MCP server and the playground all run.

### Non-goals

- A second command. It is `eligian check`.
- A configuration file, for the project or for the rules.
- Changing files from the command line. Repairs are quick fixes in the editor.
- Analysis of the TypeScript in a host module, beyond which of its names a program declares and uses.
- Rewriting the validators. They move into the list of rules, not into other code (D3).
- Eligius' own lint stays in Eligius; the engine runs it, as `check` does now.

### Success criterion

Someone removes a scene from a presentation. In VS Code the action, the constant and the import that only this scene used fade out, and a quick fix removes each. `eligian check .` in CI reports the same, and also the picture that nothing shows any more. An agent that uses the MCP server gets the same findings about what it wrote.

## 2. What there is now

| Checks | Where the code is | Command line and MCP | VS Code | Playground |
|---|---|---|---|---|
| Validators (the types and the scope too) | `packages/language/src/validators/`, 7,700 lines | yes | yes, while typing | yes |
| Eligius' lint | `compiler/eligius-lint.ts` | yes | yes, after 200 ms | worked out, **not shown** |
| Stylesheets | `css/css-check.ts`, `css/unused-classes.ts` | yes | yes | worked out, **not shown** |
| Accessibility | `a11y/` | yes | yes, after 400 ms | worked out, **not shown** |
| Review (classes never removed, controllers out of balance, missing files, …) | `packages/cli/src/check/review.ts` | yes | **no** | **no** |

Two are about unused code already: `message-unused` and `css-unused-class`.

- **G1.** Who adds a check has to add it in several places: `check-command.ts`, a file of its own in the extension's language server with its notification, and a setting. The review shows what happens otherwise: it never reached the editor.
- **G2.** Every check looks at one program. Nothing knows the project, so nothing can say that an action of a library is unused, or a picture.
- **G3.** The playground runs the language server of the extension, so Eligius' lint, the stylesheets and the accessibility are worked out there too. Its page listens to none of their three notifications (`page/language-client.ts`) and drops the findings.
- **G4.** A finding cannot be silenced in the source. There are only options and settings that turn off a whole check.

## 3. What the trial showed

A throwaway prototype, not in the repository, over the 25 example files that are not wrong on purpose, with the real parser and linker.

| Question | Answer |
|---|---|
| Is the AST enough? | For most of it. The use of an action, a parameter, a constant, a message or a mark is a cross-reference that Langium has already linked, also to another file |
| Can it load a project? | Yes, `withLoadedDocuments` does it now, for `eligian_project` |
| Is it fast? | 0.6 s to load and link everything, 0.06 s for the analysis (6,229 nodes) |
| Unused code in the examples | None that is real. 13 actions are in libraries that nobody imports, which stay silent (D5) |
| Repeated operations | 6 shapes. The best: `clearSpots`, `narrate`, `spotlight`, 13 times in the tour with other texts |

It was wrong in two ways, and both are rules now:

- It called the parameter `race` of `live-chart` unused. The program reads it as `$operationdata.race`, which is a text and not a reference.
- It reported three times `removeClass` in a row. A repeat of one single operation is not an action waiting to be written.

How big actions are in the examples (78 of them): 3 operation calls is the median, 17 the 90th percentile and 31 the maximum. Nesting of `for` and `if` is at most 2 deep, and no action has more than 3 parameters.

**Not tried:** a large project, the analysis in the language server while typing, and names that are put together (`"card-" + i`).

## 4. Decisions

| # | Question | Decision | Status |
|---|---|---|---|
| D1 | What does central mean? | One engine with one list of rules. Every place calls it | User, 2027-01-01 |
| D2 | Which command? | Part of `eligian check`, with a choice of kinds, such as `--only unused` | User, 2027-01-01 |
| D3 | How do the existing checks move in? | As they are: each becomes a source of findings behind the engine, with its codes, texts and severities unchanged. Langium keeps running the validators while you type; rewriting 7,700 lines that work gives nothing | Proposed |
| D4 | What is a project? | The folder that is checked. Every program is an entry point; no configuration | User, 2027-01-01 |
| D5 | Library actions that no program uses? | A hint, and only when a program in the folder imports the library. A library that nobody imports is meant for others, and silent | User, 2027-01-01 |
| D6 | How strict? | Unused code is a warning, so `--max-warnings 0` fails on it. Duplication, structure and complexity only inform | User, 2027-01-01 |
| D7 | How to silence a finding? | A comment in the source. Whole kinds: an option of the command and a setting of VS Code, as now | User, 2027-01-01 |
| D8 | Repairs? | Quick fixes in the editor | User, 2027-01-01 |
| D9 | What is a duplicate? | At least three operations in a row of the same shape, where only values differ | User, 2027-01-01 |
| D10 | What belongs to structure? | The graph of the project, what a change touches, files that nobody uses, actions in the wrong place | User, 2027-01-01 |
| D11 | In which order? | Engine with unused code; the existing checks; duplication and structure; complexity | User, 2027-01-01 |
| D12 | What if one file is checked, and not a folder? | Only what that file can tell with certainty: its own unused parameters, constants, imports and private actions. What needs the other files is left out, and not guessed | Built so |
| D13 | And when it is not certain? | Silence. A warning about code that works is worse than one that is missing, as with `css-unused-class` and the accessibility rules | Built so |
| D14 | What does the playground show? (Q1) | The errors and warnings of all checks. What only informs stays out | User, 2027-01-01 |
| D15 | How does one ask for the graph? (Q2) | A command, `eligian project [--touches <name or file>]`, and the same answer from `eligian_project` for agents | User, 2027-01-01 |
| D16 | Which limits for complexity? | An action with more than 25 operation calls, a nesting deeper than 3, or more than 5 parameters. The events of a timeline are only shown in the overview. It never fails a check | User, 2027-01-01 |

## 5. Phases

### Phase 1: the engine, and unused code (G2, G4) — built 2027-01-01

1. **The engine**, in `packages/language`. A rule has a code, a kind, a severity, what it needs (the AST of a program, its compiled config, or the project) and a function that returns findings. A finding has the place, the text and the quick fix of today's `CheckDiagnostic`.
2. **The project**: the linked documents of a folder, which files each program reaches (`programFiles`, `configFiles`), and who uses what.
3. **The first rules**, all of the kind *unused*:

   | Unused | Certain when |
   |---|---|
   | Import of an action, an asset or a library | always |
   | Private action; action of a program | always |
   | Public action of a library | D5, a hint |
   | Constant | always |
   | Parameter | it is not read as `$operationdata.<name>` either. Not for the parameters of an event action or a message, which the sender decides |
   | Label of an event | always. Not a mark: the speaker view lists marks as places to go to, which can be all that one is for (found while building) |
   | Operation, controller, function, renderer of `extensions` | always |
   | Locale key | the key is nowhere in the project as a text. Silent when a program puts keys together |

4. **The comment** that silences: `// eligian-ignore <code>` on the line before. Without a code it is refused, and one that silences nothing is a finding itself (`ignore-unused`), or they stay forever.
5. **Everywhere at once**: `eligian check` with `--only`; VS Code, where unused code fades out (`DiagnosticTag.Unnecessary`) with a quick fix; `eligian_check`, and so `eligian_verify`; the error list of the playground.
6. The docs: each code in the diagnostics of the curriculum, `LANGUAGE_SPEC.md` for the comment, the READMEs.

Found in the examples: two private actions of `examples/libraries` that nothing used (removed), and `shout` in the tour, which is there to be shown (kept with a comment).

Exit: the success criterion, without the picture. The examples are clean, or what is unused in them is gone.

### Phase 2: the existing checks move in (G1, G3) — built 2027-01-01

1. Before anything moves: a recording of every finding of `check` over the examples and the test fixtures, of all formats.
2. One at a time, smallest first: stylesheets, accessibility, Eligius' lint, the review, and the validators as one source. `message-unused` and `css-unused-class` get the kind *unused*.
3. The language server gets one registration, one notification and one delay in the place of three of each. **The review reaches VS Code and the playground** for the first time.
4. `--no-lint`, `--no-css`, `--no-a11y` and the settings of the editor keep working.
5. The comment of phase 1 works for all of them except errors.

Exit: the recording is the same, apart from the kind that is new. A new check needs one file and its docs.

Built so: the checks of one program are the list of `analysis/program-checks.ts`, those of the folder the rules of `analysis/analyze.ts`. The validators stay where Langium runs them; the comment filters what they find. The recording (86 codes, four formats) is the same. In the playground an example can be one program out of a folder whose programs share a stylesheet: there `css-unused-class` stays out.

### Phase 3: duplication and structure (built 2027-01-01)

1. **Duplication**: D9, compared by the AST. Not for repeats of one single operation (`repeated-operations`). The longest repeat is reported once, at its first place, with the other places and the values that would become parameters.
2. **Files that nobody uses**: layouts, stylesheets, locales, pictures, sound, video and captions below the directory of a program that no program reaches (`unused-file`; no libraries: D5). Silent for a directory out of which an address is put together in code, and for a file that another text in the folder names.
3. **Actions in the wrong place**: the same action in two programs, or a public library action that one program uses (`same-action`, `action-for-one-program`). The last one only for a library that two or more files share.
4. **The graph**: programs, libraries and files, and who uses what, as text and JSON: `eligian project`. `eligian_project` has who uses each library and action (`libraries`).
5. **What a change touches**: for an action, a library or a file, the programs, timelines and events that reach it: `eligian project --touches <name or file>`, and `touches` of `eligian_project`.

Exit: `eligian check examples` reports the 13 repeats in the tour once. The picture of the success criterion is reported.

### Phase 4: complexity (built 2027-01-01)

1. What counts: operation calls, nesting and parameters of an action, and events of a timeline.
2. The limits: see D16 (`large-action`).
3. An overview of the project, the biggest ones first: the end of `eligian project`. Not in the answer of `eligian_project`, where it costs tokens in every call.

Exit: the examples are measured, and what is over the limit is something a person agrees is too big. Measured: `labelChapter6` (29) and `labelChapter7` (31) of the tour are over it, both flat lists of labels; the next one has 23. Nothing is nested deeper than 3 or has more than 5 parameters.

## 6. Open questions

- **Q3 (phase 3):** a quick fix that makes an action out of a duplicate, *Extract action*? Useful and much harder than removing something. Proposed: later.
- **Q4 (phase 1):** the setting in VS Code: one for each kind, as now (`eligian.validation.unused`).

## 7. Risks

- **Wrong warnings.** The one unused thing that the prototype found in the examples was in use. Every rule needs tests with the ways around a reference: `$operationdata`, names that are put together, host modules, the locale files. The thirteen examples are the first test, and what a rule reports there is looked at by hand.
- **CI of existing projects fails after an update**, when they use `--max-warnings 0` and have unused code. That is what D6 means, but it has to be at the top of the changelog, with how to silence it.
- **Phase 2 changes what nobody asked for.** Hence the recording first, and one check at a time.
- **The editor gets slower.** The rules that need the project run with a delay, as the separate checks do now, and only for what changed. The analysis of the tour, the largest program, takes 0.1 s (phase 1).
- **The language server sees another project than CI**: it knows the folder that is open, and CI the folder that is checked. What is reported in the editor about other files must say which folder it looked at.

## 8. Size

Phase 1 is the largest: the engine, the project and eight rules in four places. Phase 2 is medium, mostly careful. Phase 3 is medium. Phase 4 is small, after the limits are decided. Each phase goes out with a release of the CLI and the extension; Eligius needs no release.
