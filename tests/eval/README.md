# Evaluation prompts

`dev.tsv`, `holdout.tsv`, `holdout2.tsv` and `test.tsv` hold short English prompts of the kind a student or developer might say to an assistant. Each row has the response style the prompt calls for (`Frustration`, `Disappointment`, `Urgency`, `Excitement` or `Neutral`), the expected sign of the overall sentiment (`+`, `-` or `0`) and the text. `test.tsv` adds phenomenon tags (`vocab`, `implicit`, `negation`, `sarcasm`, `mixed`, `ambiguous`, `spoken`, `ordinary`, `plain`) and, for mixed prompts, the secondary emotion that should also show at Weak strength or above.

```sh
python build.py
node tests/evaluate.cjs dev --failures
node tests/evaluate.cjs holdout holdout2
node tools/goemotions.mjs && node tests/evaluate.cjs .assets/goemotions-dev-tavi.tsv
```

The evaluator reports accuracy with a 95% interval, per-label precision, recall and F1, a confusion matrix, accuracy per tag, how often mixed prompts show their secondary emotion, and time per prompt.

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

When a held-out set has been used to make a decision, it is spent. Write a fresh one instead of reusing it. Both held-out sets decided one question in this phase, whether to ship the sentence model below; only their totals were read, not individual failures. A future model or a design suggested by these results needs fresh held-out data.

## Decision rule for the sentence model (fixed before the held-out run)

Ship the sentence model only if, on both held-out sets, the full reading beats the word rules on macro F1 and does not lose more than one point of label accuracy. Otherwise remove it and record the result here.

## Results

| Date | Change | dev | holdout | holdout2 |
| --- | --- | --- | --- | --- |
| 2026-12-16 | Rules as of Tavi 0.2 (`b95c4a8`) | 79.5% | 53.0% | 61.3% |
| 2026-12-16 | Contrast weighting, wider negation, request topics, expectation and sarcasm rules | 99.2% | 62.1% | 66.1% |

Phase 3 measured the same rules on the new sets. Accuracy has a 95% interval; F1 is the macro average over the labels each set contains (GoEmotions has no urgency).

| Rules | dev | holdout + holdout2 | GoEmotions dev | test | GoEmotions test |
| --- | --- | --- | --- | --- | --- |
| `main` at `fd95bc6` | 99.2% | 64.1% (55–72), F1 0.661 | 63.0% (61–65), F1 0.523 | 46.0% (39–53), F1 0.482 | 61.8% (60–64), F1 0.508 |
| This phase (expectation scope) | 99.2% | 64.1%, F1 0.661 | 63.0%, F1 0.523 | 46.0%, F1 0.482 | 61.8%, F1 0.508 |

The expectation-scope change fixes word scores and the label for sentences like "I thought I would be happy" without changing any label in these sets. On `test.tsv` the rules are right on 12 of 15 plainly worded prompts, but on 19% of unfamiliar vocabulary, 25% of sarcasm, 35% of negation and 40% of implicit emotion. They read too much as neutral: neutral precision is 0.27.

`holdout.tsv` was written before the second row's changes, and its failures were then read, so it is spent. `holdout2.tsv` was written after that and was the measure of generalization until this phase, which used it for validation. Most remaining rule failures are vocabulary no rule covers ("lose my mind", "pumped", "hotfix"). The gap between dev and the holdouts is the clearest limit of a hand-written rule set.

## Tried and rejected: a learned fallback from GoEmotions

A logistic regression over words, negation-marked words and word pairs was trained on the GoEmotions training split (Reddit comments, grouped into Frustration, Disappointment and Excitement), to score messages where the rules found nothing. On GoEmotions' own validation split it reached F1 0.43, 0.34 and 0.78. On these prompts it changed nothing: dev stayed at 99.2% and the spent holdout at 62.1% for every threshold from 0.5 to 0.8. Its probabilities for the gaps it was meant to fill stayed low ("I'm pumped" 0.08, "looking forward" 0.08), because short assistant prompts share little vocabulary with Reddit comments. It was not shipped. Closing the vocabulary gap probably needs either a pretrained sentence encoder small enough to run offline, or in-domain prompts labeled by the people who wrote them.

## Tried and rejected: a sentence-model head trained only on `dev.tsv`

A linear head over all-MiniLM-L6-v2 sentence embeddings, trained on the 132 dev prompts, looked excellent on validation: 78.9% alone and 81–83% combined with the rules, against 64.1% for the rules. On GoEmotions test it was worse than the rules (macro F1 0.35 against 0.51; frustration recall 0.04), and combining it with the rules cut accuracy from 61.8% to 44.7%. It had learned the authors' topics (technical problems mean frustration), not emotion. The validation gain came from shared authorship.

## Tried and rejected: an offline sentence model beside the rules (Phase 3)

The design: all-MiniLM-L6-v2 (Apache-2.0) run in plain JavaScript with 8-bit weights (cosine above 0.995 against the reference implementation), a linear emotion head trained on 18,582 GoEmotions training comments plus `dev.tsv`, and a fusion that adds the model's evidence only by how far it rates an emotion above neutral, at half weight. The head, the fusion and the confidence rule were chosen on the validation sets only. The code is in commit `89609d7`.

| Word rules + sentence model | validation | GoEmotions dev | test | GoEmotions test |
| --- | --- | --- | --- | --- |
| Accuracy | 69.5% (+5.4) | 62.7% (−0.3) | 50.5% (+4.5) | 60.4% (**−1.4**) |
| Macro F1 | 0.710 (+0.049) | 0.560 (+0.037) | 0.524 (+0.042) | 0.529 (+0.021) |

It helped where the rules are weakest: on `test.tsv`, unfamiliar vocabulary rose from 19% to 30% and implicit emotion from 40% to 47%. On GoEmotions test it found more of the real emotions but also called more neutral comments emotional (neutral recall 0.65 to 0.59), and accuracy fell 1.4 points. That breaks the decision rule above, so it was not shipped. It would also have grown the page from 49.6 MB to 80.3 MB and taken 140–180 ms per message instead of under 1 ms.

One result is worth pursuing. Whether the rules and the model agreed predicted whether the label was right, on every set:

| Agreement | validation | GoEmotions dev | test | GoEmotions test |
| --- | --- | --- | --- | --- |
| Both readings agree | 82% of 71 | 82% of 1,170 | 63% of 93 | 82% of 1,163 |
| They disagree, or one sees no emotion | 35% of 40 | 44% of 1,061 | 30% of 88 | 41% of 1,120 |

Urgency readings, which only the rules make, were right in 17 of 17 validation prompts and 16 of 19 test prompts. Using the model only to rate confidence, without changing labels, could not lose label accuracy, but that design came from these results and needs fresh held-out data before it ships.

During development two `test.tsv` prompts were briefly used as unit-test inputs, which showed the model's reading of them. Nothing was changed because of it, and the unit test was rewritten with sentences from no evaluation set.
