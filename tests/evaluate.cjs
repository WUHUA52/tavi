// Behavioral evaluation of the language rules against hand-labeled prompts.
// Usage: node tests/evaluate.cjs [dev|holdout] [--failures] [--min=0.8]
// Labels are the authors' judgments of the response style each prompt calls for,
// not speaker-reported feelings. Run `python build.py` first.
const fs = require("node:fs"),
  vm = require("node:vm"),
  path = require("node:path");

const root = path.resolve(__dirname, "..");
const load = (x) => fs.readFileSync(path.join(root, x), "utf8");
const { analyze, channels } = vm.runInNewContext(
  ["dist/lexicon.js", "src/acoustics.js", "src/language.js"]
    .map(load)
    .join("\n") + "\n;({analyze,channels})",
);

const args = process.argv.slice(2);
const set = args.find((a) => !a.startsWith("--")) || "dev";
const showFailures = args.includes("--failures");
const min = Number((args.find((a) => a.startsWith("--min=")) || "=0").split("=")[1]);

const labels = [...channels, "Neutral"];
const rows = load(`tests/eval/${set}.tsv`)
  .split("\n")
  .slice(1)
  .filter((line) => line.trim())
  .map((line) => {
    const [label, polarity, text] = line.split("\t");
    if (!labels.includes(label) || !["+", "-", "0"].includes(polarity) || !text)
      throw new Error(`Malformed row in ${set}.tsv: ${line}`);
    return { label, polarity, text };
  });

// Average word scores within ±1 read as no clear polarity.
const sign = (points) => (points >= 1 ? "+" : points <= -1 ? "-" : "0");
const confusion = Object.fromEntries(
  labels.map((l) => [l, Object.fromEntries(labels.map((m) => [m, 0]))]),
);
let correct = 0,
  polarityCorrect = 0;
const failures = [];
for (const row of rows) {
  const result = analyze(row.text, null);
  confusion[row.label][result.winner]++;
  if (result.winner === row.label) correct++;
  if (sign(result.points) === row.polarity) polarityCorrect++;
  if (result.winner !== row.label || sign(result.points) !== row.polarity)
    failures.push({ ...row, got: result.winner, points: result.points, pct: result.percentages });
}

const pct = (n, d) => (d ? ((100 * n) / d).toFixed(1) + "%" : "—");
const f1s = labels.map((l) => {
  const tp = confusion[l][l],
    fn = labels.reduce((s, m) => s + (m === l ? 0 : confusion[l][m]), 0),
    fp = labels.reduce((s, m) => s + (m === l ? 0 : confusion[m][l]), 0);
  return tp ? (2 * tp) / (2 * tp + fn + fp) : 0;
});

console.log(`${set}: ${rows.length} prompts`);
console.log(`Label accuracy    ${pct(correct, rows.length)}`);
console.log(`Macro F1          ${(f1s.reduce((a, b) => a + b) / f1s.length).toFixed(3)}`);
console.log(`Polarity accuracy ${pct(polarityCorrect, rows.length)}`);
console.log("\nexpected \\ got   " + labels.map((l) => l.slice(0, 6).padStart(7)).join(""));
for (const l of labels)
  console.log(l.padEnd(16) + labels.map((m) => String(confusion[l][m]).padStart(7)).join(""));
if (showFailures) {
  console.log("\nMismatches (label or polarity):");
  for (const f of failures)
    console.log(
      `  ${f.label.padEnd(14)} → ${f.got.padEnd(14)} ${f.polarity}/${String(f.points).padEnd(5)} [${f.pct}] ${f.text}`,
    );
}
if (correct / rows.length < min) {
  console.error(`\nLabel accuracy is below the required ${min}.`);
  process.exit(1);
}
