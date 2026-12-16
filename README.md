# Tavi 0.2

Tavi is a local English voice-prompt experiment for students and developers. Speak a prompt, check the transcript, and explore how its words and your delivery shape the suggested response style.

## Run the downloaded demo

Open **Tavi.html** directly in a current desktop version of Chrome or Edge. On Windows you can also extract the whole ZIP and open **Start-Tavi.cmd** for a browser app window. No server, account or key is required. It also works disconnected from the internet. A file preview can block microphone permission.

1. Try **Mixed emotions** or **Type instead** for a quick look. Change "good" to "not good" to see how negation changes scoring.
2. Choose **Record prompt**, allow microphone access, and speak in English. Pause for 1.4 seconds or select **Stop & analyze**. A take ends after 25 seconds. Escape cancels it. Settings lets you disable automatic pause detection.
3. Check **Edit transcript** if the speech recognizer missed a word. Corrections keep the voice measurements. Select a word to inspect its score, or select a bar to see its cues.
4. Optionally choose **Calibrate voice** and read the line in your normal speaking voice. Then record another prompt. Keep the same distance from the microphone. Compare the bars with **Use calibrated voice cues** on and off in settings.
5. **Correct tone** changes the adapted prompt. For calibrated recordings, a correction also provides a temporary example. **Hide scores** leaves the transcript and adaptation visible. **Reset session** clears the message, baseline, and corrections.

## Interpreting scores

- Each recognized English word, including repetitions and numbers, has an integer from −10 to +10. Unmatched words get zero. Punctuation can change emphasis. The English lexicon starts with VADER valence multiplied by 2.5 and rounded. Tavi applies prompt-specific vocabulary and local rules for negation, intensifiers, repetition, contrast, recurring issues, and deadlines.
- Overall sentiment averages the nonzero scores, weighting text after a contrast such as "but" by 1.14 until a sentence boundary. Zero can also mean positive and negative cues canceled out.
- Each emotion bar is an independent signal strength, not a probability. Word cues with strengths c accumulate as 1 − product(1 − c). A phrase like "right now" can signal urgency without carrying negative sentiment. Independent bars may total more than 100%.
- The original acoustic classifiers run only with a baseline. They compare summary features, excluding the change in overall sound level. The gain term is set to zero before comparison with unchanged delivery. Sound level still drives the meter, speech detection, and clipping checks. The optional acoustic adjustment for each bar is (1 − language strength) × 22 × voice evidence, in percentage points. A small signal below 20% on every channel yields a neutral display.
- The response is a local rewrite of the instruction, with scripted examples for two sample prompts. There is no connected chatbot or automatic submission.

These rules are experimental and English-only. Whisper can omit, insert, or mishear words. Quoted speech, dialect, humor, sarcasm, and uncommon terms can mislead the rules. The proxy categories and final percentages have no established psychological accuracy. Use this for personal experiments only.

## Privacy

Use your own voice in a quiet room. The browser turns off the microphone before the local recognizer runs. PCM buffers are processed in memory and discarded. Each take runs in a new worker which is terminated after decoding. No browser speech service, uploaded audio, external API requests, analytics, saved history, or persistent application storage. The interface holds the current message and optional calibration in memory. Closing the page or using Reset clears these. The app cannot control OS-level memory management, browser permissions, extensions, screenshots or browser history.

## Working from source

Use Python 3.9+ for the build and Node 20+ for the test suite. Run these commands at the repository root.

```sh
python build.py
node tests/language.test.cjs
```

The first build retrieves the pinned single-threaded WebAssembly package, quantized Whisper tiny.en model and VADER text file. It verifies SHA-256 before use. The build uses only the Python standard library. After the three assets are available in .assets the build can run offline. Distributable files appear in dist. No recordings or weights are committed.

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
| src/layout.html, src/style.css, src/orb.css | Interface and network restrictions |
| licenses/ | Third-party notices, data provenance and modifications |

Next evaluation priority is testing naturally spoken prompts against speaker-reported labels with volunteers who choose to participate. Keep real recordings and private prompts outside version control.
