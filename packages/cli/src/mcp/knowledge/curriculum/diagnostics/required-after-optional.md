---
code: required-after-optional
---

**Cause:** a warning: in the `extensions` block a host operation or controller has a required parameter after an optional one (`operation track(label?: string, count: number)`). Arguments go by position, so a call cannot leave out the optional one alone: `track(5)` gives 5 to `label`. **Fix:** put the optional parameters last (`track(count: number, label?: string)`), in the host module and in every call too, or make the parameter required.
