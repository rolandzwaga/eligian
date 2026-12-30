---
controller: CaptionsToggleController
status: recommended
card: "Switches the captions block of a video or audio timeline. aria-pressed says whether they show; data-state is showing, hidden or unavailable. The key sets aria-label. Attach it once in init."
---

## Call

```eligian probe
styles "./probe.css"
layout "./probe-layout.html"

init [
  with "#next" { addController("CaptionsToggleController") }
]

timeline "Film" in "#stage" using video from "./media/intro.mp4" {
  captions {
    "en-US" "./media/intro.en.vtt"
  }
  at 0s..5s target "#box" [ addClass("visible") ] [ removeClass("visible") ]
}
```

## Idioms

- Keep the button's text the same ("Captions") and show its state in CSS: `[aria-pressed="true"]`.
- Where there is nothing to caption: `[data-state="unavailable"] { display: none; }`.

## Pitfalls

- It does not switch a `SubtitlesController`.
