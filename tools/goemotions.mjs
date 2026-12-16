// Write GoEmotions dev and test comments as evaluation files in .assets/ (not committed).
// Usage: node tools/goemotions.mjs, then node tests/evaluate.cjs .assets/goemotions-test.tsv
// GoEmotions (Apache-2.0) labels Reddit comments with 27 emotions or neutral. Comments are kept
// when all their labels map to one Tavi label; there is no urgency label, and polarity is unknown.
import { createHash } from "node:crypto";
import fs from "node:fs";
import path from "node:path";
import { fileURLToPath } from "node:url";

const root = path.resolve(path.dirname(fileURLToPath(import.meta.url)), "..");
const source =
  "https://raw.githubusercontent.com/google-research/google-research/2adf640a14f11025ae5a9d0ec493b78530d276d3/goemotions/data/";
const pinned = {
  "dev.tsv": "575489c079c9de1097062a01738f998590d6b7ead66dd1c9fd1d2ba01fd8bc62",
  "test.tsv": "0587b2dd8b27b97352adbfc3fb083d46005c8946657fdc2b1ca8b1cc7f1f8be4",
  "emotions.txt": "45c3ef86782d2a4d7fedcd6d8c111aa0d0e94720689bd164fac94fefb4495a89",
};
async function asset(name) {
  const file = path.join(root, ".assets", "goemotions-" + name);
  if (!fs.existsSync(file)) {
    const res = await fetch(source + name);
    if (!res.ok) throw new Error(`Download failed: ${name} ${res.status}`);
    fs.writeFileSync(file, Buffer.from(await res.arrayBuffer()));
  }
  const data = fs.readFileSync(file);
  if (createHash("sha256").update(data).digest("hex") !== pinned[name])
    throw new Error("Unexpected hash for GoEmotions " + name);
  return data.toString("utf8");
}
// Frustration, disappointment and excitement as their nearest GoEmotions categories.
const mapping = {
  anger: "Frustration",
  annoyance: "Frustration",
  disappointment: "Disappointment",
  sadness: "Disappointment",
  excitement: "Excitement",
  joy: "Excitement",
  neutral: "Neutral",
};
const names = (await asset("emotions.txt")).trim().split("\n");
for (const split of ["dev", "test"]) {
  const rows = ["label\tpolarity\ttext"];
  for (const line of (await asset(split + ".tsv")).trim().split("\n")) {
    const [text, ids] = line.split("\t");
    const mapped = ids.split(",").map((i) => mapping[names[+i]]);
    if (mapped.every(Boolean) && new Set(mapped).size === 1) rows.push(`${mapped[0]}\t?\t${text.replace(/\s+/g, " ")}`);
  }
  const out = path.join(root, ".assets", `goemotions-${split}-tavi.tsv`);
  fs.writeFileSync(out, rows.join("\n") + "\n");
  console.log(`Wrote ${path.relative(root, out)} (${rows.length - 1} comments)`);
}
