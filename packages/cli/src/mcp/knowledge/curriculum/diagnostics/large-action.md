---
code: large-action
---

**Cause:** an action has more than 25 operations, more than 5 parameters, or a `for`, `if` or `with` that is nested more than 3 deep. Information, not a fault. **Fix:** split it into actions with a name for what each part does; an action can call them. Give rows of the same call to one action with parameters. A flat list that is only long, such as labels for a whole chapter, can stay.
