const $ = (id) => document.getElementById(id),
  txt = (id, v) => ($(id).textContent = v);
const bars = [],
  taught = new Map();
let copyTimer;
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
for (let i = 0; i < 50; i++) document.querySelector(".grille").append(make("i", ""));
samples.forEach(([label, text], i) => {
  function select() {
    $("picker").close();
    message(text, null, "sample", false, i);
    $("edit").focus({ preventScroll: true });
  }
  for (const id of ["samples", "choices"]) {
    const choice = button("", select, "sample");
    choice.append(make("b", "", label), make("span", "", text));
    $(id).append(choice);
  }
});
$("choose").onclick = () => $("picker").showModal();
for (const name of [...channels, "Neutral"]) {
  $("fixes").append(
    button(name, () => {
      if (!last) return;
      last.chosen = name;
      last.preferences = null;
      if (last.result.voice) {
        taught.delete(name);
        taught.set(name, last.result.voice.d.slice());
      }
      render();
      $("correct").focus();
    }),
  );
}
function headline(flag, title, sub) {
  txt("flag", flag);
  txt("progress", title);
  txt("sub", sub);
}
function notify(s) {
  txt("error", s);
  $("error").hidden = !s;
}
function clearView() {
  last = null;
  resetCopy();
  notify("");
  for (const id of [
    "scores",
    "transcript",
    "warning",
    "title",
    "lead",
    "explain",
    "polarity",
    "reply",
    "augmented",
    "source",
    "stylePreview",
  ])
    $(id).replaceChildren();
  $("draft").value = "";
  $("fixes").hidden = true;
  $("warning").hidden = true;
  $("sampleResponse").open = false;
  $("wordView").querySelector("details").open = false;
}
function message(text, cur, kind, uncertain = false, sample = -1, heard = null) {
  const voice = $("blend").checked ? voiceEvidence(cur, ref, taught) : null;
  const result = analyze(text, voice);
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
  const box = $("transcript");
  box.replaceChildren();
  if (hiddenTone) {
    box.textContent = last.text;
    return;
  }
  const polarity =
    result.points > 0 ? "Positive" : result.points < 0 ? "Negative" : "Neutral";
  txt("polarity", polarity + " · " + signed(result.points) + " on a scale of −10 to +10.");
  txt("explain", "Select any word to see its score.");
  // Preserve spaces, punctuation and code between the engine's token offsets.
  let end = 0;
  for (const [i, t] of result.tokens.entries()) {
    box.append(last.text.slice(end, t.start));
    end = t.end;
    const word = button(t.word, () => {
      box.querySelector('[aria-pressed="true"]')?.setAttribute("aria-pressed", "false");
      word.setAttribute("aria-pressed", "true");
      const cues = channels.filter((_, index) => t.cues[index] > 0);
      const details = [
        "“" + t.word + "” " + signed(t.score) + " (−10 to +10)",
        t.why,
        t.score !== t.base && "Base score " + signed(t.base),
        cues.length && "Possible cues for " + cues.join(", ").toLowerCase(),
        t.confidence < 0.5 && "Check this word against what you said.",
      ];
      txt("explain", details.filter(Boolean).join(" · "));
    }, "token");
    word.classList.toggle("cue", !!t.score || t.cues.some(v => v > 0));
    word.classList.toggle("doubt", t.confidence < 0.5);
    word.setAttribute("aria-pressed", "false");
    word.tabIndex = i === 0 ? 0 : -1;
    box.append(word);
  }
  box.append(last.text.slice(end));
}
// Keep one tab stop in a long transcript. Focus also follows pointer selection.
$("transcript").onfocusin = ({target}) => {
  if (!target.classList.contains("token")) return;
  $("transcript").querySelector('[tabindex="0"]').tabIndex = -1;
  target.tabIndex = 0;
};
$("transcript").onkeydown = (event) => {
  const box = $("transcript");
  const next = {
    ArrowLeft: event.target.previousElementSibling,
    ArrowRight: event.target.nextElementSibling,
    Home: box.firstElementChild,
    End: box.lastElementChild,
  }[event.key];
  if (next instanceof HTMLElement) {
    event.preventDefault();
    next.focus();
  }
};
// Words, not percentages: a strength is not a probability that someone feels this.
function level(v) {
  return v >= 75 ? "Strong" : v >= 45 ? "Moderate" : v >= 20 ? "Weak" : "None";
}
function drawScores(result) {
  const box = $("scores");
  box.replaceChildren();
  channels.forEach((name, i) => {
    const v = result?.percentages[i];
    const root = make("div", "signal"),
      row = make("div", "row"),
      bar = make("div", "track");
    row.append(make("b", "", name), make("strong", "", result ? level(v) : "—"));
    bar.setAttribute("aria-hidden", "true");
    for (let index = 0; index < 10; index++) {
      bar.append(make("i", index < Math.round(v / 10) ? "on" : ""));
    }
    if (!result) {
      root.append(row, bar);
      box.append(root);
      return;
    }
    root.classList.toggle("highest", v >= 20 && v === result.percentages[result.rank[0]]);
    const detail = make("div", "reason");
    const cues = result.tokens
      .filter((t) => t.cues[i] > 0)
      .sort((a, b) => b.cues[i] - a.cues[i]);
    const voiceAdd = v - Math.round(100 * result.signals[i]);
    const phrases = [...new Set(cues.map((t) => t.word))]
      .slice(0, 5)
      .map((w) => "“" + w + "”")
      .join(", ");
    detail.textContent =
      "Strength " +
      v +
      " of 100 · " +
      (phrases ? "Word cues from " + phrases : "No matching word cues") +
      (result.voice ? " · Voice added " + voiceAdd + " points" : "");
    detail.hidden = true;
    detail.id = "reason-" + i;
    const reveal = button("", null, "evidence");
    reveal.setAttribute("aria-expanded", "false");
    reveal.setAttribute("aria-controls", detail.id);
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
const styleFields = ["length", "depth", "structure"].map($);
function suggestion() {
  return instructionFor(last.chosen || last.result.winner, last.result, !!last.chosen);
}
function adapt() {
  resetCopy();
  const original = $("only").checked;
  const box = $("augmented");
  box.replaceChildren(last.text);
  if (!original) {
    const instruction = last.preferences?.filter(Boolean).join(" ") || suggestion();
    box.append(make("span", "addition", "\n\n" + instruction));
  }
  const preset = !original && !last.preferences && [0, 1].includes(last.sample);
  $("sampleResponse").hidden = !preset;
  txt("reply", preset ? guides[last.chosen || last.result.winner][2 + last.sample] : "");
}
$("only").onchange = adapt;
function previewStyle() {
  const custom = styleFields.map(s => s.value).filter(Boolean).join(" ");
  txt("stylePreview", custom || "Suggested instruction · " + suggestion());
  $("useStyle").disabled = !custom;
}
$("prefs").onclick = () => {
  styleFields.forEach((field, i) => field.value = last.preferences?.[i] || "");
  previewStyle();
  $("preferences").showModal();
};
styleFields.forEach(field => field.onchange = previewStyle);
function setStyle(values) {
  last.preferences = values;
  $("only").checked = false;
  $("preferences").close();
  adapt();
}
$("useStyle").onclick = () => setStyle(styleFields.map(field => field.value));
$("suggest").onclick = () => setStyle(null);

function controls(enabled) {
  $("record").disabled = !enabled;
  $("settings").disabled = $("why").disabled = !enabled;
  setHidden(!enabled, "write", "controls");
  setHidden(enabled, "cancel", "recording");
  setHidden(!enabled || !last, "results", "reading", "choose");
  setHidden(!enabled || !!last, "start");
  setHidden(!enabled || !last || !$("preview").checked, "adapt");
  $("copyOriginal").hidden = $("preview").checked;
  $("meter").hidden = true;
}
function render() {
  controls(true);
  notify("");
  document.body.className = last ? "result" : "";
  $("fixes").hidden = true;
  $("correct").setAttribute("aria-expanded", "false");
  setHidden(hiddenTone, "wordView", "breakdown");
  $("columns").classList.toggle("single", hiddenTone);
  $("clear").hidden = !last && !ref;
  txt("baseline", ref ? "Recalibrate voice" : "Calibrate voice");
  txt("hide", hiddenTone ? "Show scores" : "Hide scores");
  txt("label", last ? "Record again" : "Record prompt");
  txt("flag", "English · 25 s limit");
  txt("hint", ref ? "Mic off · Voice calibrated" : "Mic off · Audio stays on device");
  txt("signalHelp", last
    ? "These estimates can be wrong. Select a bar to see why."
    : "Record, type or choose a sample to see estimated strengths.");
  drawScores(last?.result);
  if (!last) return;

  const r = last.result;
  const number = n => String(n).padStart(2, "0");
  const sourceLabel = { typed: "Typed text", edited: "Edited transcript", voice: "Voice transcript" };
  txt("sampleNo", sourceLabel[last.kind] || "Sample " + number(last.sample + 1) + " / " + number(samples.length));
  txt("sampleTitle", samples[last.sample]?.[0] || "Try a sample");
  txt("lead", last.chosen ? "Your correction" : "Possible leading signal");
  txt("title", last.chosen || r.winner);
  const doubt = doubtful(r.tokens);
  $("warning").hidden = !doubt && !last.uncertain;
  txt("warning", doubt
    ? "Check “" + doubt.word + "”. Whisper was unsure of this word and it affects the reading."
    : last.uncertain ? "Whisper may have missed words. Check the transcript." : "");
  txt("source", last.chosen ? "Your correction · " + last.chosen :
    r.voice ? "Words + calibrated voice" : "Words only");
  txt("editLabel", last.cur ? "Edit transcript" : "Edit text");
  wordView(r);
  adapt();
  if (last.cur) txt("hint", "Mic off · Audio discarded");
}
function pendingUI(t) {
  controls(false);
  document.body.className = "";
  drawScores(null);
  txt("signalHelp", "Waiting for a message to analyze.");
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
  $("only").checked = false;
  styleFields.forEach(field => field.value = "");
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
  const s = $("draft").value;
  if (!/[\p{L}\p{N}]/u.test(s)) {
    txt("editHelp", "Please enter a few words.");
    return;
  }
  const voice = editing ? last?.cur : null;
  const preferences = editing ? last?.preferences : null;
  $("editor").close();
  message(s, voice, voice ? "edited" : "typed");
  if (last && preferences) {
    last.preferences = preferences;
    adapt();
  }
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
  $("correct").setAttribute("aria-expanded", String(!$("fixes").hidden));
};
$("clear").onclick = reset;
$("record").onclick = () => (capture ? finish() : begin());
$("baseline").onclick = () => begin(true);
$("cancel").onclick = cancel;
$("preview").onchange = render;
$("blend").onchange = () => {
  if (!last) return;
  const voice = $("blend").checked ? voiceEvidence(last.cur, ref, taught) : null;
  last.result = analyze(last.text, voice);
  attachConfidence(last.result.tokens, last.heard);
  render();
};
for (const id of ["about", "why", "settings"])
  $(id).onclick = () => {
    $("info").showModal();
    $("info").scrollTop = 0;
  };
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
$("copy").onclick = () => copyPrompt("copyLabel", $("augmented").textContent);
$("copyOriginal").onclick = () => copyPrompt("copyOriginal", last.text);
function resetCopy() {
  clearTimeout(copyTimer);
  txt("copyLabel", "Copy prompt");
  txt("copyOriginal", "Copy original");
  txt("clipboardStatus", "");
}
async function copyPrompt(id, text) {
  resetCopy();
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
    try {
      copied = document.execCommand("copy");
    } catch {
      copied = false;
    } finally {
      area.remove();
    }
  }
  if (!last || text !== (id === "copyLabel" ? $("augmented").textContent : last.text)) return;
  const status = copied ? "Copied" : "Copy failed";
  txt(id, status);
  txt("clipboardStatus", status);
  copyTimer = setTimeout(resetCopy, 1600);
}
window.addEventListener("pagehide", reset);
$("draft").value = "";
render();
