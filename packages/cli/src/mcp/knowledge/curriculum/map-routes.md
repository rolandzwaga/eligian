---
id: map-routes
title: "Routes and deep links"
kind: mapping
use_cases:
  - "deep link"
  - "navigate to route"
  - "browser back button"
  - "link to a chapter"
  - "chapter menu"
see:
  - "runtime-engine-lifecycle"
  - "map-events-and-interactions"
  - "map-controllers"
card: "A route names a place: #/<name> opens it, navigate to route goes there, Back returns. A jump shows only what covers its position."
---

## Declare a route

A route is a named position on a timeline. It stands in the timeline body, next to the events:

```
route "<name>" at <time> (label "<text>" | label key "<key>" | unlisted)?
```

- The name goes into the URL as it is: letters, digits, `.`, `_`, `~` and `-`, starting with a
  letter or a digit. Names are unique in the whole program.
- The time is resolved at compile time: literals, constants, relative times and the marks and
  labels of the same timeline (`at closing.start`).
- `label` is the text of the route in a menu, `label key` a key of the `locales` file. Without
  either the menu shows the name. `unlisted` keeps the route out of a rendered menu; its URL and
  navigation still work.
- The first route of the program is the home route: a page opened with an unknown name in the URL
  goes there. Put it at `0s` of the first timeline.

The compiled configuration gets `routes`, in program order: `name`, `timelineUri`, `position`, and
`label`, `translationKey` or `menu: false`. A program without routes has no `routes`.

```eligian probe
styles "./probe.css"
layout "./probe-layout.html"

timeline "Hub" in "#stage" using raf {
  route "hub" at 0s unlisted
  on enter [
    with "#panel" { addController("NavigationController", true) }
    on key "right" navigate to route "chapter-1" play
  ]
  on leave [
    with "#panel" { removeControllerFromElement("NavigationController") }
    with "#stage" { removeControllerFromElement("KeyboardController") }
  ]
}

timeline "Chapter 1" in "#stage" using raf {
  route "chapter-1" at 0s label "Chapter 1"
  route "summary" at closing.start label "Summary"
  on enter [
    on click "#next" navigate to route "hub"
    on key "space" toggle
  ]
  on leave [
    with "#next" { removeControllerFromElement("DOMEventListenerController") }
    with "#stage" { removeControllerFromElement("KeyboardController") }
  ]
  at 0s.. target "#title" [ addClass("visible") ] [ removeClass("visible") ]
  at 4s..6s as closing target "#box" [ addClass("active") ] [ removeClass("active") ]
}
```

Read the output: `summary` has the position 4, the resolved `closing.start`, and `hub` has
`"menu": false`. Each `navigate to route` became an action `__route__...` that runs
`navigateToRoute`; the one with the suffix has `play: true`.

## Navigate to a route

- `on click "<sel>" navigate to route "<name>"` (or `on key "<keys>" …`) goes to the route, on any
  timeline. It keeps the play state: a playing presentation plays on, a stopped, paused or ended
  one does not start.
- The suffix `play` plays from the route, whatever the play state is.
- `navigateToRoute("<name>", true)` is the same as an operation, for an action of your own.

A hub with only `on enter` / `on leave` ends at once, so every click in it comes from a stopped
presentation. `check` warns `route-navigation-stays-stopped` there, for the verb without `play` and
for a menu whose `play` is left out or false. A "next" button pressed after a chapter has ended
leaves the next chapter stopped in the same way, and `check` cannot see that: give it the suffix
too.

## The route menu

`addController("NavigationController", true)` makes the selected element a menu; `true` is its
`play`. It has two usual forms:

- **Rendered**: it adds a list to the element, one link per route that is not `unlisted`.
- **Your own markup**: when the element contains elements with `data-route="<name>"`, those are the
  entries and nothing is rendered. An element with `data-route-label` inside one gets the route's
  text.

```html
<div id="cards">
  <button data-route="chapter-1"><b data-route-label></b></button>
  <button data-route="summary">The short version</button>
</div>
```

A `data-route` that names no route makes the controller fail when it is attached; `check` warns
`route-menu-unknown-route`. The entry of the current route has the class `current-menu-item`. For
entries from an HTML template, or another class, see `NavigationController` in the `controllers`
chunk.

## URL and history

With routes in the program, the bundle and `eligian dev` follow and write the URL hash:
`presentation.html#/chapter-1` opens that chapter. Without a hash the presentation starts at `0s`
of the first timeline. The preview and `eligian smoke` do not use the URL.

- Only navigation by the user (a click or a key on the verb or the menu) adds a history entry, so
  Back returns to where the user was.
- `navigate "<timeline>"` replaces the current entry, so Back does not return to the place it left.
- Neither playback across a route nor a seek adds a history entry; they only update the hash.
- Following the URL (Back, Forward, a link, a typed address) keeps the play state, whatever the
  `play` options say. So Back to a chapter from an ended hub leaves the chapter stopped at its
  start. Give each chapter `on key "space" toggle`, or a play button, to start it.

## What a deep link shows

A jump to a route does not play what came before it. On screen is only what `on enter`, an open
range (`at 0s.. [ … ] [ … ]`) or an event that covers the route's position put there. The
blocks of an event that ended earlier have not run.

Wrong: the title appears at `0s..2s` and stays by accident; a visitor of `#/summary` never sees it.

```eligian
layout "./layout.html"
styles "./styles.css"

timeline "Hub" in "#hub" using raf {
  route "hub" at 0s unlisted
  on enter [ on click "#go" navigate to route "summary" play ]
  on leave [ with "#go" { removeControllerFromElement("DOMEventListenerController") } ]
}

timeline "Chapter" in "#chapter" using raf {
  route "summary" at 4s label "Summary"
  on leave [ with "#title" { removeClass("in") } ]
  at 0s..2s [ selectElement("#title") addClass("in") ] [ ]
  at 4s..6s [ selectElement("#text") addClass("in") ] [ selectElement("#text") removeClass("in") ]
}
```

Right: the title is in an open range, which covers every later position.

```eligian
layout "./layout.html"
styles "./styles.css"

timeline "Hub" in "#hub" using raf {
  route "hub" at 0s unlisted
  on enter [ on click "#go" navigate to route "summary" play ]
  on leave [ with "#go" { removeControllerFromElement("DOMEventListenerController") } ]
}

timeline "Chapter" in "#chapter" using raf {
  route "summary" at 4s label "Summary"
  at 0s.. [ selectElement("#title") addClass("in") ] [ selectElement("#title") removeClass("in") ]
  at 4s..6s [ selectElement("#text") addClass("in") ] [ selectElement("#text") removeClass("in") ]
}
```

`check` and a plain smoke run pass both. `eligian smoke --determinism` also jumps to each route on
a fresh engine and reports the wrong one as `position-nondeterministic`: the class is
`absent after the route path`.

## Smoke-play a program with a menu

A run with `timelines` (`eligian_smoke`; `--timeline` on the command line) leaves out the routes of
the timelines it does not name. A layout whose `data-route` names one of those then fails with
`names an unknown route` when the menu is attached, although the program is correct. Name the hub
and every timeline of its menu, or run the whole program.
