---
controller: PlayToggleController
status: recommended
card: "Makes the selected buttons play and pause, and shows the state on them: data-state is playing, paused or ended. At the end a click plays from the start. Its three optional translation keys (play, pause, replay) set aria-label, which follows the language. Attach it once in init. Do not add on click \"#play\" toggle as well: the button would toggle twice."
---

## Call

The arguments are optional and positional: `playTranslationKey`, `pauseTranslationKey`,
`replayTranslationKey`. One controller serves every button that is selected.

```eligian probe
styles "./probe.css"
layout "./probe-layout.html"

init [
  with "#next" { addController("PlayToggleController") }
]

timeline "Story" in "#stage" using raf {
  at 0s..5s target "#box" [ addClass("visible") ] [ removeClass("visible") ]
}
```

## Idioms

- Use `<button type="button">` with both icons in it, and let CSS choose:
  `[data-state="playing"] .icon-play { display: none; }`.
- Without translation keys the button keeps its own `aria-label`, so write one that is always
  true, such as `aria-label="Play or pause"`.
- `on key "space" toggle` may stay: one press toggles once, also when the button has the focus.

## Pitfalls

- A stopped timeline, and one that has not started, is `paused`.
