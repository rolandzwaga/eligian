---
operation: calc
card: "One calculation with two numbers: calc(left, right, operator) with operator one of + - * / % **, the result in calculationResult. You rarely need it: write the expression where the value goes, `setElementText(n + 1)`."
---

## Example

```eligian probe
styles "./probe.css"
layout "./probe-layout.html"

action total(price: number, count: number) [
  calc(price, count, "*")
  selectElement("#box")
  setElementContent($operationdata.calculationResult)
]

action sameTotal(price: number, count: number) [
  selectElement("#box")
  setElementContent(price * count)
]

timeline "main" in "#stage" using raf {
  at 0s..2s total(3, 4)
  at 2s..4s sameTotal(3, 4)
}
```

## Idioms

- Write the expression itself, as `sameTotal` does: in an argument, a `const` or a condition
  (`map-control-flow-and-data`). `calc` is for an operator that is only known while playing.

## Pitfalls

- A text with a number in it counts as that number; one without gives `NaN`, with no error. A
  string literal is a type error in `check` (`parameter_type`).
- An operator outside the six throws at runtime.
- Each `calc` overwrites `calculationResult`; use the result before the next one.
