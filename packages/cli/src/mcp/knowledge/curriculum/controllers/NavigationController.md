---
controller: NavigationController
status: do-not-use
card: "Do not use yet: since Eligius 4.5 it renders a menu of the configuration's routes. A program declares routes in a timeline body (route \"<name>\" at <time>), but no Eligian verb navigates to one yet, so switch timelines with the navigate interactions (on click \"<sel>\" navigate \"<timeline>\")."
---

## Instead

- `on click "#next" navigate "Chapter 2"` (and `on key "right" navigate …`) switches timelines,
  optionally `at` a position; see `map-events-and-interactions`.
- A menu of chapters: one button per chapter, each with its own `navigate` interaction.

## Call

The call takes no arguments. Since Eligius 4.5 the controller renders a `ul > li > a` menu of
the engine's routes in the selected element, highlights the current route and navigates on a
click; the `navigationData` / `roots` json of earlier releases is gone:

```eligian probe
styles "./probe.css"
layout "./probe-layout.html"

timeline "Menu" in "#stage" using raf {
  on enter [
    selectElement("#panel")
    addController("NavigationController")
  ]
  on leave [
    with "#panel" { removeControllerFromElement("NavigationController") }
  ]
}
```

## Pitfalls

- Without routes in the configuration the menu has no entries; routes come from
  `route "<name>" at <time>` lines in timeline bodies.
