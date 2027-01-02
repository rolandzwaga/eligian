---
controller: LanguageController
status: recommended
card: "Makes the buttons in the selected element choose the language: <button value=\"nl-NL\">. A click switches every label, and the button of the current language gets aria-current=\"true\". It takes no arguments. With it, a bundle and eligian dev also remember the choice, in the address (?lang=nl) and for the next visit, and keep the lang of the page right."
---

## Call

Select the element that holds the buttons, once in `init`:

```eligian probe
languages {
  * "en-US" "English"
    "nl-NL" "Nederlands"
}
styles "./probe.css"
layout "./probe-layout.html"
locales "./probe-locales.json"

init [
  with "#languages" { addController("LanguageController") }
]

timeline "Main" in "#stage" using raf {
  at 0s..5s target "#box" [ addClass("visible") ] [ removeClass("visible") ]
}
```

The layout has one button per language, each with the `lang` of its own text:
`<button type="button" value="nl-NL" lang="nl">Nederlands</button>`.

## Idioms

- Mark the current button in CSS: `#languages [aria-current="true"] { font-weight: 700; }`.
- A switch that also changes something else: an `on event "language-change"` action.

## Pitfalls

- The `value` is a code of the `languages` block that has texts in the locales file.
- Page title and description stay as they are: change them in a host module.
