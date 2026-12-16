const fs = require("node:fs");
const vm = require("node:vm");
const assert = require("node:assert/strict");
const { analyze, responsePlan } = vm.runInNewContext(
  ["dist/lexicon.js", "src/acoustics.js", "src/language.js", "src/rewrite.js", "src/preferences.js"]
    .map(path => fs.readFileSync(path, "utf8")).join("\n") + "\n;({analyze, responsePlan})",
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
  ["I'm confused about recursion", ["Explain recursion", "plain language", "numbered steps"]],
  ["I'm overwhelmed. Help me plan my exams.", ["plan for my exams", "one manageable task"]],
  ["I'm not sure. Explain binary search", ["check my understanding"]],
  ["Wait, that's actually so cool! How does that work?", ["Explain how that works", "worked example"]],
  ["I'm not convinced. Explain the claim", ["evidence"]],
  ["Get to the point. Can you explain HTTP?", ["Briefly explain HTTP"]],
  ["I feel discouraged. My project is stalled.", ["manageable next step"]],
  ["I already know the basics. Explain TLS.", ["technical terms"]],
  ["I'm worried. Explain the risk.", ["uncertainties"]],
  ["Like do you even understand? I've tried this three times and it still doesn't work.", ["different fix", "three times", "still doesn't work"]],
  ["I have five minutes before this assignment is due. How do I fix this?", ["quickest reliable fix", "five minutes"]],
  ["I really thought this would work. I spent all day on this.", ["different approach", "all day"]],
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
console.log("Rewrites, context, constraints, mixed signals and corrections passed.");
