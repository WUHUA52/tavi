// Sentiment is signed. Emotion channels are independent, unsigned evidence.
// The language rules supplement VADER for spoken instructions and technical jargon.
const channels = ["Frustration", "Disappointment", "Urgency", "Excitement"];
const dictionary = new Map();
function group(words, value, fr = 0, di = 0, ur = 0, ex = 0) {
  for (const word of words.split(" "))
    dictionary.set(word, { value, cues: [fr, di, ur, ex] });
}
group(
  "the a an that which this it to is are be do did am and of in of up down now again today tonight out on just kind most only if as then for about will can would should you i my me your they we i'm it's i've i’m i'd he's she's yes okay ok oh what when how why with want need let please show help tell find give make explain tell check get put use set run code bugfix debug read write file windows commit push pull stack object null false true final test tests try catch default drop deadlock kill terminate process stop start criticality class python java script git merge branch main loop array list index grade project assignment lecture exam question answer solve update solution issue problem point step time working work works prompt high low change changes output returns return empty honestly",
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
group("urgent urgently urgency asap immediately hurry", 0, 0, 0, 0.98);
group("emergency emergencies", -3, 0, 0, 0.98);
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
  "great happy glad nice cool impressive fun finally success successful solved fixed passed passes",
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
// A discourse marker of exasperation ("Seriously, why…"), with no polarity of its own.
group("seriously", 0, 0.35);

const words = (s) => new Set(s.split(" "));
const invert = words(
  "no not never neither nor nothing nobody none nowhere hardly without cannot can't couldn't doesn't don't didn't hasn't haven't hadn't won't wouldn't shouldn't isn't wasn't aren't weren't ain't",
);
// Text before "but" counts half; text after it counts a little more.
const contrast = words("but however yet");
// Text after "although" is conceded, so it counts half until the clause ends.
const concession = words("although though");
const pivots = new Set([...contrast, ...concession, "except", "instead"]);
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
// Problem words that name a topic in a plain question ("How do I handle errors?").
const technical = words(
  "error errors bug bugs crash crashes crashed crashing fail fails failed failing failure failures conflict conflicts exception exceptions wrong incorrect missing",
);
// First words of a question or instruction addressed to the assistant.
const asks = words(
  "how what why which where when who is are does do did can could would will should please explain check run write show tell debug handle add convert summarize define make give find list rename translate describe compare fix review test help",
);
// Signs that a problem is being lived through rather than asked about.
const persistence =
  /\b(?:again|still|keep|keeps|kept|every|always|anymore|same|won't|doesn't|didn't|isn't|can't|cannot|nothing|none|never|seriously|ugh)\b/;
const praise = words(
  "good nice great awesome perfect amazing wonderful fantastic brilliant love lovely",
);
const setback =
  /\b(?:broken|broke|crashed|crashes|crashing|failed|fails|failing|worse|nothing works|(?:doesn't|does not|won't|isn't|is not|not) work(?:s|ing)?|another (?:error|bug|crash|failure|conflict|merge conflict|problem|issue))\b/;

function signed(n) {
  return (n > 0 ? "+" : "") + n;
}
function isPivot(k, before, after) {
  // "not yet" and "yet again" are not contrasts.
  if (k === "yet") return !invert.has(before) && after !== "again";
  return pivots.has(k);
}

// Each rule reads the context of one word and returns
// [score, frustration, disappointment, urgency, excitement, reason], or nothing.
// The first rule that matches decides the word's base reading.
const rules = [
  function sarcasticThanks(c) {
    if ((c.k === "thanks" || c.k === "thank") && /^\s+(?:you\s+)?for nothing\b/.test(c.ahead))
      return [0, 0, 0, 0, 0, "Part of a sarcastic phrase"];
    if (c.k === "nothing" && /\bthanks? (?:you )?for nothing$/.test(c.context))
      return [-6, 0.7, 0.3, 0, 0, "Sarcastic thanks"];
  },
  function unmetAfterContrast(c) {
    // "…but it doesn't." The negation closes the clause, so the outcome failed.
    if (invert.has(c.k) && c.k !== "no" && c.sawContrast && c.closesClause)
      return [-4, 0.3, 0.6, 0, 0, "Unmet outcome after a contrast"];
  },
  function modifier(c) {
    if (c.pivot) return [0, 0, 0, 0, 0, "Signals a change of emphasis"];
    if (invert.has(c.k)) return [0, 0, 0, 0, 0, "Can reverse a nearby cue"];
    if (boost.has(c.k)) return [0, 0, 0, 0, 0, "Changes nearby intensity"];
  },
  function comparisonLike(c) {
    if (
      c.k === "like" &&
      (["i", "we", "he", "she", "they", "you"].includes(c.after) ||
        ["looks", "look", "sounds", "sound", "act", "feel", "feels", "something", "things", "just", "would"].includes(c.before))
    )
      return [0, 0, 0, 0, 0, "Comparison or request"];
  },
  function notOnly(c) {
    if (c.k === "only" && c.before === "not") return [0, 0, 0, 0, 0, "Context word"];
  },
  function absentFeeling(c) {
    if (/\b(?:lack of|without any|not a sense of) (?:urgency|excitement|frustration|disappointment)$/.test(c.context))
      return [0, 0, 0, 0, 0, "Describes an absent feeling"];
  },
  function topicMention(c) {
    const topics = ["anger", "frustration", "urgency", "disappointment", "excitement", "sadness", "happiness", "emotion", "emotions"];
    if (
      (topics.includes(c.k) || c.k === "love" || c.k === "hate") &&
      /\b(?:define|definition of|meaning of|talk about|learn about|learning about|word|explain the term|explain what|concept of)\b/.test(c.context)
    )
      return [0, 0, 0, 0, 0, "Mentioned as a topic"];
    if (topics.includes(c.k) && c.recent.slice(-3).includes("about"))
      return [0, 0, 0, 0, 0, "Mentioned as a topic"];
  },
  function requestedOutcome(c) {
    if (
      ["fixed", "solved", "resolved", "improved", "corrected"].includes(c.k) &&
      /\b(?:need|needs|want|wants|please get|can you get|could you get|has to be|have to be)\b/.test(c.context) &&
      !/\b(?:already|finally|just|now|has been|was)\b/.test(c.context)
    )
      return [0, 0, 0, 0, 0, "A requested outcome, still pending"];
  },
  function neutralPhrase(c) {
    if (/\b(?:no rush|take your time|not (?:that |very )?urgent|no hurry|no urgency|no pressure|no need to hurry|no problem|no worries|no issues|no errors|no error|not only)$/.test(c.context))
      return [0, 0, 0, 0, 0, "Neutral phrase"];
  },
  function cantWait(c) {
    if (/\b(?:can[’']t wait|cannot wait)$/.test(c.context) && !["any", "anymore", "much", "longer", "until"].includes(c.after))
      return [7, 0, 0, 0, 0.81, "Anticipation"];
  },
  function timePressure(c) {
    if (
      /\b(?:right now|right away|this instant|at once|asap|as possible|running out of time|out of time|short on time|due (?:today|tonight|now|soon)|deadline (?:today|tonight))$/.test(c.context) &&
      !c.flip
    )
      return [0, 0, 0, 0.93, 0, "Time pressure can be neutral in sentiment"];
  },
  function shortWindow(c) {
    if (/\b(?:minutes|seconds|hours)$/.test(c.k) && (/\b(?:in|only|have|got|within|due)\b/.test(c.context) || c.after === "left"))
      return [0, 0, 0, c.k === "hours" ? 0.56 : 0.86, 0, "Short time window"];
  },
  function deadline(c) {
    if (
      ((c.before === "by" || c.before === "before") && /^(?:[0-9]{1,2}|tonight|tomorrow|noon|midnight)$/.test(c.k)) ||
      (/\b(?:due|deadline|submit|need|finish|asap)\b/.test(c.context) && ["tonight", "today", "tomorrow"].includes(c.k))
    )
      return [0, 0, 0, 0.67, 0, "Deadline"];
  },
  function immediateNow(c) {
    if (
      c.k === "now" &&
      c.recent.some((w) => ["need", "fix", "send", "hurry", "finish", "due", "answer", "help", "submit", "want", "done"].includes(w)) &&
      !c.flip
    )
      return [0, 0, 0, 0.78, 0, "Immediate request"];
  },
  function unmetExpectation(c) {
    if (/\b(?:let (?:me |us )?down|letdown|fell short|expected (?:better|more)|(?:not|isn't|wasn't) what (?:i|we) (?:wanted|expected|asked|hoped)|gave up|waste of time)$/.test(c.context))
      return [-7, 0.15, 0.84, 0, 0, "Unmet expectation"];
  },
  function pastExpectation(c) {
    // "I was hoping this would work", "I thought it would be faster". The outcome
    // is usually still to come in the sentence, so this is only moderate evidence.
    const subject = String.raw`(?:that\s+)?(?:this|it|the|my|our|they|he|she|i|we)\b[^.!?]{0,30}\b`;
    const hoped =
      (c.k === "hoped" || c.k === "hoping") &&
      new RegExp(String.raw`^\s+(?:for (?:better|more|a|something)\b|${subject}(?:would|will|could)\b)`).test(c.ahead);
    const thought = c.k === "thought" && new RegExp(String.raw`^\s+${subject}would\b`).test(c.ahead);
    const wanted = c.k === "wanted" && /^\s+(?:this|it|that|them|(?:my|the) \w+)\s+to\s+(?:work|be|pass|run|succeed|go)\b/.test(c.ahead);
    if (hoped || thought || wanted) return [-2, 0.05, 0.45, 0, 0, "Past expectation, possibly unmet"];
  },
  function repeatedProblem(c) {
    if (/\b(?:fed up|sick of|tired of|over and over|how many times|third time|fourth time|every single time|keeps failing|keep failing|keeps crashing|makes no sense|make no sense|doesn't make sense|no idea why|made it worse|makes it worse|made things worse)$/.test(c.context))
      return [-7, 0.83, 0.18, 0, 0, "Repeated or worsening problem"];
  },
  function personalSetback(c) {
    // "I failed the exam", "My team lost the final": a loss, not a broken tool.
    if (
      ["failed", "fail", "lost", "lose"].includes(c.k) &&
      c.recent.slice(-2).some((w) => ["i", "we", "team", "they", "i've", "we've", "you"].includes(w)) &&
      /^\s+(?:the |my |our |an? )?(?:exam|test|class|course|interview|game|match|hackathon|competition|tournament|final|midterm|quiz|race|election)\b/.test(c.ahead)
    )
      return [-6, 0.2, 0.75, 0, 0, "Personal setback"];
  },
  function outage(c) {
    if (c.k === "down" && ["is", "are", "was", "went", "goes", "been", "gone"].includes(c.before))
      return [-4, 0.3, 0, 0.6, 0, "Service outage"];
  },
  function recurring(c) {
    if (
      (c.k === "again" || c.k === "still") &&
      (c.priorCue || ["broken", "wrong", "fails", "failing", "stuck", "crashing"].includes(c.after) || (c.k === "again" && c.sentence.why))
    )
      return [-3, 0.55, 0.17, 0, 0, "Problem is recurring"];
  },
  function saysIncorrect(c) {
    if (c.k === "right" && c.flip && c.after !== "now" && c.after !== "away")
      return [-5, 0.42, 0.45, 0, 0, "Says something is incorrect"];
  },
  function negatedAction(c) {
    if (
      c.flip &&
      ["work", "works", "working", "help", "fix", "fixed", "run", "load", "open", "understand", "compile", "pass", "solve", "solved", "respond", "listen", "happen", "correct"].includes(c.k)
    )
      return [-5, 0.58, 0.32, 0, 0, "Negated action or unsuccessful result"];
  },
  function technicalTopic(c) {
    if (technical.has(c.k) && c.sentence.request && !c.sentence.lived && !c.flip)
      return [0, 0, 0, 0, 0, "Technical term in a question or request"];
  },
  function contextWord(c) {
    if ((c.k === "right" && c.after === "now") || (c.k === "time" && c.before === "your") || ["still", "much", "just"].includes(c.k))
      return [0, 0, 0, 0, 0, "Context word"];
  },
];

// Mark each sentence as a question/request and whether it describes a lived problem.
function sentencesOf(text, tokens) {
  const list = [];
  for (const [i, t] of tokens.entries()) {
    const sep = text.slice(tokens[i - 1]?.end || 0, t.start);
    if (i === 0 || /[.!?;\n]/.test(sep)) list.push({ first: t.key, keys: [], last: i });
    const s = list.at(-1);
    s.keys.push(t.key);
    s.last = i;
    t.sentence = list.length - 1;
  }
  for (const s of list) {
    const tail = text.slice(tokens[s.last].end, tokens[s.last + 1]?.start ?? text.length);
    s.why = s.first === "why";
    s.request = tail.includes("?") || asks.has(s.first);
    s.lived = persistence.test(s.keys.join(" "));
  }
  return list;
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
  const sentences = sentencesOf(text, tokens);
  const contrasts = [];
  let recent = [],
    focus = 1,
    priorCue = false,
    sawContrast = false,
    conceding = false,
    expecting = false;
  for (const [i, t] of tokens.entries()) {
    const k = t.key,
      prev = tokens[i - 1],
      next = tokens[i + 1],
      after = next?.key || "";
    const sep = text.slice(prev?.end || 0, t.start),
      end = text.slice(t.end, next?.start ?? text.length);
    const newSentence = /[.!?;\n]/.test(sep);
    const before = recent.at(-1) || "";
    const pivot = isPivot(k, prev?.key || "", after);
    if (/[.!?;,:\n]/u.test(sep) || pivot || k === "and") {
      recent = [];
      priorCue = false;
      conceding = false;
      expecting = false;
    }
    if (newSentence) {
      focus = 1;
      sawContrast = false;
    }
    if (pivot && contrast.has(k)) {
      focus = 1.14;
      sawContrast = true;
      contrasts.push(i);
    }
    const phrase = [...recent, k].join(" "),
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
    let why = known ? "Prompt vocabulary" : raw ? "VADER word rating" : "No polarity cue found";
    let flip = recent.slice(-4).filter((w) => invert.has(w)).length % 2 === 1;
    // "I don't think it is good" negates the clause that follows the verb.
    if (!flip && /\b(?:don't|do not|didn't|never) (?:think|believe|suppose|guess|feel|expect)\b/.test(recent.join(" ")))
      flip = true;
    // "Nothing is better" is praise, not a negated comparison.
    if (k === "better" && recent.slice(-3).includes("nothing")) flip = false;
    let intensity = recent.slice(-2).reduce((p, w) => p * (boost.get(w) || 1), 1);
    function set(v, fr, di, ur, ex, reason) {
      value = v;
      cues = [fr, di, ur, ex];
      why = reason;
      flip = false;
      intensity = 1;
    }
    const c = {
      k,
      before,
      after,
      context,
      flip,
      recent,
      priorCue,
      pivot,
      sawContrast,
      sentence: sentences[t.sentence],
      ahead: text.slice(t.end, t.end + 60).toLowerCase(),
      closesClause: !next || /[.!?;,]/.test(end),
    };
    for (const rule of rules) {
      const hit = rule(c);
      if (hit) {
        set(...hit);
        break;
      }
    }
    if (value === 0 && cues.every((x) => !x) && why === "Prompt vocabulary") why = "Neutral in this context";
    t.base = value;
    // Praise right before a setback in the same sentence ("Great, another bug").
    const rest = text.slice(t.end).replace(/^[\s,!.]+/, "").split(/[.!?]/)[0].toLowerCase();
    if (
      praise.has(k) &&
      !flip &&
      (/[,!.]/.test(end) || (k === "love" && /^(?:how|that|it when|when)\b/.test(rest))) &&
      !/^(?:but|however|yet|though|although)\b/.test(rest) &&
      setback.test(rest.slice(0, 60))
    ) {
      set(-3, 0.45, 0.3, 0, 0, "Possible sarcasm before a setback");
    }
    if (before === k && (value || cues.some(Boolean))) intensity *= 1.16;
    if (/!/.test(end) && value) intensity *= 1.08;
    if (flip && (value || cues.some(Boolean))) {
      // A negated mild word ("not sure") is weaker evidence than "not happy".
      if (value > 0) cues = [0.15, 0.57, 0, 0].map((x) => x * clamp(value / 6));
      else cues = [0, 0, 0, 0];
      value = -value * 0.72;
      why += " · negation";
    }
    // "I thought I would be happy": praise inside an unmet expectation describes what did
    // not happen, so it reads as mild disappointment rather than a positive feeling.
    if (expecting && value > 0) {
      cues = [0, 0.45 * clamp(value / 6), 0, 0];
      value = -Math.max(1, Math.round(value / 3));
      why += " · expected, not realized";
    }
    if (why === "Past expectation, possibly unmet") expecting = true;
    if (intensity !== 1 && (value || cues.some(Boolean))) why += intensity > 1 ? " · stronger emphasis" : " · softened";
    t.score = clamp(Math.round(value * intensity), -10, 10) || 0;
    t.why = why;
    t.cues = cues.map((v) => clamp(v * intensity));
    t.weight = focus * (conceding ? 0.5 : 1);
    if (t.score < 0) priorCue = true;
    if (pivot && concession.has(k)) conceding = true;
    // Consume modifiers once and keep neutral fillers from carrying a negation too far.
    recent.push(k);
    if (recent.length > 7) recent.shift();
    if ((before === "not" && k === "only") || (flip && (t.base || t.cues.some(Boolean) || k === "rush" || k === "urgent")))
      recent = recent.map((x) => (invert.has(x) ? "" : x));
  }
  // Text before a contrast in the same sentence counts half ("It passed, but…").
  for (const p of contrasts)
    for (let j = p - 1; j >= 0 && tokens[j].sentence === tokens[p].sentence; j--) tokens[j].weight *= 0.5;
  let cueSum = [0, 0, 0, 0],
    sum = 0,
    count = 0;
  for (const t of tokens) {
    const signal = t.score || t.cues.some(Boolean);
    if (signal && t.weight < 1) t.why += " · counts less in a contrast";
    else if (signal && t.weight > 1) t.why += " · after a contrast";
    t.cues.forEach((v, j) => (cueSum[j] = 1 - (1 - cueSum[j]) * (1 - clamp(v * t.weight))));
    if (t.score) {
      sum += t.score * t.weight;
      count += t.weight;
    }
  }
  return {
    tokens,
    points: count ? Math.round((10 * sum) / count) / 10 : 0,
    signals: cueSum,
  };
}
// Remove recognizer artifacts: bracketed non-speech tags and an unpaired quote mark.
function tidyTranscript(text) {
  let s = text.replace(/\[[^\]]*\]/g, " ").replace(/\s+/g, " ").trim();
  if ((s.match(/["“”]/g) || []).length % 2) s = s.replace(/^["“”]\s*|\s*["“”]$/g, "");
  return s.trim();
}
// Attach Whisper's per-word confidence to scored tokens by walking both in order.
const keyOf = (s) =>
  Array.from(s.matchAll(/[\p{L}\p{M}\p{N}]+(?:['’][\p{L}\p{M}\p{N}]+)*/gu), (m) =>
    m[0].toLowerCase().replaceAll("’", "'"),
  );
function attachConfidence(tokens, heard) {
  if (!heard?.length) return;
  const pieces = heard.flatMap((h) => keyOf(h.text).map((key) => ({ key, p: h.p })));
  let i = 0;
  for (const t of tokens) {
    const at = pieces.findIndex((x, j) => j >= i && x.key === t.key);
    if (at < 0 || at - i > 3) continue;
    t.confidence = pieces[at].p;
    i = at + 1;
  }
}
// A word the recognizer doubted that also changes the reading deserves a check.
function doubtful(tokens) {
  return tokens.find(
    (t) => t.confidence < 0.5 && (invert.has(t.key) || Math.abs(t.score) >= 4 || t.cues.some((v) => v >= 0.4)),
  );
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
// Probabilities over the sentence model's classes (Frustration, Disappointment, Excitement,
// Neutral) from an encoder embedding and the trained head in head.js.
function sentenceProbabilities(embedding) {
  const z = sentenceHead.weights.map((w, c) => w.reduce((s, v, i) => s + v * embedding[i], sentenceHead.bias[c]));
  const top = Math.max(...z),
    e = z.map((v) => Math.exp(v - top)),
    total = e.reduce((a, b) => a + b);
  return e.map((v) => v / total);
}
// The sentence model reads the whole message; Urgency is left to the word rules.
const modelChannels = ["Frustration", "Disappointment", "Excitement", "Neutral"];
function analyze(text, voice, sentence = null) {
  const data = language(text);
  // The sentence model adds evidence only by how much more likely it finds an emotion than a
  // neutral reading, at half weight. This setting improved held-out prompts without adding
  // false emotion to independently labeled neutral text (tests/eval/README.md).
  const model = channels.map((name) => {
    const i = modelChannels.indexOf(name);
    return sentence && i >= 0 ? 0.5 * Math.max(0, sentence[i] - sentence[3]) : 0;
  });
  const words = data.signals.map((v, i) => 1 - (1 - v) * (1 - model[i]));
  // Strong explicit words retain their meaning. Voice can add at most 22 points.
  const percentages = words.map((v, i) =>
    Math.round(100 * clamp(v + (1 - v) * (voice?.evidence[i] || 0) * 0.22)),
  );
  const top = Math.max(...percentages);
  const rank = percentages
    .map((v, i) => i)
    .sort((a, b) => percentages[b] - percentages[a]);
  const winner = top < 20 ? "Neutral" : channels[rank[0]];
  const result = { ...data, model, words, sentence, percentages, rank, winner, voice };
  result.confidence = confidence(result);
  return result;
}
// How far to trust the label, from whether two independent readings agree. On validation
// prompts and GoEmotions dev comments, agreeing readings matched the label about 82% of the
// time and the others 30–60% (tests/eval/README.md). It is not a probability.
function confidence(r) {
  const top = Math.max(...r.signals),
    rules = top < 0.2 ? "Neutral" : channels[r.signals.indexOf(top)],
    second = channels[r.rank[1]].toLowerCase(),
    margin = r.percentages[r.rank[0]] - r.percentages[r.rank[1]];
  if (!r.sentence) return { level: "Medium", reason: "Only the word rules were used." };
  const model = modelChannels[r.sentence.indexOf(Math.max(...r.sentence))];
  if (r.winner === "Urgency")
    return margin >= 20
      ? { level: "Medium", reason: "Urgency comes from time words alone. The sentence model does not judge urgency." }
      : { level: "Low", reason: "Urgency and " + second + " are close." };
  if (r.winner !== "Neutral" && margin < 10)
    return { level: "Low", reason: r.winner + " and " + second + " are close." };
  if (rules === r.winner && model === r.winner)
    return {
      level: "High",
      reason:
        r.winner === "Neutral"
          ? "The word rules and the sentence model both find no strong emotion."
          : "The word rules and the sentence model agree.",
    };
  if (rules !== r.winner && model !== r.winner)
    return { level: "Low", reason: "The reading comes mostly from the voice." };
  if (rules === "Neutral") return { level: "Low", reason: "Only the sentence model reads " + model.toLowerCase() + " here." };
  if (model === "Neutral")
    return { level: "Low", reason: "Only the word rules read " + rules.toLowerCase() + ". The sentence model reads it as neutral." };
  return { level: "Low", reason: "The word rules read " + rules.toLowerCase() + ", the sentence model " + model.toLowerCase() + "." };
}
