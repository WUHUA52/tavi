# Tavi 0.2

Tavi is a local English voice-prompt experiment for students and developers. Speak a prompt, check the transcript, and explore how its words and your delivery shape the suggested response style.

## Run the downloaded demo

Open **Tavi.html** directly in a current desktop version of Chrome or Edge. For a browser app window, extract the whole ZIP and open **Start-Tavi.cmd** on Windows or **Start-Tavi.command** on macOS. The first time on macOS, Control-click the launcher and choose Open, because it is not signed. No server, account or key is required. It also works disconnected from the internet. A file preview can block microphone permission.

1. Try **Mixed emotions** or **Type instead** for a quick look. Change "good" to "not good" to see how negation changes scoring.
2. Choose **Record prompt**, allow microphone access, and speak in English. Pause for 1.4 seconds or select **Stop & analyze**. A take ends after 25 seconds. Escape cancels it. Settings lets you disable automatic pause detection.
3. Check **Edit transcript** if the speech recognizer missed a word. Words the recognizer was unsure of have a dotted underline, and the headline warns you when one of them changes the reading, such as a doubtful "not". Corrections keep the voice measurements. Select a word to inspect its score, or select a bar to see its cues.
4. Optionally choose **Calibrate voice** and read the line in your normal speaking voice. Then record another prompt. Keep the same distance from the microphone. Compare the bars with **Use calibrated voice cues** on and off in settings.
5. **Copy prompt** puts the adapted prompt on your clipboard. Clipboard history can outlast a reset. **Correct tone** changes the response style. With calibrated voice enabled, a correction also provides a temporary example for later recordings. It leaves the current take’s original evidence intact. **Hide scores** leaves the transcript and adaptation visible. **Reset session** clears the message, baseline, and corrections.

## Interpreting scores

- Each recognized English word, including repetitions and numbers, has an integer from −10 to +10. Unmatched words get zero. Punctuation can change emphasis. The English lexicon starts with VADER valence multiplied by 2.5 and rounded. Tavi applies prompt-specific vocabulary and local rules for negation, intensifiers, repetition, contrast, recurring issues, and deadlines.
- Select a word to see how Tavi interpreted that occurrence. In “Like, I like tools like this,” the first “like” introduces a thought, the second expresses preference and the third gives an example. Only the preference adds positive sentiment. “I don’t like it” reverses that score. “Kind of” can soften a feeling, and “how fast” can ask about speed without implying urgency.
- Overall sentiment averages the nonzero scores. In a sentence with "but", "however" or "yet", words before the contrast count half and words after it count 1.14 times. A clause after "although" counts half. Zero can also mean positive and negative cues canceled out.
- Each emotion bar shows an independent 0–100% signal strength alongside None (0), Trace (1–19), Weak (20–44), Moderate (45–74) or Strong (75–100). The four scores can add up to more than 100%. They do not measure the probability that someone feels a particular way. Tied leading scores at or above 20 display **Mixed signals**. Each word cue c is multiplied by its clause weight w, and the cues accumulate as 1 − product(1 − w·c). "I need it right now" can signal urgency while "I’m happy right now" describes a feeling.
- The original acoustic classifiers run only with a baseline. They compare summary features, excluding the change in overall sound level. The gain term is set to zero before comparison with unchanged delivery. Sound level still drives the meter, speech detection, and clipping checks. The optional acoustic adjustment for each bar is (1 − language strength) × 22 × voice evidence, in points out of 100. If every channel is below 20, the message is shown as Neutral.
- The adapted prompt is an editable rewrite. Local English rules identify common tasks and rephrase the main request using context and response preferences. The transcript and scores stay separate. If Tavi cannot identify a request, it keeps the original wording and locks the draft. Choose **Edit transcript** to clarify the request. Review the draft for missing constraints or unintended assumptions before copying. **Restore rewrite** discards draft edits. **Use my original prompt only** switches back to the transcript. Urgency favors a short answer, frustration prompts a check for failed approaches, disappointment encourages alternatives, and excitement invites exploration when time allows. Text cues such as “I’m overwhelmed” can suggest manageable steps. These are local heuristics, not additional emotion scores. Each signal at 45% or higher can contribute, as can the leading signal at 20% or higher. Correct tone replaces the inferred style. Expand **Response preferences** to change length, depth or structure for the current prompt or copy your words alone. Explicit requests take priority. Recognized exact-output requests such as “JSON only” pass through unchanged. Sample replies are scripted for two sample prompts. There is no connected chatbot or automatic submission.

These rules are experimental and English-only. Whisper can omit, insert, or mishear words. Quoted speech, dialect, humor, sarcasm, and uncommon terms can mislead the rules. The proxy categories and final percentages have no established psychological accuracy. Use this for personal experiments only.

When the browser reports an already available local language model, **Polish on device** can refine the draft with the browser Prompt API. Compare the rule-based draft with the suggestion. **Copy prompt** still copies the rule-based version until you select **Use polished draft**. The control is unavailable for locked prompts, original-only mode and manually edited drafts. Tavi never requests a model download or sends the prompt to a remote model. Both drafts can change meaning. Check the wording before copying. Browser tests simulate this API and do not measure model quality.

## Privacy

Use your own voice in a quiet room. The browser turns off the microphone before the local recognizer runs. PCM buffers are processed in memory and discarded. Each take runs in a new worker which is terminated after decoding. The speech model is decoded once per page and kept in memory so later takes start faster. It holds no user data. No browser speech service, uploaded audio, external API requests, analytics, saved history, or persistent application storage. The interface holds the current message and optional calibration in memory. Closing the page or using Reset clears these. The app cannot control OS-level memory management, browser permissions, extensions, screenshots or browser history.

## Working from source

Use Python 3.9+ for the build and Node 20+ for the test suite. Run these commands at the repository root.

```sh
python build.py
node tests/language.test.cjs
node tests/preferences.test.cjs
node tests/evaluate-rewrite.cjs dev
node tests/evaluate.cjs dev --failures
```

See [rewrite evaluation](tests/REWRITING.md) for the separate checks on task scope, literal preservation, unchanged statements and word explanations.

`tests/evaluate.cjs` compares the text rules with the authors’ response-style labels. Read `tests/eval/README.md` before changing rules. The Phase 3 baseline at `d3323f8` matched 92 of 200 prompts (46%, 95% interval 39–53%), including 12 of 15 plainly worded ones. These tests cannot tell us how a speaker felt. Both Phase 3 test sets have already informed decisions. Use fresh data for new accuracy claims. GitHub Actions runs the build, regression tests, development and validation checks, and the offline browser test on each pull request.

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
| src/app.js, src/preferences.js, src/rewrite.js, src/examples.js | Prompt adaptation, samples and controls |
| src/layout.html, src/style.css, src/orb.css | Interface and network restrictions |
| tests/ | Rule regression tests, the labeled evaluation set and the offline browser test |
| Start-Tavi.cmd, Start-Tavi.command | Windows and macOS launchers for a browser app window |
| licenses/ | Third-party notices, data provenance and modifications |

Next evaluation priority is testing naturally spoken prompts against speaker-reported labels with volunteers who choose to participate. Keep real recordings and private prompts outside version control.
