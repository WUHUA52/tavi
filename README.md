# Tavi 0.2

Tavi is a local English voice-prompt experiment for students and developers. Speak a prompt, check the transcript, and explore how its words and your delivery shape the suggested response style.

## Run the downloaded demo

Open **Tavi.html** directly in a current desktop version of Chrome or Edge. For a browser app window, extract the whole ZIP and open **Start-Tavi.cmd** on Windows or **Start-Tavi.command** on macOS. The first time on macOS, Control-click the launcher and choose Open, because it is not signed. No server, account or key is required. It also works disconnected from the internet. A file preview can block microphone permission.

1. Try **Mixed emotions** or **Type instead** for a quick look. Change "good" to "not good" to see how negation changes scoring.
2. Choose **Record prompt**, allow microphone access, and speak in English. Pause for 1.4 seconds or select **Stop & analyze**. A take ends after 25 seconds. Escape cancels it. Settings lets you disable automatic pause detection.
3. Check **Edit transcript** if the speech recognizer missed a word. Words the recognizer was unsure of have a dotted underline, and the headline warns you when one of them changes the reading, such as a doubtful "not". Corrections keep the voice measurements. Select a word to inspect its score, or select a bar to see its cues.
4. Optionally choose **Calibrate voice** and read the line in your normal speaking voice. Then record another prompt. Keep the same distance from the microphone. Compare the bars with **Use calibrated voice cues** on and off in settings.
5. **Your prompt** shows your exact words with a suggested instruction on a separate line. **Response style** lets you replace that instruction with length, depth and structure preferences. **Use my original prompt only** omits the extra instruction. **Copy prompt** puts the displayed text on your clipboard.
6. **Correct tone** sets the suggested response style and replaces any manual style choices. For calibrated recordings, a correction also provides a temporary example. **Hide scores** leaves the transcript and adaptation visible. **Reset session** clears the message, baseline, and corrections.

## Interpreting scores

- Each recognized English word, including repetitions and numbers, has an integer from −10 to +10. Unmatched words get zero. Punctuation can change emphasis. The English lexicon starts with VADER valence multiplied by 2.5 and rounded. Tavi applies prompt-specific vocabulary and local rules for negation, intensifiers, repetition, contrast, recurring issues, and deadlines.
- Overall sentiment averages the nonzero scores. In a sentence with "but", "however" or "yet", words before the contrast count half and words after it count 1.14 times. A clause after "although" counts half. Zero can also mean positive and negative cues canceled out.
- Each emotion bar is an independent signal strength, shown as None, Weak, Moderate or Strong (below 20, 20–44, 45–74 and 75 or more out of 100), not a probability. Each word cue c is multiplied by its clause weight w, and the cues accumulate as 1 − product(1 − w·c). A phrase like "right now" can signal urgency without carrying negative sentiment.
- The original acoustic classifiers run only with a baseline. They compare summary features, excluding the change in overall sound level. The gain term is set to zero before comparison with unchanged delivery. Sound level still drives the meter, speech detection, and clipping checks. The optional acoustic adjustment for each bar is (1 − language strength) × 22 × voice evidence, in points out of 100. If every channel is below 20, the message is shown as Neutral.
- The default adapted prompt is your message plus one instruction. Strong urgency limits the length, the leading signal sets the approach, and a strong second signal adds one note. Sample replies are scripted for two sample prompts. There is no connected chatbot or automatic submission.

These rules are experimental and English-only. Whisper can omit, insert, or mishear words. Quoted speech, dialect, humor, sarcasm, and uncommon terms can mislead the rules. The proxy categories and final percentages have no established psychological accuracy. Use this for personal experiments only.

## Privacy

Use your own voice in a quiet room. The browser turns off the microphone before the local recognizer runs. PCM buffers are processed in memory and discarded. Each take runs in a new worker which is terminated after decoding. The speech model is decoded once per page and kept in memory so later takes start faster. It holds no user data. No browser speech service, uploaded audio, external API requests, analytics, saved history, or persistent application storage. The interface holds the current message and optional calibration in memory. Closing the page or using Reset clears these. The app cannot control OS-level memory management, browser permissions, extensions, screenshots or browser history.

## Working from source

Use Python 3.9+ for the build and Node 20+ for the test suite. Run these commands at the repository root.

```sh
python build.py
node tests/language.test.cjs
node tests/evaluate.cjs dev --failures
```

`tests/evaluate.cjs` scores the rules against hand-labeled prompts in `tests/eval`. Read `tests/eval/README.md` before changing rules. On the held-out test set, written to include unfamiliar wording, negation, sarcasm and mixed feelings, the rules pick the intended response style for 46% of prompts (95% interval 39–53%), against 12 of 15 plainly worded ones. Unfamiliar vocabulary is the largest gap. GitHub Actions runs the build, both test suites and the browser test on every pull request.

The first build retrieves the pinned single-threaded WebAssembly package, quantized Whisper tiny.en model and VADER text file. It verifies SHA-256 before use. The build uses only the Python standard library. After the three assets are available in .assets the build can run offline. Distributable files appear in dist: Tavi.html and Tavi.zip with both launchers. No recordings or weights are committed.

The optional browser test needs Python Playwright, Chromium and an FFmpeg build with the flite filter. It synthesizes two short prompts in a temporary directory, uses a simulated microphone with the network disabled and checks that the app stops the mic and clears session state.

```sh
python tests/browser.py
```

Set CHROMIUM_PATH to use an existing Chromium executable. No test requires a real microphone.

## Project map

| File | Role |
| --- | --- |
| src/record.js, src/decode.js | Mic capture, resampling, worker lifecycle and local transcription |
| src/acoustics.js | Acoustic feature extraction and fitted voice coefficients from 0.1 |
| src/language.js | Word scoring, context rules and four-channel fusion |
| src/app.js, src/examples.js | Prompt adaptation, samples and controls |
| src/layout.html, src/style.css, src/manrope.woff2 | Space Age interface, bundled typeface and network restrictions |
| tests/ | Rule regression tests, the labeled evaluation set and the offline browser test |
| Start-Tavi.cmd, Start-Tavi.command | Windows and macOS launchers for a browser app window |
| licenses/ | Third-party notices, data provenance and modifications |

Next evaluation priority is testing naturally spoken prompts against speaker-reported labels with volunteers who choose to participate. Keep real recordings and private prompts outside version control.
