// Score the rule engine itself, independently of the UI's original-only default.
// Never print held-out prompts, individual failures or generated text.
const fs = require("node:fs");
const vm = require("node:vm");
const assert = require("node:assert/strict");
const [split, flag] = process.argv.slice(2);
if (!["dev", "holdout"].includes(split) || (flag && !(split === "dev" && flag === "--failures")))
  throw Error("Usage: node tests/evaluate-rewrite.cjs dev [--failures] | holdout");

const decode = s => s.replaceAll("\\n", "\n");
const read = file => fs.readFileSync(file, "utf8");
const { analyze, responsePlan } = vm.runInNewContext(
  ["dist/lexicon.js", "src/acoustics.js", "src/language.js", "src/rewrite.js", "src/preferences.js"]
    .map(read).join("\n") + "\n;({analyze, responsePlan})",
);
const [header, ...rows] = read("tests/eval/rewrite-" + split + ".tsv").trimEnd().split(/\r?\n/);
assert.equal(header, "input\trequired\tforbidden\texpected\tkind");
assert.ok(rows.length >= 50);
const seen = new Set();
let preserved = 0, statements = 0, invented = 0, keep = 0, kept = 0, rewritten = 0;
let forbiddenOutputs = 0, correct = 0;
for (const row of rows) {
  const cells = row.split("\t");
  assert.equal(cells.length, 5);
  const [raw, allow, deny, expected, kind] = cells;
  const input = decode(raw);
  const required = JSON.parse(allow).map(decode), forbidden = JSON.parse(deny).map(decode);
  assert.ok(!seen.has(input) && input.length > 0);
  seen.add(input);
  assert.ok(["statement","exact","diagnosis","action","question"].includes(kind));
  assert.ok(expected === (["statement","exact"].includes(kind) ? "keep" : "rewrite"));
  assert.ok(required.length && required.every(s => s.length && input.includes(s)), "Invalid required phrase");
  assert.ok(forbidden.every(s => s && (expected === "rewrite" || !input.toLowerCase().includes(s.toLowerCase()))), "Invalid forbidden phrase");

  const {prompt} = responsePlan(input, analyze(input), null, {original:false});
  const missing = required.filter(s => !prompt.includes(s));
  const added = forbidden.filter(s => prompt.toLowerCase().includes(s.toLowerCase()));
  const unchanged = prompt === input;
  const valid = !missing.length && !added.length;
  preserved += Number(valid);
  forbiddenOutputs += Number(added.length > 0);
  // Conservative proxy: any change to a non-request counts against safety.
  if (kind === "statement") {
    statements++;
    invented += Number(!unchanged);
  }
  if (expected === "keep") {
    keep++;
    kept += Number(unchanged);
  } else if (!unchanged && valid) rewritten++;
  if (valid && unchanged === (expected === "keep")) correct++;
  else if (flag) console.log({ input, prompt, missing, added, expected });
}
assert.ok(keep && statements && rows.length > keep);
const rate = (n, d) => n + "/" + d + " (" + (100 * n / d).toFixed(1) + "%)";
console.log("Rewrite " + split + " · " + rows.length + " cases");
console.log("Constraint preservation", rate(preserved, rows.length));
console.log("Invented tasks on statements", rate(invented, statements));
console.log("Correctly kept originals", rate(kept, keep));
console.log("Changed requested rewrites passing phrase checks", rate(rewritten, rows.length - keep));
console.log("Outputs with forbidden phrases", rate(forbiddenOutputs, rows.length));
console.log("Matched expected behavior and constraints", rate(correct, rows.length));
console.log("Unchanged baseline matching expected behavior", rate(keep, rows.length));
const safe = preserved === rows.length && invented === 0;
console.log("Safety gate", safe ? "PASS" : "FAIL");
if (!safe) process.exitCode = 1;
