---
controller: NavigationController
status: recommended
card: "Renders a ul > li > a menu of the program's routes in the selected element, in route order. The text of an entry is the route's label \"…\", its label key \"…\" translated, or its name; unlisted routes are left out. A click navigates to the route and adds a history entry, like navigate to route. It needs routes in the program: declare them in the timeline bodies, route \"<name>\" at <time>."
---

## Call

The call takes no arguments: the menu comes from the `route` lines of the timeline bodies.

```eligian probe
languages {
  * "en-US" "English"
}
styles "./probe.css"
layout "./probe-layout.html"
locales "./probe-locales.json"

timeline "Menu" in "#stage" using raf {
  route "intro" at 0s
  route "chapter-2" at 2s label "Chapter 2"
  route "chapter-3" at 4s label key "menu.chapter3"
  route "credits" at 6s unlisted
  on enter [
    selectElement("#panel")
    addController("NavigationController")
  ]
  on leave [
    with "#panel" { removeControllerFromElement("NavigationController") }
  ]
  at 0s..6s [ with "#box" { addClass("active") } ] [ with "#box" { removeClass("active") } ]
}
```

Read the output: `routes` is what the menu is rendered from. `intro` shows its name, `credits`
has `"menu": false` and gets no entry; it can still be navigated to.

## Instead

- Buttons of your own in the layout, one per chapter: `on click "<sel>" navigate to route "<name>"`
  for each; see `map-events-and-interactions`.

## Pitfalls

- Without routes in the program the menu is empty: `navigation-controller-without-routes`.
- A `label key "…"` route needs the `locales` import (and a `languages` block), like
  `LabelController`; the key is checked against that file.
