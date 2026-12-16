# Evaluation prompts

`dev.tsv` and `holdout.tsv` hold short English prompts of the kind a student or developer might say to an assistant. Each row has the response style the prompt calls for (`Frustration`, `Disappointment`, `Urgency`, `Excitement` or `Neutral`), the expected sign of the overall sentiment (`+`, `-` or `0`) and the text.

```sh
python build.py
node tests/evaluate.cjs dev --failures
node tests/evaluate.cjs holdout
```

## What these numbers mean

The project's authors wrote and labeled every prompt. The labels are judgments about which response style fits, not reports from speakers about how they felt. A high score shows that the rules behave as the authors intended on this kind of text. It does not show that Tavi reads real people's emotions accurately. That needs prompts and labels from volunteers, as the main README describes.

## Rules for changing the rules

- Tune against `dev.tsv` only. Add a dev row for every failure you fix.
- Do not read `holdout.tsv` failures while changing rules, and never add a rule because of a holdout row. Run the holdout when a piece of work is finished and record the result below.
- When the holdout has been used to make decisions, it no longer measures generalization. Write a fresh one instead of reusing it.

## Results

| Date | Change | dev | holdout |
| --- | --- | --- | --- |
| 2026-12-16 | Rules as of Tavi 0.2 (`b95c4a8`) | 79.5% | 53.0% |
| 2026-12-16 | Contrast weighting, wider negation, request topics, expectation and sarcasm rules | 99.2% | 62.1% |

The holdout prompts were written before the second row's changes. Most remaining holdout failures are vocabulary no rule covers ("lose my mind", "pumped", "hotfix"). That gap between dev and holdout is the clearest limit of a hand-written rule set.
