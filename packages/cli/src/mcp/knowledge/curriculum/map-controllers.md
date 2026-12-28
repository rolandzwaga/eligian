---
id: map-controllers
title: "Controllers"
kind: mapping
use_cases:
  - "addController"
  - "play button, slider, clock that shows the time, language picker"
see:
  - "controllers"
  - "map-events-and-interactions"
  - "map-routes"
card: "addController attaches; the engine never detaches: remove in on leave."
---

## Attach, then detach

A controller attaches to the selected element and stays there until it is removed. The
`addController` statement is Eligian sugar:

```
selectElement("<selector>")
addController("<ControllerName>", <parameter 1>, <parameter 2>, ...)
```

It compiles to `getControllerInstance` with the controller's name, then
`addControllerToElement` with each argument stored under its parameter name. The parameters
are positional, in the order the `controllers` chunk lists for each controller; `check` reports
an unknown controller, a missing required parameter, too many arguments and a literal of the
wrong type.

`removeControllerFromElement("<ControllerName>")` removes one controller of that name from the
selected element. Controllers are not detached when the timeline changes, so the pattern is:

- attach in `on enter` (or in the start list of a covering range);
- remove in `on leave` (or in the matching end list), on the same element, once per controller
  attached. `with "<selector>" { ... }` selects and runs the removals in one statement.

`check` reports a timeline whose `on enter` and `on leave` do not balance as
`controller-imbalance`, with a quick fix that inserts the missing removals.

## Listener controllers run actions by name

`DOMEventListenerController` (a DOM event) and `KeyboardController` (keys) take an `actions`
list of action names. Each listed action starts with a copy of `actionOperationData` plus
`eventTarget` (and `eventKey` for keys); they run in order, each receiving the data the previous
one returned. By default the start operations run; the prefix `end:` runs the end operations of
an endable action instead. That gives a hover pair without any timeline range:

```eligian probe
styles "./probe.css"
layout "./probe-layout.html"

endable action spotlight(selector: string) [
  selectElement(selector)
  addClass("highlight")
] [
  selectElement(selector)
  removeClass("highlight")
]

timeline "Hover" in "#stage" using raf {
  on enter [
    selectElement("#box")
    addController("DOMEventListenerController", "mouseenter", ["spotlight"], { selector: "#title" })
    addController("DOMEventListenerController", "mouseleave", ["end:spotlight"], { selector: "#title" })
  ]
  on leave [
    with "#box" {
      removeControllerFromElement("DOMEventListenerController")
      removeControllerFromElement("DOMEventListenerController")
    }
  ]
}
```

Read the output: the lifecycle action selects `#box` once and attaches two listeners (the
selection persists between them); `on leave` removes both. The `on click` / `on key`
interactions of `map-events-and-interactions` generate exactly these operations for you;
write `addController` yourself when you need several actions in one listener, the `end:`
prefix, `actionOperationData`, or a controller with no interaction syntax.

## KeyboardController precedence

The KeyboardController metadata of the installed Eligius states: presses in `input`, `select`,
`textarea` and contenteditable elements are ignored, but a slider (`<input type="range">`) only
keeps the arrow keys, Home, End, Page Up and Page Down; a held key runs the actions once; when the
keys include the engine's play toggle hotkey (space by default) or a key its KeyboardStepSource
binds (the arrow keys, `home`, `end`), the controller wins and playback is not toggled or
stepped. With `scope` `"element"` the keys only work while the focus is inside the selected
element.

## Status

- `LottieController`: **constrained**; `lottie-web` is an optional peer dependency of Eligius
  that the Eligian CLI does not ship.
- `CanvasController` and `PinnedLabelController` need a renderer in a host module
  (`map-canvas-rendering`), `NavigationController` needs routes in the program (`map-routes`).
- The others work as they are; the `controllers` chunk has what each one needs.

## Controls that serve every timeline

A play button (`PlayToggleController`), a slider (`ScrubberController`), a clock
(`PositionTextController`) and a language picker (`LanguageController`) go on elements outside the
views. Attach them once in `init` and never remove them: they follow the
engine through every timeline switch.

```
init [
  with "#play" { addController("PlayToggleController") }
  with "#bar" { addController("ScrubberController") }
  with "#time" { addController("PositionTextController", "{{position}} / {{duration}}") }
  with "#languages" { addController("LanguageController") }
]
```

Do not write these as host controllers.

## CSS that follows the timeline

`CssParameterController` lets the timeline write CSS variables on its element. Attach it once in
`init` too, under a name, and move the variable with `animateParameter`:

```
init [
  with "#race" { addController("CssParameterController", "race") }
]
```

`animateParameter("race", "hare", 0, 232)` in a range then sets `--hare` on `#race` in every
frame, and the stylesheet draws it: `translate: calc(var(--hare) * 1px)`.
