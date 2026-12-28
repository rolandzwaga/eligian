---
code: css-unused-class
---

**Cause:** a stylesheet of the program has a rule for a class that nothing uses: its name is not in the program, its libraries, its layout or its host module. **Fix:** when the rule is left over, delete it. When it is not, the name differs somewhere: compare it with the class in `layout.html` or in `addClass`. A name that code puts together counts by its fixed part (`"card-" + i` uses `.card-1`). Only when a package sets the class at runtime, name it in a comment of the program: `// set by the chart package: chart-tooltip`.
