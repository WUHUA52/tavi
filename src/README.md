# Inside Tavi

Start with `record.js` for microphone capture and `decode.js` for the local Whisper worker. `app.js` connects recording, transcript inspection, the signal panel and prompt controls.

To change how a phrase scores, add or edit one named function in the `rules` list in `language.js`, add a regression case in `../tests/language.test.cjs` and a labeled row in `../tests/eval/dev.tsv`, then check `node tests/evaluate.cjs dev`. Rebuild from the repository root. Keep the runtime offline and keep real voice samples out of commits.
