---
controller: PositionTextController
status: recommended
card: "Writes the position of the timeline as text in the selected element: 1:05 by default, or a format such as \"{{position}} / {{duration}}\". It follows playing, seeks and timeline switches, and with a translation key the language too. Attach it once in init. Never write the time with an event per second."
---

## Call

The arguments are optional and positional: `format` and `translationKey` (a text of the locales
file with the same placeholders).

| Placeholder | Shows |
|---|---|
| `{{position}}`, `{{duration}}` | minutes and seconds: `1:05` |
| `{{seconds}}`, `{{total}}` | whole seconds: `65` |
| `{{tenths}}`, `{{totalTenths}}` | with one decimal: `65.3` |

```eligian probe
styles "./probe.css"
layout "./probe-layout.html"

init [
  with "#title" { addController("PositionTextController", "{{position}} / {{duration}}") }
]

timeline "Story" in "#stage" using raf {
  at 0s..5s target "#box" [ addClass("visible") ] [ removeClass("visible") ]
}
```

## Pitfalls

- The text is plain text: markup in a format is shown, not rendered.
- The controller replaces the content of its element: give the time an element of its own.
