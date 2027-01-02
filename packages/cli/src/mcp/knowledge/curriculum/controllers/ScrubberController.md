---
controller: ScrubberController
status: recommended
card: "Makes an input type=\"range\" show the position of the timeline and seek by dragging, touch and keys. A playing timeline waits while the handle is held and goes on after it. It follows the duration on a timeline switch, and sets the CSS variable --progress (0 to 1) for the part that has played. Attach it once in init. For a bar without a handle there is ProgressbarController."
---

## Call

The arguments are optional and positional: `translationKey` (the text for a screen reader, with
the placeholders of `PositionTextController`), `step` (seconds per arrow key, default 1) and
`pageStep` (seconds per Page Up or Page Down, default 10).

```eligian probe
styles "./probe.css"
layout "./probe-layout.html"

init [
  with "#position" { addController("ScrubberController") }
]

timeline "Story" in "#stage" using raf {
  at 0s..5s target "#box" [ addClass("visible") ] [ removeClass("visible") ]
}
```

In a real layout the element is `<input type="range" id="bar" aria-label="Position">`.

## Idioms

- The part that has played: `#bar { background: linear-gradient(gold, gold) 0 / calc(var(--progress) * 100%) 100% no-repeat; }`.
- Leave out `min`, `max` and `value`: the controller sets them.

## Pitfalls

- While the slider has the focus, also after a drag, the arrow keys, Home, End, Page Up and Page
  Down move the slider only: `on key "ArrowRight" …` and a keyboard timeline do not see them. All
  other keys, such as space, work as always.
