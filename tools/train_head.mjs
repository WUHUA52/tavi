// Train the sentence model's emotion head and write src/head.js.
// Usage: python build.py && node tools/train_head.mjs
// Data: the GoEmotions training split (Reddit comments with independent labels, Apache-2.0,
// pinned below) plus tests/eval/dev.tsv. Embedding about 19,000 comments with the plain-JS
// encoder takes roughly ten minutes on a laptop; embeddings are cached in .assets.
import { createHash } from "node:crypto";
import fs from "node:fs";
import os from "node:os";
import path from "node:path";
import { Worker, isMainThread, parentPort, workerData } from "node:worker_threads";
import { fileURLToPath } from "node:url";

const root = path.resolve(path.dirname(fileURLToPath(import.meta.url)), "..");
const loadEncoder = () =>
  new Function(fs.readFileSync(path.join(root, "src/encoder.js"), "utf8") + "\nreturn createEncoder;")()(
    new Uint8Array(fs.readFileSync(path.join(root, "dist/encoder.bin"))),
  );

if (!isMainThread) {
  const encoder = loadEncoder();
  const out = new Float32Array(workerData.texts.length * 384);
  workerData.texts.forEach((t, i) => out.set(encoder.embed(t), i * 384));
  parentPort.postMessage(out, [out.buffer]);
} else {
  const source =
    "https://raw.githubusercontent.com/google-research/google-research/2adf640a14f11025ae5a9d0ec493b78530d276d3/goemotions/data/";
  const pinned = {
    "train.tsv": "1c254a142be5c00e80d819b9ae1bbd36d94b2eeb8f4b1271846508d57e57d9c5",
    "emotions.txt": "45c3ef86782d2a4d7fedcd6d8c111aa0d0e94720689bd164fac94fefb4495a89",
  };
  const sha256 = (b) => createHash("sha256").update(b).digest("hex");
  async function asset(name) {
    const file = path.join(root, ".assets", "goemotions-" + name);
    if (!fs.existsSync(file)) {
      console.log("Fetching GoEmotions", name);
      const res = await fetch(source + name);
      if (!res.ok) throw new Error(`Download failed: ${name} ${res.status}`);
      fs.writeFileSync(file, Buffer.from(await res.arrayBuffer()));
    }
    const data = fs.readFileSync(file);
    if (sha256(data) !== pinned[name]) throw new Error("Unexpected hash for GoEmotions " + name);
    return data.toString("utf8");
  }

  // Tavi's emotional channels as GoEmotions categories. Urgency has no counterpart and stays
  // with the word rules. Comments are kept only when all their labels map to one class.
  const classes = ["Frustration", "Disappointment", "Excitement", "Neutral"];
  const mapping = {
    anger: 0,
    annoyance: 0,
    disappointment: 1,
    sadness: 1,
    excitement: 2,
    joy: 2,
    neutral: 3,
  };
  const names = (await asset("emotions.txt")).trim().split("\n");
  const rows = [];
  for (const line of (await asset("train.tsv")).trim().split("\n")) {
    const [text, ids] = line.split("\t");
    const mapped = ids.split(",").map((i) => mapping[names[+i]]);
    if (mapped.every((m) => m !== undefined) && new Set(mapped).size === 1) rows.push({ text, y: mapped[0], weight: 0 });
  }
  const counts = classes.map((_, c) => rows.filter((r) => r.y === c).length);
  // Balance the four classes, so the head is not simply taught that most comments are neutral.
  for (const r of rows) r.weight = rows.length / (4 * counts[r.y]);
  // The project's own development prompts, weighted up because they match how people talk to an assistant.
  for (const line of fs.readFileSync(path.join(root, "tests/eval/dev.tsv"), "utf8").trim().split("\n").slice(1)) {
    const [label, , text] = line.split("\t");
    if (classes.includes(label)) rows.push({ text, y: classes.indexOf(label), weight: 20 });
  }
  console.log("GoEmotions comments per class:", classes.map((c, i) => `${c} ${counts[i]}`).join(", "));

  const encoderHash = sha256(fs.readFileSync(path.join(root, "dist/encoder.bin"))).slice(0, 12);
  const texts = [...new Set(rows.map((r) => r.text))];
  const cache = path.join(root, ".assets", `goemotions-embeddings-${encoderHash}-${sha256(texts.join("\n")).slice(0, 12)}.f32`);
  let X;
  if (fs.existsSync(cache)) X = new Float32Array(fs.readFileSync(cache).buffer.slice(0));
  else {
    const workers = Math.max(1, os.availableParallelism() - 1),
      size = Math.ceil(texts.length / workers);
    console.log(`Embedding ${texts.length} texts with ${workers} workers…`);
    const parts = await Promise.all(
      Array.from({ length: workers }, (_, w) =>
        new Promise((resolve, reject) => {
          const worker = new Worker(fileURLToPath(import.meta.url), { workerData: { texts: texts.slice(w * size, (w + 1) * size) } });
          worker.once("message", resolve);
          worker.once("error", reject);
        }),
      ),
    );
    X = new Float32Array(texts.length * 384);
    parts.forEach((p, w) => X.set(p, w * size * 384));
    fs.writeFileSync(cache, Buffer.from(X.buffer));
  }
  const index = new Map(texts.map((t, i) => [t, i]));

  // Softmax regression, L2 1e-3, 200 full-batch steps with momentum, zero start: deterministic.
  const d = 384,
    lambda = 1e-3,
    W = classes.map(() => new Float64Array(d + 1)),
    V = classes.map(() => new Float64Array(d + 1)),
    total = rows.reduce((s, r) => s + r.weight, 0);
  const vec = (r) => X.subarray(index.get(r.text) * d, index.get(r.text) * d + d);
  const probabilities = (x) => {
    const z = W.map((w) => w.reduce((s, v, j) => s + v * (j < d ? x[j] : 1), 0)),
      m = Math.max(...z),
      e = z.map((v) => Math.exp(v - m)),
      sum = e.reduce((a, b) => a + b);
    return e.map((v) => v / sum);
  };
  for (let step = 0; step < 200; step++) {
    const G = classes.map(() => new Float64Array(d + 1));
    for (const r of rows) {
      const x = vec(r),
        p = probabilities(x);
      for (let c = 0; c < classes.length; c++) {
        const g = (r.weight * (p[c] - (r.y === c))) / total;
        for (let j = 0; j < d; j++) G[c][j] += g * x[j];
        G[c][d] += g;
      }
    }
    for (let c = 0; c < classes.length; c++)
      for (let j = 0; j <= d; j++) {
        V[c][j] = 0.9 * V[c][j] - 0.5 * (G[c][j] + (j < d ? lambda * W[c][j] : 0));
        W[c][j] += V[c][j];
      }
  }
  const round = (v) => Math.round(v * 1e5) / 1e5;
  const head = {
    classes,
    weights: W.map((w) => Array.from(w.subarray(0, d), round)),
    bias: W.map((w) => round(w[d])),
  };
  fs.writeFileSync(
    path.join(root, "src/head.js"),
    "// Generated by tools/train_head.mjs from the GoEmotions training split and tests/eval/dev.tsv.\n" +
      "// Regenerate after changing either; do not edit by hand.\n" +
      "const sentenceHead = " +
      JSON.stringify(head) +
      ";\n",
  );
  console.log("Wrote src/head.js");
}
