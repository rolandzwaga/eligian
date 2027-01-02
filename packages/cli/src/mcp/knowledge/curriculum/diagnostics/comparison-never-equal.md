---
code: comparison-never-equal
---

**Cause:** a warning: the two sides are never equal. `==` does not convert, so a text is never equal to a number: `age == 5` where `age` is a text, `v == "true"` where `v` is a boolean, and `!v == 3`, which compares `!v`. What a visitor fills in is always a text, also for `<input type="number">`, and a checkbox gives `"on"`. Or the value is known and is another one: an option that the `<select>` does not have, or an argument that looks like the text that the action compares with. **Fix:** write the value in the type of the other side (`"5"`, `true`), `v != 3`, or the value that the message suggests.
