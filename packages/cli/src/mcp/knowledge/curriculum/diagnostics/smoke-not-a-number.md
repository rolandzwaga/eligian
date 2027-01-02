---
code: smoke-not-a-number
---

**Cause:** a smoke warning: the result of a calculation is `NaN` or `Infinity`: one of its values is a text that is no number, or has not been set, or it divides by 0. What uses the result shows `NaN` or does nothing. **Fix:** look up where each value comes from (`eligian_smoke` with `trace: { "operation": "<name>" }` shows what the operation got), and give it a number to begin with.
