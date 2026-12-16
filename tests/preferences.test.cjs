const fs = require("node:fs");
const vm = require("node:vm");
const assert = require("node:assert/strict");
const { analyze, responsePlan } = vm.runInNewContext(
  ["dist/lexicon.js", "src/acoustics.js", "src/language.js", "src/preferences.js"]
    .map(path => fs.readFileSync(path, "utf8")).join("\n") + "\n;({analyze, responsePlan})",
);
const plan = (text, chosen, options) => responsePlan(text, analyze(text), chosen, options);
const mixed = "I'm frustrated and disappointed. Fix it right now.";
const response = plan(mixed);
assert.ok(response.prompt.startsWith(mixed + "\n\n"));
for (const cue of ["quickest reliable", "failed approaches", "Preserve what works", "essential details"])
  assert.ok(response.prompt.includes(cue), response.prompt);
assert.doesNotMatch(response.prompt.slice(mixed.length), /frustration|disappointment|urgency|%/i);
assert.equal(plan(mixed, "Neutral").label, "Balanced");
assert.doesNotMatch(plan(mixed, "Excitement").prompt, /quickest|failed approaches/);
assert.match(plan(mixed, "Excitement").prompt, /optional experiment/);
assert.equal(plan(mixed, null, {original:true}).prompt, mixed);
for (const text of ["JSON only", "Code only", "Just the answer", "Return exactly 12 words", "No explanation please", "Just a hint please", "Don’t give me the answer."])
  assert.equal(plan(text, "Excitement").prompt, text);
assert.match(plan("This is urgent, explain in detail.", null, {length:"Brief"}).prompt, /in depth/);
assert.doesNotMatch(plan("I'm excited. No examples.").prompt, /optional experiment/);
assert.doesNotMatch(plan("I'm excited and this is urgent!").prompt, /optional experiment/);
assert.doesNotMatch(plan("No steps please", null, {structure:"Steps"}).prompt, /numbered steps/);
for (const [text, expected] of [
  ["I'm confused. How does it work?", "plain language"],
  ["I'm overwhelmed", "one manageable action"],
  ["I'm not sure about my result", "verify the result"],
  ["I'm curious", "optional experiment"],
  ["I'm not convinced", "evidence"],
  ["Get to the point", "essential details"],
  ["I feel discouraged", "achievable next step"],
  ["I already know the basics", "technical terms"],
  ["I'm worried", "real risks"],
  ["I've already tried that", "failed approaches"],
]) assert.ok(plan(text).prompt.includes(expected), plan(text).prompt);
console.log("Mixed signals, explicit instructions, response preferences and corrections passed.");
