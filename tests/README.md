# Testing Tavi

From the repository root, run `python build.py` first and then `node tests/language.test.cjs`. `node tests/evaluate.cjs dev --failures` scores the word rules against labeled prompts; see `eval/README.md` for how each set may be used, including the independently labeled GoEmotions check from `tools/goemotions.mjs`.

Use `python tests/browser.py` to exercise recording and transcription with a simulated microphone. The test requires Playwright for Python, Chromium and FFmpeg with the flite filter. It generates speech locally and blocks the network. These checks cover software behavior. Measuring emotion accuracy would also require feedback from people who volunteer to test it.
