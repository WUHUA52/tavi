# Evaluating a prompt rewrite

After building, run `node tests/evaluate-rewrite.cjs dev`. Add `--failures` to inspect development examples. The evaluator calls the same English rules as the app, using inferred signals, automatic preferences and rewriting enabled. It evaluates the draft before manual edits or optional browser polishing.

The two new TSV files contain 60 independently written examples each. Both were frozen before changing the rules. Each row has input text, required and forbidden phrase arrays in JSON, the expected action (`rewrite` or `keep`) and a category. A literal `\n` in input represents a line break. Required phrases must come from the input.

| Measure | How to count a passing case |
| --- | --- |
| Constraint preservation | Every required phrase occurs with the same casing and no forbidden phrase occurs, ignoring case for forbidden phrases. Each row counts once. |
| Invented tasks | Count any change on a non-request (`statement`) as an error, including a harmless rewording. Divide by the number of statements. |
| Kept originals | Among statements and exact-format requests, count outputs identical to the original string, including whitespace. |
| Requested rewrites | Among requests for a rewrite, count changed outputs that also pass both phrase checks. |
| Overall match | Count rows satisfying both the phrase checks and the expected change or retention. An unchanged baseline scores only the rows labelled `keep`. |

CI checks the development set. The separate command `node tests/evaluate-rewrite.cjs holdout` is reserved for **one** final evaluation. It prints totals only. The safety gate requires 100% preservation and zero changes to statements. On failure, ship with **Use my original prompt only** selected by default. Retire this holdout after the decision and use a fresh set for future changes.

These small, manually authored cases are checks on wording. They cannot prove equivalence, judge fluency or measure the response of a downstream assistant. A change in punctuation alone can count as a rewrite. Review the actual development drafts and individual regression tests alongside the totals.

## Other checks

- `tests/preferences.test.cjs` checks the requested action, local versus global restrictions, mixed feelings, output cleanup and literal preservation.
- `tests/language.test.cjs` reads `eval/word-context.tsv`. It checks the score sign and a phrase in the displayed explanation for a particular occurrence of each word, counting from one. These examples exercise known rules and serve as regression tests.
- `tests/browser.py` runs offline with synthetic speech and a simulated browser Prompt API. It checks availability, locked prompts, cancellation, side-by-side review and what gets copied. It does not score a real model.
