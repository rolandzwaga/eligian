---
id: findings
title: "Findings: solve them"
kind: workflow
use_cases:
  - "silence a warning"
see:
  - "diagnostics"
  - "verification-ladder"
card: "Correct the cause of every error and warning. Silencing is no fix."
---

# Findings: solve them

The goal is always a valid Eligian program. `eligian_check` reports a finding because something will fail, do nothing, or do something else than the source says. A program that only looks valid, because its findings are hidden, is not done.

## What a finding means

| Severity | What it says |
|---|---|
| `error` | The engine refuses it or does nothing with it, or the program does not compile. It is never fine as it is |
| `warning` | It runs, and very probably not as you meant. 0 warnings is the norm |
| `info`, `hint` | Something to look at. It does not hold you up |

## How to solve one

1. Read the message, then `fix` and `suggestions`. A `quickFix` is the exact edit. `diagnostics` explains every code.
2. Ask what the program should do there, and write that. A name that does not exist is a typo, or something that you still have to add to the layout, the CSS, the locales or the host module.
3. Correct the cause, not the place of the message: an argument can be wrong because the parameter is, an `if` because of what sets the value.
4. Correct all findings in one edit, then check again.

These are not solutions, although they make a finding go away:

- a comment that silences it, or `lint: false`, `review: false`, a higher `maxWarnings`, or a `--no-…` option of the CLI;
- removing the operation, the annotation or the event that it is about, when the presentation needs it;
- hiding a value from the check, such as a selector that is put together from parts, or a detour through `$globaldata`.

When you cannot find the cause, look at what the program compiles to (`eligian_compile` with `explain: true`), or tell the user what you tried. Do not silence it to go on.

## When a finding may stay

Two cases only, and both are for the user to decide, so ask first:

- **It is not true.** The check cannot see something: a page of the user's own adds the element, or sets the data. It is also a bug to report when Eligian could have known.
- **It is meant to be so.** An animation that goes on after its event, or an action that is kept for later.

Then a comment goes on the line directly above, with the code and the reason:

```eligian
// eligian-ignore unused-action -- the host module starts it
action celebrate() [ selectElement("#title") addClass("on") ]
```

It counts for that line and that code alone. Most errors cannot be silenced: the engine refuses what they are about. The few that can need a reason, and without one the comment is `ignore-invalid`. A comment without use is `ignore-unused`: remove it.

`eligian_check` and `eligian_verify` list everything that is hidden in `silenced`. Tell the user what is in it, and why, when you say that you are done.
