---
code: runtime_operator_operand
---

**Cause:** an operator that calculates (`+ - * / % **`, or a `-` in front) gets a value that is certainly no number: a text (`n - "a"`), a parameter annotated `: string`, a boolean, a list or an object. The engine would give `NaN`. **Fix:** calculate with numbers, and annotate a parameter that is one with `: number`. To join texts with `+`, at least one side has to be known as a text: start with one (`"" + a + b`) or annotate a parameter `: string`. A value that is only known while playing (`$operationdata.formData.age`) is not reported: a text with a number in it counts as that number.
