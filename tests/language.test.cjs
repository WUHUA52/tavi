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
// Student and developer instructions can contain numbers or negation without pressure.
for (const text of [
  "Divide 24 by 3.",
  "Can you divide 10 by 2 for me?",
  "The temperature is down by 3 degrees.",
  "How many seconds are in five minutes?",
  "How many times does the loop run?",
  "What does the word frustrated mean?",
  "Please do not open that file.",
  "Don't run the code.",
  "I don't need you to fix this.",
  "What time is it right now?",
  "I didn't fail my exam.",
]) {
  assert.equal(analyze(text).winner, "Neutral", text);
}
for (const text of [
  "I need it fixed right now.",
  "I have to submit assignment 4 by 5.",
  "This is due by 5pm.",
  "I have five minutes left.",
  "Send this as soon as possible.",
]) assert.equal(analyze(text).winner, "Urgency", text);
assert.equal(analyze("Be as thorough as possible.").percentages[2], 0);
assert.equal(analyze("I'm happy right now.").percentages[2], 0);
assert.equal(analyze("I'm happy right now.").winner, "Excitement");
assert.equal(analyze("I'm not happy right now.").winner, "Disappointment");
assert.equal(analyze("How many times do I have to ask?").winner, "Frustration");
assert.equal(analyze("The app is down.").winner, "Urgency");
assert.equal(analyze("I failed my exam.").winner, "Disappointment");
assert.equal(analyze("I expected something better from you.").winner, "Disappointment");
assert.equal(analyze("I was expecting a lot better.").winner, "Disappointment");
assert.equal(analyze("I thought I would be happy and I am.").winner, "Excitement");
assert.ok(analyze("I expected something better and I got it.").points > 0);
assert.equal(analyze("My code won't run.").winner, "Frustration");
// The same spelling can have different roles, even within one transcript.
{
  const word = (text, key) => analyze(text).tokens.find((t) => t.key === key);
  for (const [text, reason] of [
    ["like do you even understand stand", /filler/i],
    ["LIKE, do you even understand?", /filler/i],
    ["Can you like explain this?", /filler/i],
    ["I like don't get it.", /filler/i],
    ["I’m like so frustrated.", /filler/i],
    ["I was like, “why?”", /reported speech/i],
    ["She was like wow!", /reaction/i],
    ["I’m like, do you understand?", /reported speech/i],
    ["This is kind of like that.", /similarity/i],
    ["I’d like to ask a question.", /request/i],
    ["Would you like some tea?", /offer/i],
    ["Do you even like tea?", /preference/i],
    ["It took like five minutes.", /approximate/i],
    ["Wait like 20 seconds.", /approximate/i],
    ["Try tools like Git.", /example/i],
    ["I feel like it's broken.", /impression/i],
    ["Like I said, it's broken.", /compares/i],
    ["Make it like this.", /compares/i],
    ["It works like a charm.", /compares/i],
  ]) {
    const t = word(text, "like");
    assert.equal(t.score, 0, text);
    assert.ok(t.cues.every(v => v === 0), text);
    assert.match(t.why, reason, text);
  }
  for (const text of ["I like you", "I kinda like you", "I like when you explain", "I just like this", "I like two of them", "I really like it"])
    assert.ok(word(text, "like").score > 0, text);
  for (const text of ["I don’t like you", "I do not like this", "I wouldn't like that"])
    assert.ok(word(text, "like").score < 0, text);
  const text = "Like, I like tools like this. I, like, don't like that.";
  const repeated = analyze(text).tokens.filter(t => t.key === "like");
  assert.equal(repeated.map(t => Math.sign(t.score)).join(), "0,1,0,0,-1");
  for (const t of repeated) assert.equal(text.slice(t.start, t.end), t.word);
  assert.equal(analyze("like do you even understand stand").percentages.join(), "0,0,0,0");
  assert.equal(analyze("Like, do you even like it?").percentages[3], 0);
  assert.equal(analyze("The result looks nothing like what I requested").winner, "Disappointment");
  assert.ok(word("There's nothing like a good book.", "good").score > 0);

  // Lead-ins should not hide a technical question or break a modifier.
  for (const [spoken, plain] of [
    ["Well, actually, how do I handle errors", "How do I handle errors"],
    ["You know, I mean, can you explain failed tests", "Can you explain failed tests"],
    ["Like don't run that", "Don't run that"],
    ["Uh, like, why does it keep failing?", "Why does it keep failing?"],
    ["I'm not, like, happy.", "I'm not happy."],
    ["I really, like, love this.", "I really love this."],
    ["Like, fix it right now!", "Fix it right now!"],
    ["I like like this.", "I like this."],
  ]) assert.deepEqual(analyze(spoken).percentages, analyze(plain).percentages, spoken);

  // Paired senses of other ambiguous words.
  for (const [key, plain, emotional] of [
    ["well", "Well, I see.", "This works well."],
    ["kind", "What kind of file?", "You are kind."],
    ["right", "Don't turn right.", "That isn't right."],
    ["fast", "How fast is the CPU?", "Send it fast!"],
    ["fine", "Fine-tune the model.", "That's fine."],
    ["hard", "Read the hard drive.", "This is hard."],
    ["cool", "Cool down the CPU.", "Very cool!"],
    ["save", "Save the file.", "Save my life!"],
    ["free", "Free up space.", "I feel free."],
    ["support", "Add support for JSON.", "I appreciate your support."],
    ["clear", "Clear the cache.", "Your answer is clear."],
    ["positive", "Sum the positive integers.", "A positive experience."],
    ["negative", "Use a negative index.", "A negative experience."],
  ]) {
    const neutral = word(plain, key), other = word(emotional, key);
    assert.equal(neutral.score, 0, plain);
    assert.ok(neutral.cues.every(v => !v), plain);
    assert.ok(other.score || other.cues.some(Boolean), emotional);
  }
  assert.match(word("I mean, try it.", "mean").why, /clarification/);
  assert.match(word("Find the mean of the list.", "mean").why, /average/);
  assert.match(word("What do you mean?", "mean").why, /meaning/);
  assert.match(word("Print even numbers.", "even").why, /parity/);
  assert.match(word("Do you even understand?", "even").why, /expectation/);
  assert.match(word("I just started.", "just").why, /past/);
  assert.match(word("Just show me.", "just").why, /request/);
  assert.ok(word("I'm kind of sad.", "sad").score > word("I'm sad.", "sad").score);
  assert.ok(word("I'm sort of frustrated.", "frustrated").score < 0);
  assert.ok(word("I kind of like this.", "like").score < word("I like this.", "like").score);
}
console.log("Language, contextual phrases, gain invariance, token and range checks passed.");
// Check the selected occurrence and the explanation that a reader sees.
const contexts = load("tests/eval/word-context.tsv").trimEnd().split(/\r?\n/).slice(1);
assert.ok(contexts.length >= 20);
for (const row of contexts) {
  const [sentence, key, occurrence, sign, reason] = row.split("\t");
  const token = analyze(sentence).tokens.filter(t => t.key === key)[Number(occurrence) - 1];
  assert.ok(token, row);
  assert.equal(Math.sign(token.score), Number(sign), row);
  assert.ok(token.why.toLowerCase().includes(reason), row + " — " + token.why);
}
console.log("Word context ·", contexts.length, "word scores and explanations passed.");
