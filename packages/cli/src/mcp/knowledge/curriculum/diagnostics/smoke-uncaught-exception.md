---
code: smoke-uncaught-exception
---

**Cause:** a smoke error: code of the page threw and nothing caught it while the presentation played: in a timer, an event listener or an animation frame, nearly always of the host module. The message gives the error. **Fix:** find what throws in the host module and repair it, or catch the error where the page can go on without it.
