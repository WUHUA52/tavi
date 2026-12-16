const fs = require("node:fs"),
  vm = require("node:vm"),
  assert = require("node:assert/strict");
const load = (x) => fs.readFileSync(x, "utf8");
const { analyze, voiceEvidence, channels, tidyTranscript, attachConfidence, doubtful } = vm.runInNewContext(
  ["dist/lexicon.js", "src/acoustics.js", "src/language.js"]
    .map(load)
    .join("\n") +
    "\n;({analyze,voiceEvidence,channels,tidyTranscript,attachConfidence,doubtful})",
);
const cases = [
  ["I am so frustrated, this is broken again. Fix it right now!", 0],
  ["I was really hoping for better. You let me down.", 1],
  ["Please send this immediately.", 2],
  ["I am thrilled and excited to see it working!", 3],
  ["I'm not angry, I'm excited!", 3],
  ["It won't work. I am so annoyed.", 0],
  ["I expected better.", 1],
  ["I have five minutes left.", 2],
  ["Wow this is amazing!", 3],
  ["This is bad", 1],
];
for (const [s, ch] of cases) {
  const result = analyze(s, null);
  assert.equal(result.winner, channels[ch], s + ": " + result.percentages);
  assert.ok(result.tokens.every((t) => t.score >= -10 && t.score <= 10));
  assert.ok(result.percentages.every((v) => v >= 0 && v <= 100));
}
const marks = (s) => analyze(s, null).tokens.map((t) => t.score);
for (const x of ["not good", "not very good", "not great"])
  assert.ok(marks(x).at(-1) < 0);
for (const x of ["not bad", "not terrible"]) assert.ok(marks(x).at(-1) > 0);
for (const x of [
  "no rush",
  "not urgent",
  "no problem",
  "Please explain this code",
  "kill the process",
  "I am not upset",
])
  assert.equal(analyze(x).winner, "Neutral", x);
assert.equal(analyze("I'm really, really happy, happy!").tokens.length, 5);
assert.equal(analyze("I’m here at 5:30, now.").tokens.length, 6);
assert.ok(marks("very good")[1] > marks("good")[0]);
// Both feelings stay visible, but the clause after "but" leads.
{
  const r = analyze("I am frustrated but this is urgent");
  assert.equal(r.winner, "Urgency");
  assert.ok(r.percentages[0] >= 40, String(r.percentages));
}
assert.equal(analyze("All tests passed but the build failed").winner, "Frustration");
assert.equal(analyze("It was broken, but now it passes!").winner, "Excitement");
// Negation reaches four words back, and through "don't think".
assert.equal(analyze("I can't get this to compile").winner, "Frustration");
assert.ok(analyze("I don't think this is good").points < 0);
// Problem words in a plain question are topics, not feelings.
for (const text of [
  "Can you check this function for errors?",
  "How do I handle a failed network request?",
  "Run the tests and tell me what fails.",
])
  assert.equal(analyze(text).winner, "Neutral", text);
assert.equal(analyze("Why does this keep failing?").winner, "Frustration");
// Sarcasm and unmet expectations.
assert.equal(analyze("I love how it crashes every time I click save.").winner, "Frustration");
assert.equal(analyze("It looks nice, but it doesn't work.").winner, "Frustration");
assert.ok(!analyze("It looks nice, but it doesn't work.").tokens[2].why.includes("sarcasm"));
assert.equal(analyze("Thanks for nothing.").winner, "Frustration");
assert.equal(analyze("I was really hoping this would work.").winner, "Disappointment");
assert.equal(analyze("I was hoping you could help me with this.").winner, "Neutral");
assert.equal(analyze("I thought this would be faster, but it's not.").winner, "Disappointment");
assert.equal(analyze("My team lost the hackathon.").winner, "Disappointment");
assert.equal(analyze("Summarize this article about urgency.").winner, "Neutral");
const base = { vec: [10, -22, 5, 8, -12, 0.85, 0.7, 4, -2], sec: 2, clip: 0 };
const withLevel = (db) =>
  voiceEvidence(
    { ...base, vec: base.vec.map((v, i) => (i === 1 ? db : v)) },
    base,
    new Map(),
  );
assert.deepEqual(
  analyze("I love it", withLevel(-39)).percentages,
  analyze("I love it", withLevel(-12)).percentages,
);
assert.notDeepEqual(
  analyze("I love it", withLevel(-22)).percentages,
  analyze("I hate it", withLevel(-22)).percentages,
);
assert.equal(analyze("constructor __proto__ toString").tokens.length, 3);
assert.equal(analyze("We have to submit it by 5").winner, "Urgency");
assert.equal(analyze("Today is Monday").winner, "Neutral");
assert.equal(analyze("Define frustration").winner, "Neutral");
assert.equal(analyze("Great, it crashed again.").winner, "Frustration");
assert.equal(
  analyze("I am not only excited but thrilled").winner,
  "Excitement",
);
assert.equal(analyze("This looks like a file.").points, 0);
for (const text of [
  "I need it fixed",
  "Please get this fixed",
  "I want this solved",
  "My loop is still broken and I need it fixed right now.",
]) {
  assert.equal(analyze(text).percentages[3], 0, text);
}
assert.equal(analyze("I finally fixed it!").winner, "Excitement");
assert.equal(analyze("This isn’t what I expected.").winner, "Disappointment");
assert.equal(analyze("That's not what we asked for.").winner, "Disappointment");
assert.ok(analyze("The answer isn't right").points < 0);
assert.equal(analyze("I'm disappointed with the lack of urgency").percentages[2], 0);
assert.equal(analyze("I need it fixed right now").winner, "Urgency");
// Negating a mild word is weak evidence, not a confident disappointment label.
for (const text of ["I'm not sure", "Not fine"])
  assert.equal(analyze(text).winner, "Neutral", text);
assert.equal(analyze("I'm not happy").winner, "Disappointment");
// Pronoun-style negators reverse nearby cues like "not" does.
assert.equal(analyze("Nothing works").winner, "Frustration");
assert.equal(analyze("Nobody can help").winner, "Frustration");
assert.ok(analyze("Nothing is wrong").points > 0);
assert.equal(analyze("Nothing is better than this").winner, "Excitement");
// "again" alone is not a setback; polite retries are not sarcasm.
for (const text of [
  "Great, let's try it again!",
  "Perfect, thanks! Can you run it again?",
])
  assert.notEqual(analyze(text).winner, "Frustration", text);
assert.equal(analyze("Oh great, another bug.").winner, "Frustration");
// Recognizer output: strip artifacts, keep real quotes, and flag doubtful key words.
assert.equal(tidyTranscript('Please fix it right now."'), "Please fix it right now.");
assert.equal(tidyTranscript('He said "stop" twice.'), 'He said "stop" twice.');
assert.equal(tidyTranscript("[BLANK_AUDIO]"), "");
{
  const r = analyze("It is not working");
  attachConfidence(r.tokens, [
    { text: " It", p: 0.98 },
    { text: " is", p: 0.97 },
    { text: " not", p: 0.31 },
    { text: " working.", p: 0.9 },
  ]);
  assert.equal(JSON.stringify(r.tokens.map((t) => t.confidence)), "[0.98,0.97,0.31,0.9]");
  assert.equal(doubtful(r.tokens).word, "not");
  const typed = analyze("It is not working");
  assert.equal(doubtful(typed.tokens), undefined);
}
// Word scores follow context: the brief's reference sentences.
{
  const score = (text, word) => analyze(text).tokens.find((t) => t.key === word).score;
  assert.ok(score("I'm happy.", "happy") >= 5);
  assert.ok(score("I'm not happy.", "happy") < 0);
  assert.ok(score("I thought I would be happy.", "happy") < 0);
  assert.equal(analyze("I thought I would be happy.").winner, "Disappointment");
  const mixed = analyze("I'm happy for you, but disappointed in myself.");
  assert.ok(score("I'm happy for you, but disappointed in myself.", "happy") > 0);
  assert.equal(mixed.winner, "Disappointment");
  assert.ok(mixed.percentages[3] >= 20, "excitement should remain visible: " + mixed.percentages);
  assert.ok(score("Great, another thing that doesn't work.", "great") < 0);
  assert.equal(analyze("Great, another thing that doesn't work.").winner, "Frustration");
  // Only praise inside the expectation is affected; the realized outcome keeps its sign.
  assert.ok(score("I thought it would be hard, but it was easy!", "easy") > 0);
}
// Sentence-model fusion and confidence, with fixed model outputs (Frustration,
// Disappointment, Excitement, Neutral).
{
  const neutral = [0.05, 0.05, 0.05, 0.85],
    excited = [0.02, 0.03, 0.9, 0.05];
  const plain = analyze("How do I sort a list?", null, neutral);
  assert.equal(plain.winner, "Neutral");
  assert.equal(plain.confidence.level, "High");
  // A neutral model reading never adds emotion.
  assert.equal(JSON.stringify(plain.model), "[0,0,0,0]");
  const slang = analyze("This is sick, the animation is so smooth.", null, excited);
  assert.equal(slang.winner, "Excitement");
  assert.ok(slang.percentages[3] <= 50 + Math.round(100 * slang.signals[3]));
  const agree = analyze("I am thrilled and excited to see it working!", null, excited);
  assert.equal(agree.confidence.level, "High");
  const clash = analyze("I am so annoyed, it won't work.", null, excited);
  assert.equal(clash.confidence.level, "Low");
  assert.match(clash.confidence.reason, /sentence model/);
  assert.equal(analyze("Please send this immediately.", null, neutral).confidence.level, "Medium");
  assert.equal(analyze("How do I sort a list?").confidence.reason, "Only the word rules were used.");
}
console.log("Language, contextual phrases, gain invariance, token and range checks passed.");
