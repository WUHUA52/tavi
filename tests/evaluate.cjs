// Behavioral evaluation of Tavi's text reading against hand-labeled prompts.
// Usage: node tests/evaluate.cjs [set ...] [--failures] [--min=0.8] [--rules-only]
// Sets are files in tests/eval/ (dev, holdout, holdout2, test) or paths to .tsv files, such as
// the GoEmotions files from tools/goemotions.mjs; several sets are pooled.
// By default prompts go through the full text reading: word rules plus the sentence model.
// Labels are the authors' judgments of the response style each prompt calls for,
// not speaker-reported feelings. Run `python build.py` first.
const fs = require("node:fs"),
  vm = require("node:vm"),
  path = require("node:path");

const root = path.resolve(__dirname, "..");
const load = (x) => fs.readFileSync(path.join(root, x), "utf8");
const args = process.argv.slice(2);
const rulesOnly = args.includes("--rules-only");
const files = ["dist/lexicon.js", "src/acoustics.js", "src/language.js"];
if (!rulesOnly) files.push("src/encoder.js", "src/head.js");
const { analyze, channels, createEncoder, sentenceProbabilities } = vm.runInNewContext(
  files.map(load).join("\n") +
    `\n;({analyze,channels${rulesOnly ? "" : ",createEncoder,sentenceProbabilities"}})`,
  { TextDecoder },
);
const encoder = rulesOnly ? null : createEncoder(new Uint8Array(fs.readFileSync(path.join(root, "dist/encoder.bin"))));
const read = (text) => analyze(text, null, encoder && sentenceProbabilities(encoder.embed(text)));

const sets = args.filter((a) => !a.startsWith("--"));
if (!sets.length) sets.push("dev");
const showFailures = args.includes("--failures");
const min = Number((args.find((a) => a.startsWith("--min=")) || "=0").split("=")[1]);

const labels = [...channels, "Neutral"];
// Columns: label, polarity, text, then optional phenomenon tags and a secondary emotion.
const rows = sets.flatMap((set) =>
  load(set.endsWith(".tsv") ? set : `tests/eval/${set}.tsv`)
    .split("\n")
    .slice(1)
    .filter((line) => line.trim())
    .map((line) => {
      const [label, polarity, text, tags = "", also = ""] = line.split("\t");
      if (
        !labels.includes(label) ||
        !["+", "-", "0", "?"].includes(polarity) ||
        !text ||
        (also && !channels.includes(also))
      )
        throw new Error(`Malformed row in ${set}.tsv: ${line}`);
      return { label, polarity, text, tags: tags.split(",").filter(Boolean), also };
    }),
);

// Average word scores within ±1 read as no clear polarity.
const sign = (points) => (points >= 1 ? "+" : points <= -1 ? "-" : "0");
const confusion = Object.fromEntries(
  labels.map((l) => [l, Object.fromEntries(labels.map((m) => [m, 0]))]),
);
const byTag = {},
  byConfidence = {},
  failures = [],
  times = [];
let correct = 0,
  polarityCorrect = 0,
  polarityKnown = 0,
  mixed = 0,
  secondFound = 0;
for (const row of rows) {
  const start = process.hrtime.bigint();
  const result = read(row.text);
  times.push(Number(process.hrtime.bigint() - start) / 1e6);
  const hit = result.winner === row.label;
  confusion[row.label][result.winner]++;
  correct += hit;
  if (row.polarity !== "?") {
    polarityKnown++;
    polarityCorrect += sign(result.points) === row.polarity;
  }
  if (result.confidence) {
    byConfidence[result.confidence.level] ||= [0, 0];
    byConfidence[result.confidence.level][0] += hit;
    byConfidence[result.confidence.level][1]++;
  }
  for (const tag of row.tags) {
    byTag[tag] ||= [0, 0];
    byTag[tag][0] += hit;
    byTag[tag][1]++;
  }
  // A mixed prompt should show its secondary emotion at Weak strength or above.
  if (row.also) {
    mixed++;
    secondFound += result.percentages[channels.indexOf(row.also)] >= 20;
  }
  if (!hit || (row.polarity !== "?" && sign(result.points) !== row.polarity))
    failures.push({ ...row, got: result.winner, points: result.points, pct: result.percentages });
}

const pct = (n, d) => (d ? ((100 * n) / d).toFixed(1) + "%" : "—");
// Wilson score interval: how far the measured accuracy could be from the true rate.
const wilson = (k, n, z = 1.96) => {
  const p = k / n,
    centre = (p + (z * z) / (2 * n)) / (1 + (z * z) / n),
    half = (z * Math.sqrt((p * (1 - p)) / n + (z * z) / (4 * n * n))) / (1 + (z * z) / n);
  return `${(100 * (centre - half)).toFixed(0)}–${(100 * (centre + half)).toFixed(0)}%`;
};
const present = labels.filter((l) => labels.some((m) => confusion[l][m]));
const perLabel = present.map((l) => {
  const tp = confusion[l][l],
    actual = labels.reduce((s, m) => s + confusion[l][m], 0),
    predicted = labels.reduce((s, m) => s + confusion[m][l], 0),
    precision = predicted ? tp / predicted : 0,
    recall = actual ? tp / actual : 0;
  return { l, actual, precision, recall, f1: tp ? (2 * tp) / (actual + predicted) : 0 };
});
times.sort((a, b) => a - b);

console.log(`${sets.join(" + ")}: ${rows.length} prompts · ${rulesOnly ? "word rules only" : "word rules + sentence model"}`);
console.log(`Label accuracy    ${pct(correct, rows.length)}  (95% interval ${wilson(correct, rows.length)})`);
console.log(`Macro F1          ${(perLabel.reduce((s, x) => s + x.f1, 0) / perLabel.length).toFixed(3)}${present.length < labels.length ? " (labels present in the set)" : ""}`);
if (polarityKnown) console.log(`Polarity accuracy ${pct(polarityCorrect, polarityKnown)}`);
if (mixed) console.log(`Secondary emotion ${pct(secondFound, mixed)} of ${mixed} mixed prompts show it at Weak or above`);
console.log(
  `Time per prompt   ${(times.reduce((a, b) => a + b, 0) / times.length).toFixed(2)} ms mean, ${times[Math.floor(0.95 * (times.length - 1))].toFixed(2)} ms p95`,
);
console.log("\nlabel            n  precision  recall     F1");
for (const x of perLabel)
  console.log(
    `${x.l.padEnd(14)} ${String(x.actual).padStart(3)}  ${x.precision.toFixed(2).padStart(9)}  ${x.recall.toFixed(2).padStart(6)}  ${x.f1.toFixed(2).padStart(5)}`,
  );
console.log("\nexpected \\ got   " + labels.map((l) => l.slice(0, 6).padStart(7)).join(""));
for (const l of labels)
  console.log(l.padEnd(16) + labels.map((m) => String(confusion[l][m]).padStart(7)).join(""));
if (!rulesOnly) {
  console.log("\nconfidence      n  accuracy");
  for (const level of ["High", "Medium", "Low"])
    if (byConfidence[level])
      console.log(`${level.padEnd(12)} ${String(byConfidence[level][1]).padStart(4)}  ${pct(...byConfidence[level]).padStart(8)}`);
}
const tags = Object.keys(byTag).sort();
if (tags.length) {
  console.log("\ntag             n  accuracy");
  for (const t of tags)
    console.log(`${t.padEnd(12)} ${String(byTag[t][1]).padStart(4)}  ${pct(...byTag[t]).padStart(8)}`);
}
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
