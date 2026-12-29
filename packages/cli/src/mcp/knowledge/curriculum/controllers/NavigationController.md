---
controller: NavigationController
status: recommended
card: "Makes a menu of the program's routes in the selected element, in route order: the elements in it that have data-route=\"<route>\", or copies of an itemTemplate, or by default a ul > li > a list. Pass play = true in a hub, or a chapter opened from an ended timeline stays stopped. The text of an entry is the route's label \"…\", its label key \"…\" translated, or its name; unlisted routes are left out. A click navigates to the route and adds a history entry, like navigate to route. It needs routes in the program: declare them in the timeline bodies, route \"<name>\" at <time>."
---

## Call

The menu comes from the `route` lines of the timeline bodies. The arguments are optional and
positional, `addController("NavigationController", play, itemTemplate, currentClass)`:

- `play` (default `false`): a click plays from the route, whatever the play state is. Without it
  the click keeps the play state.
- `itemTemplate`: the HTML of one entry (one root element), a string or an `html` import
  (`@item`), with `data-route-link` (the element to click; default the root), `data-route-label`
  (gets the text) and `data-route-index` (gets the position, from 1).
- `currentClass` (default `current-menu-item`): the class of the current route's entry, which also
  gets `aria-current="page"`.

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
    addController("NavigationController", true)
  ]
  on leave [
    with "#panel" { removeControllerFromElement("NavigationController") }
  ]
  at 0s..6s [ with "#box" { addClass("active") } ] [ with "#box" { removeClass("active") } ]
}
```

Read the output: `routes` is what the menu is rendered from. `intro` shows its name, `credits`
has `"menu": false` and gets no entry; it can still be navigated to.

## Your own markup

When the selected element contains elements with `data-route`, those are the menu and nothing is
rendered. In the layout, with `with "#cards" { addController("NavigationController", true) }`:

```html
<nav id="cards" aria-label="Chapters">
  <button type="button" class="card" data-route="intro"><span>01</span> <b data-route-label></b></button>
  <button type="button" class="card" data-route="credits"><span>02</span> <b>My own text</b></button>
</nav>
```

Only `data-route-label` elements get text. An `unlisted` route may be named too.

## Instead

- Buttons of your own in the layout, one per chapter: `on click "<sel>" navigate to route "<name>"`
  for each, with the suffix `play` in a hub; see
  `map-events-and-interactions`.

## Pitfalls

- A `data-route` that names no route fails at runtime, when the controller is attached; `check`
  warns `route-menu-unknown-route`.
- `check` reports a literal argument of the wrong type (`parameter_type`) and a `currentClass` that
  is not in the imported CSS (`unknown_css_class`).
- Without routes in the program the menu is empty: `navigation-controller-without-routes`.
- A `label key "…"` route needs the `locales` import (and a `languages` block), like
  `LabelController`; the key is checked against that file.

Routes, URLs and history: `map-routes`.
