# Testing Tavi

From the repository root, run `python build.py` first and then `node tests/language.test.cjs` and `node tests/encoder.test.cjs`. The encoder test compares the plain-JS sentence model with reference vectors from the original implementation. `node tests/evaluate.cjs dev --failures` scores the full text reading against labeled prompts, and `--rules-only` scores the word rules alone; see `eval/README.md` for how each set may be used.

Use `python tests/browser.py` to exercise recording and transcription with a simulated microphone. The test requires Playwright for Python, Chromium and FFmpeg with the flite filter. It generates speech locally and blocks the network. These checks cover software behavior. Measuring emotion accuracy would also require feedback from people who volunteer to test it.
