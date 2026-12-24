---
code: unresolved-reference
---

**Cause:** a name does not resolve; the message says what kind of thing was looked for. `ActionDefinition`: an action that is not defined or not imported (or its library file is missing). `Parameter`: a name used in an action body that is not one of its parameters. "No mark or event label is named …": a time (`seek vscode`, `intro.end`) uses a name that no `mark vscode at …` and no `at … as intro` of the timeline defines. **Fix:** correct the spelling, define or import the action, add the parameter to the action's signature, or add the mark or label. Fix any syntax error first: it can hide the definition.
