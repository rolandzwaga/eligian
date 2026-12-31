---
id: map-messages
title: "Messages between presentations"
kind: mapping
use_cases:
  - "audience answers on their phones"
  - "second screen or remote control"
  - "two presentations that talk to each other"
see:
  - "map-event-actions"
  - "map-events-and-interactions"
  - "map-program-and-config"
card: "message, channel, send, on message: programs in several windows that talk."
---

## The pattern

Declare the messages in a library, and import them in every program that takes part:

```
library quiz
message vote(answer: string)
message question(index: number) kept
```

```
import { vote, question } from "./quiz.eligian"
channel "quiz-night"
on message question action show(index) [ … ]
… on click "#a" send vote("A")
```

- `message <name>(<name>: string | number | boolean, …)`: every argument has a type. No objects or
  arrays: send an index or an id, and let both programs know what it means.
- `channel "<name>"`: once per program, the same name in each. Sending or receiving without it is
  `message-without-channel`.
- `send <message>(…)`: a statement in any block or action, and a verb of `on click` and `on key`.
  As a verb it takes only literals and constants, like `run`.
- `on message <message> action <name>(<parameters>)`: top level, like `on event`. It starts with
  only its arguments, so it selects its own element.

A program can also declare its messages itself, but then a second program cannot import them.

```eligian probe
styles "./probe.css"
layout "./probe-layout.html"

message vote(answer: string)
message question(index: number) kept

channel "quiz-night"

on message vote action onVote(answer) [
  selectElement("#box")
  setElementText("Someone says " + answer)
]

action ask(index: number) [
  selectElement("#title")
  setElementText("Question " + index)
  send question(index)
]

timeline "main" in "#stage" using raf {
  on enter [ on click "#panel" send vote("A") ]
  on leave [ with "#panel" { removeControllerFromElement("DOMEventListenerController") } ]
  at 0s..5s ask(1)
  at 5s..10s ask(2)
}
```

Read the output: `ask` holds a `sendMessage` with the name and the arguments of the message. The
click runs the synthetic action `__send__vote`. The configuration also has `messages`, with the
channel and both declarations, and `onVote` is an event action on the event `message` with the
topic `vote`.

## Rules that decide the design

- **The sender does not get its own message.** An action that must do something here and there
  does both, as `ask` does.
- **One program owns the state**, usually the big screen: it counts, and it tells the others what
  is going on. The others send what a person did.
- **`kept`** for what says how things are (which question is open): a window that opens later or
  reloads gets the last one, and a seek sends it too. Not for what happened once (a vote): it would
  count again.
- **A message can be missed.** There is no answer and no error when nobody listens. Send how
  things are, not a difference.

## The text of a message is somebody else's

Show it with `setElementText`, never with `setElementContent`: that reads HTML, and runs a script
in it. `message-as-html` is the error, also when the text takes a way through `+`, a constant or
an action. Numbers and booleans are safe.

## Where it works

- Bundles: windows of one browser that have the pages from one address (one web server).
- `eligian dev stage.eligian phone.eligian`: all of them in one command. Two separate `eligian dev`
  commands do not hear each other.
- `eligian_smoke`, `eligian_look`, `render` and `a11y`: nothing is sent and nothing arrives, so a
  program must also look right before the first message.
- Phones on another network or browser do not work yet. Say so when the user asks for it.
