---
code: controller-not-added
---

**Cause:** `getControllerFromElement("LabelController")` or `removeControllerFromElement("LabelController")`, and nothing in the program or its libraries adds that controller to an element. The engine only writes a message to the console. **Fix:** correct the name, or add the controller to the element first, with `addController("LabelController", "title")`. Interactions such as `on click "#next" play` add a `DOMEventListenerController`, and `on key` a `KeyboardController`. A program with `extensions` is not checked.
