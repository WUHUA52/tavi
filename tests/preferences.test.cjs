const fs = require("node:fs");
const vm = require("node:vm");
const assert = require("node:assert/strict");
const { analyze, responsePlan, retainsDetails } = vm.runInNewContext(
  ["dist/lexicon.js", "src/acoustics.js", "src/language.js", "src/rewrite.js", "src/preferences.js"]
    .map(path => fs.readFileSync(path, "utf8")).join("\n") + "\n;({analyze, responsePlan, retainsDetails})",
);
const plan = (text, chosen, options) => responsePlan(text, analyze(text), chosen, options);
const mixed = "I'm frustrated and disappointed. Fix it right now.";
const response = plan(mixed);
assert.match(response.prompt, /fastest reliable alternative/);
assert.match(response.prompt, /verify/);
assert.doesNotMatch(response.prompt, /frustrat|disappoint|urgency|%|Response preferences/i);
assert.equal(plan(mixed, "Neutral").label, "Balanced");
assert.doesNotMatch(plan(mixed, "Excitement").prompt, /quickest|failed approaches/);
assert.equal(plan(mixed, null, {original:true}).prompt, mixed);
for (const text of ["JSON only", "Code only", "Just the answer", "Return exactly 12 words", "No explanation please", "Just a hint please", "Don’t give me the answer.", "const value = 'broken';"])
  assert.equal(plan(text, "Excitement").prompt, text);
assert.match(plan("Explain sorting in detail.", null, {length:"Brief"}).prompt, /in detail/);
assert.doesNotMatch(plan("Explain sorting. No examples.").prompt, /using .*example/);
assert.doesNotMatch(plan("I'm excited and this is urgent! Explain sorting").prompt, /using .*example/);
assert.doesNotMatch(plan("Explain sorting. No steps please", null, {structure:"Steps"}).prompt, /numbered steps/);
assert.doesNotMatch(plan("No code changes. Why is it failing?").prompt, /fix|repair/i);
assert.match(plan("Explain sorting", null, {depth:"Technical",structure:"Steps"}).prompt, /technical terms and in numbered steps/);
for (const [text, fragments] of [
  ["Why does my code keep crashing?", ["Explain why my code keeps crashing"]],
  ["why is my Python code not working", ["why my Python code is not working"]],
  ["Don't change the code, just explain why this is happening", ["Explain why", "Don't change the code"]],
  ["I'm confused. Can you explain recursion?", ["Explain recursion", "plain language", "numbered steps"]],
  ["I'm overwhelmed. Help me plan my exams.", ["plan for my exams", "one manageable task"]],
  ["I'm not sure. Explain binary search", ["check my understanding"]],
  ["Wait, that's actually so cool! How does that work?", ["Explain how that works", "worked example"]],
  ["I'm not convinced. Explain the claim", ["evidence"]],
  ["Get to the point. Can you explain HTTP?", ["Briefly explain HTTP"]],
  ["I feel discouraged. Help me with my project.", ["first step"]],
  ["I already know the basics. Explain TLS.", ["technical terms"]],
  ["I'm worried. Explain the risk.", ["uncertainties"]],
  ["Like do you even understand? I've tried this three times and it still doesn't work. Can you fix this?", ["different fix", "three times", "still doesn't work"]],
  ["I have five minutes before this assignment is due. How do I fix this?", ["quickest reliable fix", "five minutes"]],
  ["I really thought this would work. I spent all day on this. Please fix it.", ["fix", "all day"]],
  ["I want the app to rewrite prompts instead of adding extra stuff to the end", ["Update the app", "rewrite prompts", "before-and-after"]],
  ["Please write an email to my professor asking for an extension", ["Draft an email", "my professor", "extension"]],
  ["What is the difference between TCP and UDP?", ["Compare TCP and UDP", "strengths"]],
  ["Explain why 3x + 6 = 18 gives x = 4?", ["3x + 6 = 18", "x = 4", "calculation"]],
  ["My Python loop keeps skipping the last item. I've tried changing the index twice. Can you fix it?", ["my Python loop", "last item", "twice", "different fix"]],
  ["Can you fix the error “Bad input. Try again!” in `parse(x)`? Do not change the API.", ["“Bad input. Try again!”", "`parse(x)`", "Do not change the API."]],
]) {
  const {prompt} = plan(text);
  assert.ok(!prompt.startsWith(text), prompt);
  assert.doesNotMatch(prompt, /Response preferences|do you even understand/i);
  for (const fragment of fragments) assert.ok(prompt.includes(fragment), [fragment,prompt].join(" missing in "));
}
const source = "\n```js\n  const x = 'Why?';\n```";
assert.ok(plan("Can you explain this code?" + source).prompt.endsWith(source));

// A local restriction must not cancel the action. Each literal is checked
// case-sensitively in the delivered prompt, including the negative clause.
for (const [input, action, constraints] of [
  ["Fix X but do not change Y", /\bfix\b/i, ["do not change Y"]],
  ["Fix the off by one error in my loop but do not change the function signature.", /\bfix\b/i, ["do not change the function signature"]],
  ["Refactor this but keep the public API the same", /\brefactor\b/i, ["keep the public API the same"]],
  ["Fix the navbar but don't touch the tests.", /\bfix\b/i, ["don't touch the tests"]],
  ["Don’t change the signature. Fix the off-by-one in scoreRow().", /\bfix\b/i, ["Don’t change the signature", "scoreRow()"]],
  ["Can you fix the timer? Do not touch data.js. Don't add polling.", /\bfix\b/i, ["Do not touch data.js", "Don't add polling"]],
  ["Fix the layout without changing the code in `vendor.js`.", /\bfix\b/i, ["without changing the code in `vendor.js`"]],
  ["Fix the tab order. No changes to the dialog.", /\bfix\b/i, ["No changes to the dialog"]],
  ["Fix the padding but never modify the font size or the color.", /\bfix\b/i, ["never modify the font size or the color"]],
  ["Fix the dropdown but don't change anything else.", /\bfix\b/i, ["don't change anything else"]],
  ["Fix the tooltip containing “Don't edit anything” in ui.ts.", /\bfix\b/i, ["“Don't edit anything”", "ui.ts"]],
  ["Fix the crash. Don't change the code in src/legacy. Keep the 2 second timeout.", /\bfix\b/i, ["Don't change the code in src/legacy", "Keep the 2 second timeout"]],
  ["Fix the message 'No code changes' but don't change the route.", /\bfix\b/i, ["'No code changes'", "don't change the route"]],
]) {
  const draft = plan(input).prompt;
  assert.match(draft, action, input);
  assert.doesNotMatch(draft, /diagnose|without making changes|diagnosis only/i, input);
  for (const constraint of constraints) assert.ok(draft.includes(constraint), draft);
}

for (const [input, constraint] of [
  ["Don't change anything, just explain why X fails", "Don't change anything"],
  ["No code changes. Why is my loop failing?", "No code changes"],
  ["Explain only why the preview fails.", "Explain only"],
  ["Fix the bug in draw(). Don't modify anything.", "Don't modify anything"],
  ["Help me with this error without changing any code.", "without changing any code"],
]) {
  const draft = plan(input).prompt;
  assert.match(draft, /explain|diagnose|why/i);
  assert.doesNotMatch(draft, /\b(?:fix|repair|refactor|implement)\b/i);
  assert.ok(draft.includes(constraint), draft);
}

// Reports and feelings alone do not authorize a task, even with a correction.
for (const input of [
  "I am excited about the new design but I am disappointed the demo failed.",
  "I love the mockup and I'm annoyed the export crashed.",
  "We are relieved the migration finished but frustrated the dashboard is broken.",
  "I'm nervous and excited about the launch. The last build failed.",
  "I'm sad the test failed, but I’m proud of the team.",
  "I am so frustrated, my login page keeps crashing and I have no idea why.",
  "I feel discouraged. My project is stalled.",
  "Like do you even understand? I've tried this three times and it still doesn't work.",
  "I really thought this would work. I spent all day on this.",
  "The log says ‘Fix the issue.’",
  "I'm confused about recursion",
  "I do not want a fix.",
  "Build failed again.",
  "Test run crashed.",
  "Fix worked yesterday.",
  "What a shame the demo failed!",
  "How disappointing!",
  "My colleagues asked me to fix this by noon.",
]) {
  for (const chosen of [null, "Frustration", "Urgency"])
    assert.equal(plan(input, chosen).prompt, input);
}

// Keep raw code, whitespace, quoted speech and URLs intact on both paths.
for (const suffix of [
  "\r\n  total = f(a, b)\r\n  print(total)  ",
  "\n```ts\nconst x = () => 'Do not change anything.';\n```",
  "\nif (left != right) {\n\treturn false;\n}\n",
]) {
  const draft = plan("Could you explain this?" + suffix).prompt;
  assert.ok(draft.endsWith(suffix));
  assert.equal(retainsDetails(draft, draft.replace(suffix, suffix.toUpperCase())), false);
}
for (const span of ["`x !== null`", "parseRow(item)", "“Wait. Stop!”", "'Yes? No!'", "https://example.org/A?x=x&y=Y#Case"]) {
  const draft = plan("Can you explain " + span + " to my class?").prompt;
  assert.ok(draft.includes(span));
  assert.equal(retainsDetails(draft, draft.replace(span, span.toUpperCase())), false);
}
assert.equal(retainsDetails("Count 5 groups of 5", "Count 5 groups"), false);
assert.equal(retainsDetails("Fix src/config.toml.", "Fix src/other.toml."), false);
assert.equal(retainsDetails("Apply a fix for X.", "Explain only why X broke."), false);
assert.doesNotMatch(plan("Refactor this. Don't run tests.").prompt, /test case/i);
const separate = "Fix the parser.\nNo code changes.";
assert.equal(plan(separate).prompt, separate);
const crash = plan("I am so frustrated, my login page keeps crashing and I have no idea why. Can you fix it?").prompt;
assert.match(crash, /login page/);
assert.match(crash, /fix/i);
assert.doesNotMatch(crash, /frustrated|no idea why/i);
for (const question of ["What is 15% of 80?", "What is 12 * 6?", "What's the capital of Peru?", "How many days are in a week?"])
  assert.doesNotMatch(plan(question, "Excitement").prompt, /example|experiment/i);
for (const greeting of ["Hey", "Hey,", "Hi!", "Hello,"]) {
  const draft = plan(greeting + " can you help me write a cover letter").prompt;
  assert.match(draft, /cover letter/);
  assert.doesNotMatch(draft, /\b(?:hey|hello|hi)\b/i);
}

console.log("Rewrites, context, constraints, mixed signals and corrections passed.");
