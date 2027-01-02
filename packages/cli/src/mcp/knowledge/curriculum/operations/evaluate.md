---
operation: evaluate
card: "Works out expressions while playing: evaluate({expressions: {name: \"expression\"}}) puts each value in the operation data under its name. You do not write it: `n + 1`, `!visible` and `a > b` in an argument or a const of an action compile to it."
---

## Example

```eligian probe
styles "./probe.css"
layout "./probe-layout.html"

action lap(n: number, of: number) [
  const last = n >= of
  selectElement("#box")
  setElementText("Lap " + (n + 1) + " of " + of)
  setElementAttributes({ "data-last": @last })
]

timeline "main" in "#stage" using raf {
  at 0s..2s lap(0, 3)
  at 2s..4s lap(1, 3)
}
```

## Idioms

- Write the expression where its value goes: `setElementText(n * 25)`,
  `setData({ "$globaldata.points": $globaldata.points + 1 })`, `show(@@loopIndex + 1)`.
- A default: `$globaldata.name || "nobody"`. `||` and `&&` give one of their sides here; in an
  `if` they are true or false.

## Pitfalls

- Arithmetic is with numbers. A text with a number in it counts as that number, one without
  gives `NaN`. `+` joins when one side is known to be a text (`"Lap " + n`).
- In the text of a raw `evaluate`, `+` always adds and `~` joins, texts are in quotes, and names
  are chains: `evaluate({ next: "$operationdata.n + 1" })`. Write an expression instead.
