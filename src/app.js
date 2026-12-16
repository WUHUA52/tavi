const $ = (id) => document.getElementById(id),
  txt = (id, v) => ($(id).textContent = v);
const bars = [],
  taught = new Map(),
  highlights = ["#ef5363", "#4185e2", "#ef9b23", "#14ae82"];
let last = null,
  ref = null,
  hiddenTone = false,
  capture = null,
  job = null,
  editing = false;
const samples = [
  [
    "Developer",
    "I’m so frustrated. My loop is still broken and I need it fixed right now. Why is it skipping the last item?",
  ],
  [
    "Student",
    "I expected better. Can you explain why 3x + 6 = 18 gives x = 4?",
  ],
  [
    "Mixed emotions",
    "I’m excited about this project, but I’m disappointed the demo failed. We have five minutes left.",
  ],
];
const setHidden = (value, ...ids) =>
  ids.forEach((id) => ($(id).hidden = value));
function button(text, fn, cls = "soft") {
  const b = document.createElement("button");
  b.textContent = text;
  b.className = cls;
  b.onclick = fn;
  return b;
}
function make(tag, cls, content) {
  const e = document.createElement(tag);
  e.className = cls;
  if (content !== undefined) e.textContent = content;
  return e;
}
for (let i = 0; i < 37; i++) {
  let b = make("i", "");
  $("meter").append(b);
  bars.push(b);
}
channels.forEach((k, i) => {
  const item = make("span", ""),
    dot = make("i", "");
  dot.style.background = highlights[i];
  item.append(dot, k);
  $("legend").append(item);
});
samples.forEach(([label, text], i) =>
  $("samples").append(
    button(label, () => message(text, null, "sample", false, i)),
  ),
);
for (const name of [...channels, "Neutral"]) {
  $("fixes").append(
    button(name, () => {
      if (!last) return;
      last.chosen = name;
      if (last.result.voice) {
        taught.delete(name);
        taught.set(name, last.result.voice.d.slice());
      }
      render();
    }),
  );
}
function headline(flag, title, sub) {
  txt("flag", flag);
  txt("title", title);
  txt("sub", sub);
}
function tint(name) {
  colors[name].forEach((c, i) =>
    document.body.style.setProperty(
      ["--one", "--two", "--three", "--glow"][i],
      c,
    ),
  );
}
function notify(s) {
  txt("error", s);
  $("error").hidden = !s;
}
function clearView() {
  last = null;
  notify("");
  for (const id of [
    "scores",
    "transcript",
    "words",
    "explain",
    "polarity",
    "reply",
    "augmented",
    "source",
    "strategy",
  ])
    $(id).replaceChildren();
  $("draft").value = "";
  $("fixes").hidden = true;
}
// The sentence model (about 23 MB) is decoded on first use and kept for the session.
// If it cannot load, Tavi falls back to the word rules and says so in the breakdown.
let encoder = null,
  encoderFailed = false;
function sentenceReading(text) {
  if (encoderFailed || !text.trim()) return null;
  try {
    encoder ||= createEncoder(bytes("encoder"));
    $("encoder").textContent = "";
    return sentenceProbabilities(encoder.embed(text));
  } catch (error) {
    encoderFailed = true;
    console.error("Sentence model unavailable", error);
    return null;
  }
}
function message(text, cur, kind, uncertain = false, sample = -1, heard = null) {
  const voice = $("blend").checked ? voiceEvidence(cur, ref, taught) : null;
  const result = analyze(text, voice, sentenceReading(text));
  if (!result.tokens.length) {
    notify("Enter a few words to analyze.");
    return;
  }
  attachConfidence(result.tokens, heard);
  clearView();
  last = { text, cur, kind, uncertain, sample, result, heard };
  render();
}
function wordView(result) {
  const tokens = result.tokens;
  const polarity =
    result.points > 0 ? "Positive" : result.points < 0 ? "Negative" : "Neutral";
  txt("polarity", polarity + " · " + signed(result.points));
  txt("wordTitle", "Word scores · " + tokens.length);
  txt("explain", "Select any word to see why it got that score.");
  const box = $("words");
  box.replaceChildren();
  for (const t of tokens) {
    const word = button(
      "",
      () => {
        const selected = box.querySelector("[aria-pressed=true]");
        if (selected) selected.setAttribute("aria-pressed", "false");
        word.setAttribute("aria-pressed", "true");
        const signal = t.cues.flatMap((v, i) =>
          v > 0.22 ? [channels[i].toLowerCase()] : [],
        );
        txt(
          "explain",
          "“" +
            t.word +
            "”  " +
            signed(t.score) +
            " · " +
            t.why +
            (t.score !== t.base ? " (base " + signed(t.base) + ")" : "") +
            (signal.length ? " · " + signal.join(", ") : "") +
            (t.confidence < 0.5
              ? " · Recognizer confidence " + Math.round(100 * t.confidence) + "%, check this word"
              : ""),
        );
      },
      "token " +
        (t.score < 0 ? "neg" : t.score > 0 ? "pos" : "") +
        (t.confidence < 0.5 ? " doubt" : ""),
    );
    word.append(make("span", "", t.word), make("b", "", signed(t.score)));
    word.setAttribute("aria-pressed", "false");
    word.title = t.why;
    box.append(word);
  }
}
// Words, not percentages: a strength is not a probability that someone feels this.
function level(v) {
  return v >= 75 ? "Strong" : v >= 45 ? "Moderate" : v >= 20 ? "Weak" : "None";
}
function drawScores(result) {
  const box = $("scores");
  box.replaceChildren();
  result.percentages.forEach((v, i) => {
    const root = make("div", "signal"),
      row = make("div", "row"),
      bar = make("div", "track"),
      fill = make("div", "fill");
    row.append(make("b", "", channels[i]), make("strong", "", level(v)));
    fill.style.width = v + "%";
    fill.style.background = highlights[i];
    bar.append(fill);
    const detail = make("div", "reason");
    const cues = result.tokens
      .filter((t) => t.cues[i] > 0)
      .sort((a, b) => b.cues[i] - a.cues[i]);
    const modelAdd = Math.round(100 * result.words[i]) - Math.round(100 * result.signals[i]),
      voiceAdd = v - Math.round(100 * result.words[i]);
    const phrases = [...new Set(cues.map((t) => t.word))]
      .slice(0, 5)
      .map((w) => "“" + w + "”")
      .join(", ");
    detail.textContent =
      "Strength " +
      v +
      " of 100 · " +
      (phrases ? "Word cues from " + phrases : "No matching word cues") +
      (modelAdd > 0 ? " · Sentence model added " + modelAdd + " points" : "") +
      (result.voice ? " · Voice added " + voiceAdd + " points" : "");
    detail.hidden = true;
    const reveal = button("", null, "evidence");
    reveal.setAttribute("aria-expanded", "false");
    reveal.setAttribute(
      "aria-label",
      channels[i] + " " + level(v).toLowerCase() + " · Show evidence",
    );
    reveal.append(row, bar);
    reveal.onclick = () => {
      detail.hidden = !detail.hidden;
      reveal.setAttribute("aria-expanded", String(!detail.hidden));
    };
    root.append(reveal, detail);
    box.append(root);
  });
}
// One coherent instruction: urgency limits length, the leading signal sets the
// approach, and a strong second signal adds one note. A correction is followed as is.
function instructionFor(k, result, corrected) {
  if (corrected || k === "Neutral") return guides[k][1];
  const p = result.percentages;
  const second = result.rank
    .map((i) => channels[i])
    .find((name) => name !== k && name !== "Urgency");
  const strongSecond = second && p[channels.indexOf(second)] >= 48;
  if (k === "Urgency")
    return [guides.Urgency[1], strongSecond && notes[second].brief]
      .filter(Boolean)
      .join(" ");
  if (p[2] >= 55)
    return ["Lead with the answer and keep it under three sentences.", notes[k].brief]
      .filter(Boolean)
      .join(" ");
  return [guides[k][1], strongSecond && notes[second].also]
    .filter(Boolean)
    .join(" ");
}
function adapt(k) {
  const instruction = instructionFor(k, last.result, !!last.chosen);
  txt("strategy", hiddenTone ? "Local preview" : guides[k][0]);
  txt("augmented", last.text + "\n\n" + instruction);
  const preset = last.sample === 0 || last.sample === 1;
  $("sampleResponse").hidden = !preset;
  txt("reply", preset ? guides[k][2 + last.sample] : "");
}
function controls(enabled) {
  $("record").disabled = !enabled;
  $("record").querySelector("svg").style.display = enabled ? "" : "none";
  $("settings").disabled = $("hide").disabled = !enabled;
  setHidden(!enabled, "write", "controls");
  $("cancel").hidden = enabled;
}
function render() {
  controls(true);
  notify("");
  document.body.className = last ? "result" : "";
  document.body.style.setProperty("--loud", "1");
  setHidden(true, "meter", "fixes");
  setHidden(!!last, "start");
  setHidden(!last, "results");
  setHidden(hiddenTone, "legend", "wordView", "breakdown");
  $("columns").style.gridTemplateColumns = hiddenTone ? "1fr" : "";
  setHidden(!last || !$("preview").checked, "adapt");
  setHidden(!last && !ref, "clear", "divider");
  txt("baseline", ref ? "Recalibrate voice" : "Calibrate voice");
  txt("hide", hiddenTone ? "Show scores" : "Hide scores");
  txt("label", last ? "Record again" : "Record prompt");
  txt("hint", ref ? "Mic off · Baseline in memory" : "Mic off · Nothing saved");
  if (!last) {
    headline(
      "English · Offline",
      "Say what’s on your mind",
      ref
        ? "Your voice is calibrated. Try a prompt in English."
        : "Record a prompt to see how each word shapes the overall tone.",
    );
    tint("Neutral");
    return;
  }
  const r = last.result,
    k = last.chosen || r.winner;
  tint(hiddenTone ? "Neutral" : k);
  const from = {
    voice: "Voice transcript",
    sample: "Sample prompt",
    typed: "Typed message",
    edited: "Edited transcript",
  }[last.kind];
  const second = channels[r.rank[1]];
  let description = last.chosen
    ? "Your correction sets the response style. Scores show the original estimate."
    : k === "Neutral"
      ? "No strong signal stood out in this message."
      : r.percentages[r.rank[1]] >= 40
        ? second + " also came through."
        : "The strongest signal in your message.";
  const doubt = doubtful(r.tokens);
  const trust = doubt
    ? { level: "Low", reason: "The recognizer was unsure about “" + doubt.word + "”." }
    : r.confidence;
  if (trust.level === "Low" && !last.chosen && !doubt && !last.uncertain)
    description = trust.reason + " Correct the tone if this reading is wrong.";
  if (doubt)
    description =
      "The recognizer was unsure about “" +
      doubt.word +
      "”, which changes the reading. Check the transcript.";
  else if (last.uncertain)
    description =
      "Some words may be off. Check the transcript and edit any mistakes.";
  headline(
    from,
    hiddenTone ? "Message analyzed" : k,
    hiddenTone
      ? "Scoring is hidden. You can still review the transcript."
      : description,
  );
  const basis = r.sentence ? "Words and sentence model" : "Words only";
  txt(
    "source",
    r.voice
      ? basis + " with calibrated delivery"
      : last.cur && !ref
        ? basis + " · Calibrate to include delivery"
        : basis,
  );
  txt("confidence", "Confidence " + trust.level.toLowerCase() + " · " + trust.reason);
  txt("transcript", last.text);
  txt("edit", last.cur ? "Edit transcript" : "Edit text");
  if (!hiddenTone) {
    drawScores(r);
    wordView(r);
  } else {
    txt("wordTitle", "Your words");
  }
  adapt(k);
  txt(
    "hint",
    last.cur
      ? "Mic off · Audio discarded"
      : "Mic off · Processed on this device",
  );
}
function pendingUI(t) {
  controls(false);
  document.body.className = "";
  tint("Neutral");
  setHidden(true, "results", "start");
  txt("label", "Opening mic…");
  txt("hint", "Only record your own voice.");
  headline(
    "Microphone",
    "Waiting for permission",
    "Allow microphone access to get started.",
  );
}
function recordingUI(t) {
  document.body.className = "live";
  $("meter").hidden = false;
  $("record").disabled = false;
  txt("label", t.calibrate ? "Set baseline" : "Stop & analyze");
  headline(
    "Recording",
    t.calibrate ? "Use your normal voice" : "Listening…",
    t.calibrate
      ? "“Can you walk me through this one more time?”"
      : "Speak in English. Your audio stays on this device.",
  );
  txt(
    "hint",
    ($("auto").checked
      ? "Pause for 1.4 seconds to finish"
      : "Press the button to finish") + " · 25 s limit",
  );
}
function busyUI() {
  document.body.className = "busy";
  $("meter").hidden = true;
  controls(false);
  headline(
    "Mic off · Local processing",
    "Transcribing…",
    "Whisper is turning your speech into words on this device.",
  );
  txt("label", "Analyzing…");
  txt("hint", "Your recording is discarded after transcription.");
}
function cancel() {
  if (capture) finish(true);
  else if (job) {
    endWorker();
    render();
  }
}
function reset() {
  cancel();
  ref = null;
  taught.clear();
  clearView();
  editing = false;
  document.querySelectorAll("dialog[open]").forEach((d) => d.close());
  render();
}
function openEdit(edit) {
  editing = edit;
  txt("editorTitle", edit ? "Review your words" : "Type a prompt");
  $("draft").value = edit ? last.text : "";
  txt(
    "editHelp",
    edit && last.cur
      ? "Correct the words. Your original delivery stays the same."
      : "Only the words in this box will be scored.",
  );
  $("editor").showModal();
  $("draft").focus();
}
$("editor").onclose = () => {
  $("draft").value = "";
};
$("write").onclick = () => openEdit(false);
$("edit").onclick = () => openEdit(true);
$("apply").onclick = () => {
  let s = $("draft").value.trim();
  if (!/[\p{L}\p{N}]/u.test(s)) {
    txt("editHelp", "Please enter a few words.");
    return;
  }
  const voice = editing ? last?.cur : null;
  $("editor").close();
  message(s, voice, voice ? "edited" : "typed");
};
$("draft").onkeydown = (e) => {
  if ((e.ctrlKey || e.metaKey) && e.key === "Enter") $("apply").click();
};
$("hide").onclick = () => {
  hiddenTone = !hiddenTone;
  render();
};
$("correct").onclick = () => {
  $("fixes").hidden = !$("fixes").hidden;
};
$("clear").onclick = reset;
$("record").onclick = () => (capture ? finish() : begin());
$("baseline").onclick = () => begin(true);
$("cancel").onclick = cancel;
$("preview").onchange = render;
$("blend").onchange = () => {
  if (!last) return;
  const chosen = last.chosen;
  message(last.text, last.cur, last.kind, last.uncertain, last.sample, last.heard);
  // Toggling voice cues re-scores the same take; keep the user's tone correction.
  if (chosen) {
    last.chosen = chosen;
    render();
  }
};
for (const id of ["about", "why", "settings"])
  $(id).onclick = () => $("info").showModal();
document
  .querySelectorAll(".close")
  .forEach((b) => (b.onclick = () => b.closest("dialog").close()));
document.addEventListener("keydown", (e) => {
  if (e.key === "Escape" && (capture || job)) cancel();
});
document.addEventListener("visibilitychange", () => {
  if (document.hidden && capture)
    finish(true, "The window was hidden, so the recording was canceled.");
});
$("copy").onclick = async () => {
  const text = $("augmented").textContent;
  let copied = false;
  try {
    await navigator.clipboard.writeText(text);
    copied = true;
  } catch {
    // Older browsers or a denied permission: copy through a temporary selection.
    const area = make("textarea", "");
    area.value = text;
    area.setAttribute("readonly", "");
    area.style.position = "fixed";
    area.style.opacity = "0";
    document.body.append(area);
    area.select();
    copied = document.execCommand("copy");
    area.remove();
  }
  txt("copy", copied ? "Copied" : "Copy failed");
  setTimeout(() => txt("copy", "Copy prompt"), 1600);
};
window.addEventListener("pagehide", reset);
$("draft").value = "";
render();
