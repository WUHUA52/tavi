// Sentiment is signed. Emotion channels are independent, unsigned evidence.
// The language rules supplement VADER for spoken instructions and technical jargon.
const channels = ["Frustration", "Disappointment", "Urgency", "Excitement"];
const dictionary = new Map();
function group(words, value, fr = 0, di = 0, ur = 0, ex = 0) {
  for (const word of words.split(" "))
    dictionary.set(word, { value, cues: [fr, di, ur, ex] });
}
group(
  "the a an that which this it to is are be do did am and of in of up down now again today tonight out on just kind most only if as then for about will can would should you i my me your they we i'm it's i've i’m i'd he's she's yes okay ok oh what when how why with want need let please show help tell find give make explain tell check get put use set run code bugfix debug read write file windows commit push pull stack object null false true final test tests try catch default drop deadlock kill terminate process stop start criticality class python java script git merge branch main loop array list index grade project assignment lecture exam question answer solve update solution issue problem point step time working work works prompt high low change changes output returns return",
  0,
);
group(
  "frustration frustrated frustrating frustrates frustrate infuriating infuriated furious enraged livid pissed",
  -9,
  0.96,
  0.09,
);
group(
  "annoying annoyed irritating irritated aggravating angry mad anger ridiculous absurd dumb stupid",
  -7,
  0.82,
  0.06,
);
group(
  "hate hates hated hating awful terrible trash garbage horrible useless worst sucks suck shitty bullshit",
  -9,
  0.71,
  0.31,
);
group("damn dammit crap shit fuck freaking fucking", -6, 0.65, 0.06);
group(
  "struggling struggle stuck blocked confused confusing impossible difficult pain trouble",
  -4,
  0.46,
  0.17,
);
group(
  "broken broke breaking crash crashing crashes crashed fails failed failing failure error errors wrong incorrect buggy missing lost",
  -5,
  0.46,
  0.32,
);
group("bad poorly worse poor ugly", -5, 0.3, 0.39);
group(
  "disappointment disappoint disappointed disappointing disappoints heartbroken devastated",
  -9,
  0.05,
  0.96,
);
group(
  "sad sadder sadness unhappy underwhelmed underwhelming bummed discouraged disappointedly",
  -7,
  0.03,
  0.84,
);
group(
  "unfortunately regret shame sadly upset unsatisfied dissatisfied wasted waste",
  -6,
  0.21,
  0.7,
);
group("expected expecting hoped hoping", 0);
group(
  "urgent urgently urgency asap immediately hurry emergency emergencies",
  0,
  0,
  0,
  0.98,
);
group("quickly quick faster fast soon rush deadline late", 0, 0, 0, 0.55);
group("overdue", -3, 0.1, 0.1, 0.74);
group(
  "excited exciting excitement ecstatic thrilled thrilling stoked hyped incredible amazing awesome fantastic brilliant wonderful yay wow",
  9,
  0,
  0,
  0,
  0.94,
);
group(
  "perfect perfectly excellent beautiful love loved loving adore delighted proud best",
  8,
  0,
  0,
  0,
  0.79,
);
group(
  "great happy glad nice cool impressive fun finally success successful solved fixed passed",
  6,
  0,
  0,
  0,
  0.57,
);
group(
  "good helpful better easy enjoy enjoyed useful appreciate",
  5,
  0,
  0,
  0,
  0.29,
);
group("thanks thank grateful", 4, 0, 0, 0, 0.12);
group("fine sure", 1);
group("fix correct", 0);
const invert = new Set(
  "no not never neither nor nothing nobody none nowhere hardly without cannot can't couldn't doesn't don't didn't hasn't haven't hadn't won't wouldn't shouldn't isn't wasn't aren't weren't ain't".split(
    " ",
  ),
);
const pivot = new Set([
  "but",
  "however",
  "yet",
  "although",
  "except",
  "instead",
]);
const boost = new Map(
  Object.entries({
    very: 1.3,
    really: 1.23,
    so: 1.23,
    quite: 1.1,
    incredibly: 1.4,
    extremely: 1.5,
    absolutely: 1.45,
    super: 1.38,
    totally: 1.3,
    beyond: 1.3,
    too: 1.15,
    slightly: 0.48,
    almost: 0.65,
    little: 0.64,
    somewhat: 0.68,
    pretty: 1.08,
    barely: 0.4,
    kinda: 0.6,
  }),
);
function signed(n) {
  return (n > 0 ? "+" : "") + n;
}
function language(text) {
  const tokens = Array.from(
    text.matchAll(/[\p{L}\p{M}\p{N}]+(?:['’][\p{L}\p{M}\p{N}]+)*/gu),
    (m) => ({
      word: m[0],
      key: m[0].toLowerCase().replaceAll("’", "'"),
      start: m.index,
      end: m.index + m[0].length,
    }),
  );
  let recent = [],
    cueSum = [0, 0, 0, 0],
    sum = 0,
    count = 0,
    focus = 1,
    priorCue = false;
  for (const [i, t] of tokens.entries()) {
    const k = t.key,
      prev = tokens[i - 1],
      next = tokens[i + 1],
      after = next?.key || "";
    const sep = text.slice(prev?.end || 0, t.start),
      end = text.slice(t.end, next?.start ?? text.length);
    if (/[.!?;,:\n]/u.test(sep) || pivot.has(k) || k === "and") {
      recent = [];
      priorCue = false;
    }
    if (/[.!?;\n]/.test(sep)) focus = 1;
    if (pivot.has(k)) focus = 1.14;
    const before = recent.at(-1) || "",
      phrase = [...recent, k].join(" "),
      context = phrase.split(" ").slice(-5).join(" ");
    const known = dictionary.get(k),
      raw = Object.hasOwn(lexicon, k) ? Math.round(2.5 * lexicon[k]) : 0;
    let value = known?.value ?? raw,
      cues = known?.cues.slice() || [
        Math.max(0, -value * 0.038),
        Math.max(0, -value * 0.038),
        0,
        Math.max(0, value * 0.048),
      ];
    let why = known
      ? "Prompt vocabulary"
      : raw
        ? "VADER word rating"
        : "No polarity cue found";
    let flip = recent.slice(-3).filter((w) => invert.has(w)).length % 2 === 1;
    // "Nothing is better" is praise, not a negated comparison.
    if (k === "better" && recent.slice(-3).includes("nothing")) flip = false;
    let intensity = recent
      .slice(-2)
      .reduce((p, w) => p * (boost.get(w) || 1), 1);
    function set(v, fr, di, ur, ex, reason) {
      value = v;
      cues = [fr, di, ur, ex];
      why = reason;
      flip = false;
      intensity = 1;
    }
    if (pivot.has(k) || invert.has(k) || boost.has(k)) {
      set(
        0,
        0,
        0,
        0,
        0,
        invert.has(k)
          ? "Can reverse a nearby cue"
          : boost.has(k)
            ? "Changes nearby intensity"
            : "Signals a change of emphasis",
      );
    } else if (
      (k === "like" &&
        ["i", "we", "he", "she", "they", "you"].includes(after)) ||
      (k === "like" &&
        [
          "looks",
          "look",
          "sounds",
          "sound",
          "act",
          "feel",
          "feels",
          "something",
          "things",
          "just",
          "would",
        ].includes(before))
    ) {
      set(0, 0, 0, 0, 0, "Comparison or request");
    } else if (k === "only" && before === "not") {
      set(0, 0, 0, 0, 0, "Context word");
    } else if (
      /\b(?:lack of|without any|not a sense of) (?:urgency|excitement|frustration|disappointment)$/.test(context)
    ) {
      set(0, 0, 0, 0, 0, "Describes an absent feeling");
    } else if (
      ["fixed", "solved", "resolved", "improved", "corrected"].includes(k) &&
      /\b(?:need|needs|want|wants|please get|can you get|could you get|has to be|have to be)\b/.test(context) &&
      !/\b(?:already|finally|just|now|has been|was)\b/.test(context)
    ) {
      set(0, 0, 0, 0, 0, "A requested outcome, still pending");
    } else if (
      /\b(?:no rush|take your time|not (?:that |very )?urgent|no hurry|no urgency|no pressure|no need to hurry|no problem|no worries|no issues|no errors|no error|not only)$/.test(
        context,
      )
    ) {
      set(0, 0, 0, 0, 0, "Neutral phrase");
    } else if (
      /\b(?:can[’']t wait|cannot wait)$/.test(context) &&
      !["any", "anymore", "much", "longer", "until"].includes(after)
    ) {
      set(7, 0, 0, 0, 0.81, "Anticipation");
    } else if (
      /\b(?:right now|right away|this instant|at once|asap|as possible|running out of time|due (?:today|tonight|now|soon)|deadline (?:today|tonight))$/.test(
        context,
      ) &&
      !flip
    ) {
      set(0, 0, 0, 0.93, 0, "Time pressure can be neutral in sentiment");
    } else if (
      /\b(?:minutes|seconds|hours)$/.test(k) &&
      (/\b(?:in|only|have|got|within|due)\b/.test(context) || after === "left")
    ) {
      set(0, 0, 0, k === "hours" ? 0.56 : 0.86, 0, "Short time window");
    } else if (
      (before === "by" &&
        /^(?:[0-9]{1,2}|tonight|tomorrow|noon|midnight)$/.test(k)) ||
      (/\b(?:due|deadline|submit|need|finish|asap)\b/.test(context) &&
        ["tonight", "today", "tomorrow"].includes(k))
    ) {
      set(0, 0, 0, 0.67, 0, "Deadline");
    } else if (
      k === "now" &&
      recent.some((w) =>
        [
          "need",
          "fix",
          "send",
          "hurry",
          "finish",
          "due",
          "answer",
          "help",
          "submit",
          "want",
          "done",
        ].includes(w),
      ) &&
      !flip
    ) {
      set(0, 0, 0, 0.78, 0, "Immediate request");
    } else if (
      /\b(?:let (?:me|us) down|fell short|expected better|(?:not|isn't|wasn't) what (?:i|we) (?:wanted|expected|asked|hoped)|gave up|waste of time)$/.test(
        context,
      )
    ) {
      set(-7, 0.15, 0.84, 0, 0, "Unmet expectation");
    } else if (
      /\b(?:fed up|sick of|tired of|over and over|how many times|third time|fourth time|every single time|keeps failing|keep failing|keeps crashing)$/.test(
        context,
      )
    ) {
      set(-7, 0.83, 0.18, 0, 0, "Repeated problem");
    } else if (
      (k === "again" || k === "still") &&
      (priorCue ||
        ["broken", "wrong", "fails", "failing", "stuck", "crashing"].includes(
          after,
        ))
    ) {
      set(-3, 0.55, 0.17, 0, 0, "Problem is recurring");
    } else if (k === "right" && flip && after !== "now" && after !== "away") {
      set(-5, 0.42, 0.45, 0, 0, "Says something is incorrect");
    } else if (
      [
        "work",
        "works",
        "working",
        "help",
        "fix",
        "fixed",
        "run",
        "load",
        "open",
        "understand",
        "compile",
        "pass",
        "solve",
        "solved",
        "respond",
        "listen",
        "happen",
        "correct",
      ].includes(k) &&
      flip
    ) {
      set(-5, 0.58, 0.32, 0, 0, "Negated action or unsuccessful result");
    } else if (
      (k === "right" && after === "now") ||
      (k === "time" && before === "your") ||
      k === "still" ||
      k === "much" ||
      k === "just"
    ) {
      set(0, 0, 0, 0, 0, "Context word");
    }
    if (value === 0 && cues.every((x) => !x) && why === "Prompt vocabulary")
      why = "Neutral in this context";
    t.base = value;
    if (
      ["good", "nice", "great", "awesome", "perfect", "amazing"].includes(k) &&
      /[,!.]/.test(end) &&
      /\b(?:broken|broke|crashed|crashes|failed|fails|failing|worse|another (?:error|bug|crash|failure))\b/i.test(
        text.slice(t.end, t.end + 42),
      )
    ) {
      set(-3, 0.45, 0.3, 0, 0, "Possible sarcasm before a setback");
    }
    if (before === k && (value || cues.some(Boolean))) intensity *= 1.16;
    if (/!/.test(end) && value) intensity *= 1.08;
    if (flip && (value || cues.some(Boolean))) {
      // A negated mild word ("not sure") is weaker evidence than "not happy".
      if (value > 0) cues = [0.15, 0.57, 0, 0].map((c) => c * clamp(value / 6));
      else cues = [0, 0, 0, 0];
      value = -value * 0.72;
      why += " · negation";
    }
    if (intensity !== 1 && (value || cues.some(Boolean)))
      why += intensity > 1 ? " · stronger emphasis" : " · softened";
    t.score = clamp(Math.round(value * intensity), -10, 10) || 0;
    t.why = why;
    t.cues = cues.map((v) => clamp(v * intensity * focus));

    if (
      /\b(?:define|meaning of|talk about|learn about|learning about|word|explain the term|explain what)\b/.test(
        context,
      ) &&
      [
        "anger",
        "frustration",
        "urgency",
        "disappointment",
        "excitement",
        "love",
        "hate",
      ].includes(k)
    ) {
      t.cues = [0, 0, 0, 0];
      t.why += " · mentioned as a topic";
    }
    t.cues.forEach((v, j) => (cueSum[j] = 1 - (1 - cueSum[j]) * (1 - v)));
    if (t.score) {
      sum += t.score * focus;
      count += focus;
      if (t.score < 0) priorCue = true;
    }
    // Consume modifiers once and keep neutral fillers from carrying a negation too far.
    recent.push(k);
    if (recent.length > 7) recent.shift();
    if (
      (before === "not" && k === "only") ||
      (flip &&
        (t.base || t.cues.some(Boolean) || k === "rush" || k === "urgent"))
    ) {
      recent = recent.map((x) => (invert.has(x) ? "" : x));
    }
  }
  return {
    tokens,
    points: count ? Math.round((10 * sum) / count) / 10 : 0,
    signals: cueSum,
  };
}
function voiceEvidence(cur, ref, taught) {
  if (!cur || !ref || cur.clip > 0.14 || cur.sec < 0.7) return null;
  const d = cur.vec.map((v, i) => (i === 1 ? 0 : v - ref.vec[i])); // Discard absolute gain difference.
  const [pitch, , width, , , , density, rate] = d;
  // Compare class evidence to an unchanged delivery. Energy can still vary *within* a take.
  const zero = d.map(() => 0);
  const softmax = (s) => {
    const p = s.map((v) => Math.exp(v));
    return p.map((v) => v / p.reduce((a, b) => a + b));
  };
  const acts = (v) => {
    let [a, h, n, s] = softmax(logits(emoModel, v));
    let u = 1 / (1 + Math.exp(-logits(urgentModel, v)[0]));
    return [a, s, u, h];
  };
  const initial = acts(zero);
  let evidence = acts(d).map((v, i) =>
    clamp((v - initial[i]) / (1 - initial[i])),
  );
  evidence[0] = clamp(
    Math.max(evidence[0], 0.08 * rate + 0.05 * width + 0.45 * density),
  );
  let best = 0.58,
    match = null;
  for (let [label, sample] of taught) {
    const dist = Math.sqrt(
      avg(d.map((x, i) => ((x - sample[i]) / emoModel.scale[i]) ** 2)),
    );
    if (dist < best) {
      best = dist;
      match = label;
    }
  }
  if (match) evidence = channels.map((x) => (x === match ? 1 : 0));
  return { d, evidence, match, pitch, width, rate };
}
function analyze(text, voice) {
  const data = language(text);
  // Strong explicit words retain their meaning. Voice can add at most 22 points.
  const percentages = data.signals.map((v, i) =>
    Math.round(100 * clamp(v + (1 - v) * (voice?.evidence[i] || 0) * 0.22)),
  );
  const top = Math.max(...percentages);
  const rank = percentages
    .map((v, i) => i)
    .sort((a, b) => percentages[b] - percentages[a]);
  const winner = top < 20 ? "Neutral" : channels[rank[0]];
  return { ...data, percentages, rank, winner, voice };
}
