---
id: map-gsap-animations
title: "GSAP animations: tween, choreographies and Flip"
kind: mapping
use_cases:
  - "animate with GSAP"
  - "an animation that follows pause and seek"
  - "a choreographed sequence of steps"
  - "morph elements between two views"
see:
  - "host-modules-contract"
  - "css-conventions"
  - "map-program-and-config"
  - "runtime-state-pitfalls"
card: "tween(from, to) and runChoreography(name, options) animate the selection on the timeline's clock; Flip morphs across navigations through the host module's setup."
---

## Which one

| You want | Use |
| --- | --- |
| a state change that eases once (show, hide, highlight) | a class with a CSS `transition` (`css-conventions`) |
| an animation that is right at every position: pause, scrub, seek back, loop | `tween` |
| several steps in sequence, per-element logic, GSAP plugins | a `choreography` in the host module |
| elements that move and resize from one view to the next | Flip, connected in the host module's `setup` |

GSAP is not part of Eligius or Eligian: the presentation's project installs it with
`npm install gsap`. Without it `check` warns `gsap-not-installed`, and the presentation still plays,
without these animations.

## tween

```eligian probe
styles "./probe.css"
layout "./probe-layout.html"

timeline "Tweens" in "#stage" using raf {
  at 0s..2s target "#title" [
    tween({ autoAlpha: 0, y: -40, ease: "power2.out" })
  ]
  at 2s..4s target "#panel" [
    tween(null, { x: 120, repeat: 1, yoyo: true, duration: 1 })
  ]
}
```

Read the output: the unused side is left out of the operation data (`tween(null, …)` has no `from`),
and the compiler adds the init action `init-gsap` with one `loadGsap`, so GSAP is there before
anything is shown. A `loadGsap()` in your own `init` block replaces it.

- `tween(from)` animates **from** these values to the element's own style; `tween(null, to)` animates
  from the own style **to** these values; `tween(from, to)` between the two.
- Write it in the **start** operations of a timed event, on the current selection. In an `action`,
  also one a timed event calls, and in end operations it does not work (`eligius-E340`).
- The clock is the number of seconds since the event starts. Without `duration` the tween lasts as
  long as the event. An open event (`at 5s..`) needs a `duration` (`eligius-E341`).
- With both sides, the timing keys go in `to`: `duration`, `delay`, `ease`, `repeat`,
  `repeatDelay`, `yoyo`, `stagger`, `keyframes`, … One in `from` is an error (`eligius-E341`).
- Allowed vars: the timing keys, GSAP's transform names (`x`, `y`, `scale`, `rotation`, …),
  `autoAlpha`, camelCase CSS properties, CSS variables (`"--size"`) and `attr`. Callbacks and
  plugin keys such as `motionPath` are refused: those need a choreography.
- **When the event ends, the elements get back the style they had before it**, before the end
  operations run. So there is no exit animation in end operations: give the exit an event of its
  own (`at 6s..7s target "#title" [ tween(null, { autoAlpha: 0 }) ]`), and leave the lasting state
  to a class.
- One writer per property: when two active events tween the same property of an element, the one
  that started earlier is shown and the conflict is reported. A shorthand and its longhands count
  as the same property. A CSS `transition` on a tweened property fights it too.
- A one-sided tween reads the element's style when it is built. Give both sides when that style
  depends on another tweened element.

## A choreography

What `tween` cannot say in plain data goes in the host module. Declare it, export the class under
`choreographies`, and run it on the selection:

```eligian
extensions "./host.ts" {
  choreography Hop
}

timeline "main" in "#stage" using raf {
  at 1s..4s target ".card" [
    runChoreography("Hop", { height: 60 })
  ]
}
```

```js
class Hop {
  build({ gsap, elements, options, duration }) {
    const timeline = gsap.timeline();
    for (const element of elements) {
      timeline.to(element, { y: -options.height, duration: 0.3 }).to(element, { y: 0, duration: 0.3 });
    }
    return timeline;
  }
}
export const choreographies = { Hop };
```

- `build` gets `gsap`, `element` (the first), `elements`, `options` (a frozen copy, `{}` when not
  given) and `duration` (the event's length in seconds; undefined for an open event), and returns
  one GSAP tween or timeline.
- Same place as `tween`: start operations of a timed event. Everything is undone when it ends. An
  animation shorter than the event rests at its end, a longer one is cut off.
- Rules for `build`: no side effects; animate only the selected elements and what is inside them;
  every animation it creates is part of the returned one; no callbacks (they never fire); no two
  tweens that overlap in time on one property. It runs again after a language change.
- A choreography counts as writing every property of its elements and their descendants, so do not
  `tween` those at the same time.
- An undeclared name is `unknown-choreography`.

## Flip: morph between views

GSAP's Flip plugin moves and resizes elements from where they were to where they are. Eligius ships
a recipe that does it around every navigation (menu, deep link, Back). It is a source file to **copy**
into the project, not an import: `node_modules/eligius/src/recipes/gsap/flip-jumps.ts`. It needs
the engine, which the host module gets by declaring `setup`:

```eligian
extensions "./host.ts" {
  operation captureFlipState(selector?: string)
  operation playFlip(duration?: number, ease?: string)
  setup
}
```

```js
import { gsap } from 'gsap';
import { Flip } from 'gsap/Flip';
import { createFlipJumps } from './flip-jumps';

gsap.registerPlugin(Flip);
const flip = createFlipJumps({ Flip, vars: { duration: 0.6, ease: 'power2.inOut', absolute: true } });

export const operations = flip.operations;
export function setup({ engine, eventbus }) {
  flip.connect(engine);
  eventbus.on('language-change', () => flip.finish());
}
```

- `setup({ engine, eventbus })` runs for every engine, after it is created and before
  `engine.init()`, so a deep link morphs too. It is synchronous.
- Mark the elements with `data-flip-id="…"` in the layout; the same id before and after the jump is
  the same thing on screen.
- Without a navigation, put the two operations around the change:
  `captureFlipState() addClass("focused") playFlip(0.5)`. Everything between them must be
  synchronous.
- Flip and a `tween` must not animate the same element: flip a wrapper, tween a child.
- In a flex or grid layout pass `absolute: true` or `scale: true`.
- A Flip runs on the wall clock, not on the timeline: it goes on while the engine is paused.

`examples/gsap-animations` in the Eligian repository uses all three.

## Where it runs

- **Bundle and `eligian dev`**: the project's GSAP is bundled, one copy for Eligius and the host
  module.
- **VS Code preview**: the same in a trusted workspace; in an untrusted one the animations are left
  out.
- **`eligian smoke`**: tweens and choreographies run with the project's GSAP; `determinism` compares
  a Flip where it ends.

## The licence of GSAP

This is a reading of the licence text, not legal advice. GSAP is not open source. The application
installs it under Webflow's ["Standard no charge" licence](https://gsap.com/standard-license), which
allows commercial use, all plugins included. It prohibits, without written consent, use in tools that
let users build visual animations without code: a visual editor that authors GSAP animations needs its
own licence check. A bundle that Eligian makes is part of a website, which the licence permits.
