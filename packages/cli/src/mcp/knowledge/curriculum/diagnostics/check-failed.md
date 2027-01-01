---
code: check-failed
---

**Cause:** one of the checks of a program (`lint`, `review`, `css` or `a11y`) broke on something it did not expect, so it reported nothing; the other checks did run. The message names the check and the reason. **Fix:** it is a bug of Eligian, not of your program: report it with the smallest program that shows it. Until then `--no-lint`, `--no-css` or `--no-a11y` leaves the check out.
