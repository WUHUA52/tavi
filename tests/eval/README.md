# Evaluation prompts

`dev.tsv`, `holdout.tsv` and `holdout2.tsv` hold short English prompts of the kind a student or developer might say to an assistant. Each row has the response style the prompt calls for (`Frustration`, `Disappointment`, `Urgency`, `Excitement` or `Neutral`), the expected sign of the overall sentiment (`+`, `-` or `0`) and the text.

```sh
python build.py
node tests/evaluate.cjs dev --failures
node tests/evaluate.cjs holdout2
```

## What these numbers mean

The project's authors wrote and labeled every prompt. The labels are judgments about which response style fits, not reports from speakers about how they felt. A high score shows that the rules behave as the authors intended on this kind of text. It does not show that Tavi reads real people's emotions accurately. That needs prompts and labels from volunteers, as the main README describes.

## Rules for changing the rules

- Tune against `dev.tsv` only. Add a dev row for every failure you fix.
- Do not read `holdout.tsv` failures while changing rules, and never add a rule because of a holdout row. Run the holdout when a piece of work is finished and record the result below.
- When the holdout has been used to make decisions, it no longer measures generalization. Write a fresh one instead of reusing it.

## Results

| Date | Change | dev | holdout | holdout2 |
| --- | --- | --- | --- | --- |
| 2026-12-16 | Rules as of Tavi 0.2 (`b95c4a8`) | 79.5% | 53.0% | 61.3% |
| 2026-12-16 | Contrast weighting, wider negation, request topics, expectation and sarcasm rules | 99.2% | 62.1% | 66.1% |

`holdout.tsv` was written before the second row's changes, and its failures were then read, so it is spent. `holdout2.tsv` was written after that and has never been used to change a rule; it is the current measure of generalization. Most remaining failures are vocabulary no rule covers ("lose my mind", "pumped", "hotfix"). The gap between dev and the holdouts is the clearest limit of a hand-written rule set.

## Tried and rejected: a learned fallback from GoEmotions

A logistic regression over words, negation-marked words and word pairs was trained on the GoEmotions training split (Reddit comments, grouped into Frustration, Disappointment and Excitement), to score messages where the rules found nothing. On GoEmotions' own validation split it reached F1 0.43, 0.34 and 0.78. On these prompts it changed nothing: dev stayed at 99.2% and the spent holdout at 62.1% for every threshold from 0.5 to 0.8. Its probabilities for the gaps it was meant to fill stayed low ("I'm pumped" 0.08, "looking forward" 0.08), because short assistant prompts share little vocabulary with Reddit comments. It was not shipped. Closing the vocabulary gap probably needs either a pretrained sentence encoder small enough to run offline, or in-domain prompts labeled by the people who wrote them.
