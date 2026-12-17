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
      // Only the latest correction for this take can teach a later take.
      if (last.taughtLabel) taught.delete(last.taughtLabel);
      last.taughtLabel = null;
      if (last.result.voice) {
        last.taughtLabel = name;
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
  cancelRefinement();
  $("augmented").value = "";
  txt("draftStatus", "");
  last = null;
  notify("");
  for (const id of [
    "scores",
    "transcript",
    "words",
    "explain",
    "polarity",
    "reply",
    "source",
    "wordTitle",
    "strategy",
    "planSummary",
  ])
    $(id).replaceChildren();
  $("draft").value = "";
  $("fixes").hidden = true;
  $("preferences").open = false;
  $("original").checked = false;
  for (const id of ["length", "depth", "structure"]) $(id).value = "";
}
function message(text, cur, kind, uncertain = false, sample = -1, heard = null) {
  // Reuse the original evidence when editing or toggling this take.
  // Its own correction must never become evidence for its own score.
  const sameTake = cur && last?.cur === cur;
  const delivery = sameTake ? last.delivery : voiceEvidence(cur, ref, taught);
  const result = analyze(text, $("blend").checked ? delivery : null);
  if (!result.tokens.length) {
    notify("Enter a few words to analyze.");
    return;
  }
  attachConfidence(result.tokens, heard);
  const prior = sameTake || kind === "edited" ? last : null;
  clearView();
  last = { text, cur, kind, uncertain, sample, result, heard, delivery,
    chosen: prior?.chosen, taughtLabel: prior?.taughtLabel };
  last.preferences = prior?.preferences || {};
  $("original").checked = !!last.preferences.original;
  for (const id of ["length", "depth", "structure"]) $(id).value = last.preferences[id] || "";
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
// Each percentage is the strength of a cue, independent of the other bars.
function level(v) {
  return v >= 75 ? "Strong" : v >= 45 ? "Moderate" : v >= 20 ? "Weak" : v ? "Trace" : "None";
}
function drawScores(result) {
  const box = $("scores");
  box.replaceChildren();
  result.percentages.forEach((v, i) => {
    const root = make("div", "signal"),
      row = make("div", "row"),
      bar = make("div", "track"),
      fill = make("div", "fill");
    row.append(make("b", "", channels[i]), make("strong", "", level(v) + " · " + v + "%"));
    fill.style.width = v + "%";
    fill.style.background = highlights[i];
    bar.append(fill);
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
      (phrases ? "Word cues from " + phrases : "No matching word cues") +
      (result.voice ? " · Words " + (v - voiceAdd) + " points · Voice +" + voiceAdd : "");
    detail.hidden = true;
    const reveal = button("", null, "evidence");
    reveal.setAttribute("aria-expanded", "false");
    reveal.setAttribute(
      "aria-label",
      channels[i] + " " + v + "% signal strength, " + level(v).toLowerCase() + " · Show evidence",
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
let localModelReady = false;
let refining = null;
async function checkLocalModel() {
  try {
    // Never request installation or fall back to a hosted model.
    localModelReady = await globalThis.LanguageModel?.availability() === "available";
  } catch {
    localModelReady = false;
  }
  $("refine").hidden = !canPolish();
}
function canPolish() {
  return localModelReady && last?.plan && !last.plan.locked && !last.preferences.original &&
    last.editedPrompt === undefined && $("comparison").hidden;
}
function clearComparison() {
  $("comparison").hidden = $("rulesLabel").hidden = true;
  $("polished").value = "";
}
function cancelRefinement() {
  clearComparison();
  refining?.abort();
  refining = null;
  $("refine").disabled = false;
  txt("refine", "Polish on device");
}
function displayDraft() {
  const edited = last.editedPrompt !== undefined && !last.preferences.original;
  const draft = $("augmented");
  draft.value = edited ? last.editedPrompt : last.plan.prompt;
  draft.readOnly = !!last.plan.locked;
  $("restore").hidden = !edited;
  $("refine").hidden = !canPolish();
  $("copy").disabled = !draft.value.trim();
  txt("draftStatus", !$("comparison").hidden ?
    "Copy prompt uses the rule-based draft until you choose the polished version." : draft.readOnly ? "Original wording preserved." : edited ?
    "Edited draft. Restore the rewrite to apply new preferences." :
    "Review and edit before copying. Your original stays above.");
  for (const select of $("choices").querySelectorAll("select")) select.disabled = draft.readOnly || edited;
}
function adapt(k) {
  const plan = responsePlan(last.text, last.result, last.chosen, last.preferences);
  if (plan.locked || last.plan?.prompt !== plan.prompt || last.plan?.summary !== plan.summary) cancelRefinement();
  last.plan = plan;
  txt("strategy", hiddenTone ? "Local preview" : plan.label);
  txt("planSummary", plan.summary);
  displayDraft();
  const preset = (last.sample === 0 || last.sample === 1) && !last.preferences.original;
  $("sampleResponse").hidden = !preset;
  txt("reply", preset ? sampleReplies[k][last.sample] : "");
}
$("augmented").oninput = () => {
  cancelRefinement();
  last.editedPrompt = $("augmented").value;
  displayDraft();
};
$("restore").onclick = () => {
  cancelRefinement();
  delete last.editedPrompt;
  displayDraft();
};
$("refine").onclick = async () => {
  if (!canPolish() || refining) return;
  const draft = $("augmented").value;
  if (!draft.trim()) return;
  const controller = new AbortController();
  const { signal } = controller;
  refining = controller;
  $("refine").disabled = true;
  txt("refine", "Polishing…");
  let session;
  try {
    await checkLocalModel();
    if (signal.aborted || !canPolish()) return;
    const model = globalThis.LanguageModel;
    session = await model.create({ signal, initialPrompts: [{
      role: "system",
      content: "Rewrite the supplied user request as a clear standalone prompt for another assistant. Never answer it. Return only the rewritten prompt. Lead with the specific task, integrate the desired level of detail naturally, and retain relevant context, previous attempts, names, negations, numbers, quoted text, code and constraints exactly. Remove conversational filler. Do not invent requirements or add a response preferences section. Explicit requests take priority over suggested style."
    }] });
    if (signal.aborted) return;
    const revised = (await session.prompt(JSON.stringify({
      request: last.text, suggestedStyle: last.plan.summary, draft
    }), { signal })).trim();
    if (signal.aborted) return;
    if (!revised || !retainsDetails(draft, revised)) throw Error("Missing details");
    $("polished").value = revised;
    $("comparison").hidden = $("rulesLabel").hidden = false;
    displayDraft();
    $("usePolish").focus();
  } catch {
    if (!signal.aborted) txt("draftStatus", "Couldn’t verify the local rewrite. Your draft is unchanged.");
  } finally {
    session?.destroy();
    if (refining === controller) {
      refining = null;
      $("refine").disabled = false;
      txt("refine", "Polish on device");
    }
  }
};
$("usePolish").onclick = () => {
  if (!last || last.plan.locked || $("comparison").hidden) return;
  last.editedPrompt = $("polished").value;
  clearComparison();
  displayDraft();
  $("augmented").focus();
};
$("discardPolish").onclick = () => {
  clearComparison();
  displayDraft();
  $("augmented").focus();
};
checkLocalModel();
$("preferences").onchange = () => {
  if (!last) return;
  last.preferences = {
    original: $("original").checked,
    length: $("length").value,
    depth: $("depth").value,
    structure: $("structure").value,
  };
  adapt(last.chosen || last.result.winner);
};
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
    edited: last.cur ? "Edited transcript" : "Edited text",
  }[last.kind];
  const second = channels[r.rank[1]];
  const tied = !last.chosen && k !== "Neutral" &&
    r.percentages[r.rank[1]] === r.percentages[r.rank[0]];
  let description = last.chosen
    ? "Your correction sets the response style. Scores show the original estimate."
    : k === "Neutral"
      ? "No clear signal stood out. Tavi may have missed the tone."
      : tied
        ? "Several signals tied. Choose Correct tone to set the response style."
        : r.percentages[r.rank[1]] >= 40
          ? second + " also came through."
          : "The strongest signal in your message.";
  const doubt = doubtful(r.tokens);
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
    hiddenTone ? "Message analyzed" : tied ? "Mixed signals" : k,
    hiddenTone
      ? "Scoring is hidden. You can still review the transcript."
      : description,
  );
  txt(
    "source",
    r.voice
      ? "Language + calibrated delivery"
      : last.cur && !ref
        ? "Words only · Calibrate to include delivery"
        : "Words only",
  );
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
  const s = $("draft").value;
  if (!/[\p{L}\p{N}]/u.test(s)) {
    txt("editHelp", "Please enter a few words.");
    return;
  }
  const voice = editing ? last?.cur : null;
  $("editor").close();
  message(s, voice, editing ? "edited" : "typed");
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
  last.result = analyze(last.text, $("blend").checked ? last.delivery : null);
  attachConfidence(last.result.tokens, last.heard);
  render();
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
  const text = $("augmented").value;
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
      area.value = "";
      area.remove();
    }
  }
  txt("copy", copied ? "Copied" : "Copy failed");
  setTimeout(() => txt("copy", "Copy prompt"), 1600);
};
window.addEventListener("pagehide", reset);
$("draft").value = "";
render();
