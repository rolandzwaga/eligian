---
operation: sendMessage
card: "Sends a declared message to the other presentations on the channel. Write send <message>(…) in its place: that checks the name and the arguments, and compiles to this operation."
---

## Example

```eligian probe
styles "./probe.css"
layout "./probe-layout.html"

message question(index: number) kept
channel "quiz-night"

timeline "main" in "#stage" using raf {
  at 0s..2s [ send question(1) ]
}
```

## Idioms

- `send question(1)` compiles to `sendMessage("question", [1])`. Use the statement; the operation
  itself checks nothing before it runs.
- The declaration, the channel and the other end: `map-messages`.

## Pitfalls

- Nothing says whether anybody received it, and the sender does not.
- A seek only sends messages that are declared as `kept`.
