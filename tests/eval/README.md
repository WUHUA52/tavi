# Evaluation prompts

`dev.tsv`, `holdout.tsv`, `holdout2.tsv` and `test.tsv` hold short English prompts of the kind a student or developer might say to an assistant. Each row has the response style the prompt calls for (`Frustration`, `Disappointment`, `Urgency`, `Excitement` or `Neutral`), the expected sign of the overall sentiment (`+`, `-` or `0`) and the text. `test.tsv` adds phenomenon tags (`vocab`, `implicit`, `negation`, `sarcasm`, `mixed`, `ambiguous`, `spoken`, `ordinary`, `plain`) and, for mixed prompts, the secondary emotion that should also show at Weak strength or above.

```sh
python build.py
node tests/evaluate.cjs dev --failures
node tests/evaluate.cjs holdout holdout2
node tests/evaluate.cjs holdout holdout2 --rules-only
node tools/goemotions.mjs && node tests/evaluate.cjs .assets/goemotions-dev-tavi.tsv
```

The evaluator reports accuracy with a 95% interval, per-label precision, recall and F1, a confusion matrix, accuracy per tag and per confidence level, and time per prompt.

## What these numbers mean

The project's authors wrote and labeled every prompt in these files. The labels are judgments about which response style fits, not reports from speakers about how they felt. A high score shows that Tavi behaves as the authors intended on this kind of text. It does not show that Tavi reads real people's emotions accurately. That needs prompts and labels from volunteers, as the main README describes.

Shared authorship also flatters any model trained on `dev.tsv`: it can learn how the authors write rather than what emotion means (see the rejected head below). That is why decisions are also checked against GoEmotions, whose labels were made independently by other people for Reddit comments. GoEmotions is a different kind of text and has no urgency label, so it is a check on generalization, not a target.

## How each set may be used

| Set | Role | Rule |
| --- | --- | --- |
| `dev.tsv` (132) | Tuning | Change rules against it; it is also training data for the sentence model's head. |
| `holdout.tsv` + `holdout2.tsv` (128) | Validation | Used to choose between designs. They no longer measure generalization. |
| GoEmotions dev (2,265 comments) | Validation | Used to reject designs that add false emotion to independently labeled text. |
| `test.tsv` (200) | Held-out test | Written before any model work in this phase. Run once per finished piece of work; never change Tavi because of a test failure. |
| GoEmotions test (2,321 comments) | Held-out test | Same rule as `test.tsv`. |

When a held-out set has been used to make a decision, it is spent. Write a fresh one instead of reusing it.

## Decision rule for the sentence model (fixed before the held-out run)

Ship the sentence model only if, on both held-out sets, the full reading beats the word rules on macro F1 and does not lose more than one point of label accuracy. Otherwise remove it and record the result here.

## Results

| Date | Change | dev | holdout | holdout2 |
| --- | --- | --- | --- | --- |
| 2026-12-16 | Rules as of Tavi 0.2 (`b95c4a8`) | 79.5% | 53.0% | 61.3% |
| 2026-12-16 | Contrast weighting, wider negation, request topics, expectation and sarcasm rules | 99.2% | 62.1% | 66.1% |

`holdout.tsv` was written before the second row's changes, and its failures were then read, so it is spent. `holdout2.tsv` was written after that and was the measure of generalization until this phase, which used it for validation. Most remaining rule failures are vocabulary no rule covers ("lose my mind", "pumped", "hotfix"). The gap between dev and the holdouts is the clearest limit of a hand-written rule set.

## Tried and rejected: a learned fallback from GoEmotions

A logistic regression over words, negation-marked words and word pairs was trained on the GoEmotions training split (Reddit comments, grouped into Frustration, Disappointment and Excitement), to score messages where the rules found nothing. On GoEmotions' own validation split it reached F1 0.43, 0.34 and 0.78. On these prompts it changed nothing: dev stayed at 99.2% and the spent holdout at 62.1% for every threshold from 0.5 to 0.8. Its probabilities for the gaps it was meant to fill stayed low ("I'm pumped" 0.08, "looking forward" 0.08), because short assistant prompts share little vocabulary with Reddit comments. It was not shipped. Closing the vocabulary gap probably needs either a pretrained sentence encoder small enough to run offline, or in-domain prompts labeled by the people who wrote them.

## Tried and rejected: a sentence-model head trained only on `dev.tsv`

A linear head over all-MiniLM-L6-v2 sentence embeddings, trained on the 132 dev prompts, looked excellent on validation: 78.9% alone and 81–83% combined with the rules, against 64.1% for the rules. On GoEmotions test it was worse than the rules (macro F1 0.35 against 0.51; frustration recall 0.04), and combining it with the rules cut accuracy from 61.8% to 44.7%. It had learned the authors' topics (technical problems mean frustration), not emotion. The validation gain came from shared authorship.
