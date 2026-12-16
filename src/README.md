# Inside Tavi

Start with `record.js` for microphone capture and `decode.js` for the local Whisper worker. `app.js` connects the transcript, the orb and the results panel.

To change how a phrase scores, edit `language.js` and add a regression case in `../tests/language.test.cjs`. Rebuild from the repository root. Keep the runtime offline and keep real voice samples out of commits.
