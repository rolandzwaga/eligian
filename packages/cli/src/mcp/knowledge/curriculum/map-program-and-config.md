---
id: map-program-and-config
title: "Program and configuration"
kind: mapping
use_cases:
  - "program structure"
  - "where does a declaration go in the compiled JSON"
see:
  - "config-shape"
  - "map-imports-and-assets"
  - "map-timeline-and-providers"
  - "map-routes"
card: "One program → one Eligius configuration: where each declaration lands."
---

## Program or library

An `.eligian` file is one of two kinds:

- a **library**: `library <name>`, then library imports and actions only (no timelines, no
  constants). It is not compiled on its own (`compile` refuses it); its actions enter the
  configuration of every program that imports them (`map-imports-and-assets`).
- a **program**: everything else. One program compiles to one Eligius configuration.

```
languages { ... }                      optional; first when present
<imports>                              layout, styles, locales, named assets, libraries, extensions
const / action / endable action /
on event … action / timeline           any order, any number
```

A program needs at least one timeline (`check` reports `timeline-required`).

## Where each declaration lands

| Eligian | In the configuration |
| --- | --- |
| `timeline "<name>" …` | one entry of `timelines`, in source order; the first declared is the entry timeline |
| `route "<name>" at <time> …` | one entry of `routes`, in program order (`map-routes`) |
| `at …`, `sequence`, `stagger` | the `timelineActions` of their timeline, named `timeline-action-<start>-<end>` |
| `on enter` / `on leave` | one timeline action `timeline-lifecycle`, `duration: { start: 0 }` (no end) |
| `action` / `endable action` | one entry of `actions` each; callers refer to it by name |
| `on click … navigate`, `play`, `seek`, … | a generated entry of `actions` (`__nav__…`, `__on__…`) |
| `on click … navigate to route "<name>"` | a generated entry of `actions` (`__route__<name>`), one per route name, running `navigateToRoute` |
| `on event "<name>" action …`, `on message <message> action …` | one entry of `eventActions` |
| `channel "<name>"` and every `message` | `messages`: the channel and the declarations (`map-messages`) |
| program-level `const` | folded into every use at compile time (see below) |
| `tween` or `runChoreography` in a timeline | the init action `init-gsap` with one `loadGsap`, unless the `init` block has one (`map-gsap-animations`) |
| `init [ … ] [ … ]` | the init action `init`, after `init-globaldata` and `init-gsap` (`initActions`) |
| `layout "<file>"` | `layoutTemplate`, the file's HTML |
| `styles "<file>"` | `cssFiles`, the path as written |
| `languages`, `locales` | `language`, `availableLanguages`, `locales` (`map-locales-and-languages`) |
| `extensions "<file>" { … }` | nothing in the JSON: `--bundle`, `dev` and `smoke` load the module beside it |

Without a `layout` import, `layoutTemplate` holds only the timeline containers. Everything the
compiler fills in by itself (engine, container selector, provider settings, random ids) is in
`config-shape`.

## Constants are compile-time

A program-level `const` whose value the compiler can compute (literals, objects, arrays,
arithmetic and string `+` over other constants, written `@other`) never reaches the JSON:
every `@name` is replaced by its value. A time constant (`const beat = 2s`) works in times
(`at 0s for @beat`) and as an argument that is a time (`wait(@beat)` compiles to 2000). Only a `const` whose value depends on runtime data becomes a `setData`
in the init action `init-globaldata` (`initActions`), read back as `$globaldata.<name>`.
Inside an action, a `const` is folded the same way; one that is not constant becomes
`setVariable`, read as `@name` (`$scope.variables.<name>`).

## Operations live in blocks

A timeline event runs an action call, a `[ … ]` block, or an `if` / `for`. A bare operation
directly after `at …` is an error (`operation-in-timeline-event`): write
`at 0s..2s [ broadcastEvent(…) ]` or call an action.

```eligian probe
styles "./probe.css"
layout "./probe-layout.html"

const welcome = "Welcome"
const beat = 2s

action greet(text: string) [
  selectElement("#title")
  setElementContent(text)
]

timeline "Intro" in "#stage" using raf {
  on enter [ on click "#next" navigate "Outro" ]
  on leave [ with "#next" { removeControllerFromElement("DOMEventListenerController") } ]
  at 0s for @beat greet(@welcome)
}

timeline "Outro" in "#stage" using raf {
  at 0s..3s target "#box" [ addClass("visible") ] [ removeClass("visible") ]
}
```

Read the output:

- `actions` holds `greet` and the generated `__nav__outro_…` action that broadcasts
  `request-timeline-uri` with `["Outro", 0]`; the click listener in `Intro`'s lifecycle action
  names it.
- `timelines` lists `Intro` first (the entry) and `Outro` second, keyed by uri (the name, for
  `raf`).
- `@welcome` became `"Welcome"` in `startAction`'s `actionOperationData`, and `@beat` became the
  range `0`–`2`. No `initActions`: every constant folded.
- `Intro`'s lifecycle action has `{ start: 0 }` and no end; its duration is the last end (2).

## The init block

`init [ start ] [ end ]` at program level holds work done once per engine, outside every
timeline. The start list runs once in `engine.init()`, which waits for it before the first
timeline starts; the optional end list runs once in `destroy()`. Neither runs again on stop,
loop, seek or a timeline switch. A program has at most one (`duplicate-init-block`); a library
has none. The lists follow the rules of an action body, except that `animateParameter` is an
error there: nothing advances a frame parameter outside a timeline.

```eligian probe
styles "./probe.css"
layout "./probe-layout.html"

init [
  selectElement("#stage")
  addClass("active")
] [
  selectElement("#stage")
  removeClass("active")
]

timeline "Intro" in "#stage" using raf {
  at 0s..2s [ selectElement("#box") ]
}
```

Read the output: `initActions` holds `init` and no `init-globaldata`, since no constant needs
runtime globals. The end list needs its own `selectElement`: `check` reads each list on its
own and reports a missing `selectedElement` otherwise.

## Rules

- Do not edit the compiled JSON. Change the source and compile again; `eligian_compile` shows
  one timeline or action as a fragment like the one above.
- Declare the entry timeline first: the engine starts `timelines[0]`.
- Set up once in `init`, not in a timeline from 0s: a timeline action runs again on every loop
  and backward seek.
- Keep program-level constants for values you repeat (texts, selectors, times). A constant is not
  a variable: nothing can change it at runtime. For data that changes, use operations that
  write `$globaldata` (`setGlobalData`) or the operation data.
- Action, event action and generated names share one namespace in Eligius: two entries with the
  same name are rejected (`check` reports it before the engine does).
