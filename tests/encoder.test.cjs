// The plain-JS sentence encoder must match the reference implementation it replaces.
// Reference vectors come from transformers.js running the ONNX export of all-MiniLM-L6-v2 in
// float32 (tests/fixtures/minilm-reference.json). Run `python build.py` first.
const fs = require("node:fs"),
  vm = require("node:vm"),
  path = require("node:path"),
  assert = require("node:assert/strict");
const root = path.resolve(__dirname, "..");
const load = (x) => fs.readFileSync(path.join(root, x), "utf8");
const { createEncoder, analyze, sentenceProbabilities, sentenceHead } = vm.runInNewContext(
  ["dist/lexicon.js", "src/acoustics.js", "src/language.js", "src/encoder.js", "src/head.js"].map(load).join("\n") +
    "\n;({createEncoder,analyze,sentenceProbabilities,sentenceHead})",
  { TextDecoder },
);
const encoder = createEncoder(new Uint8Array(fs.readFileSync(path.join(root, "dist/encoder.bin"))));
const reference = JSON.parse(load("tests/fixtures/minilm-reference.json"));
for (const { text, ids, embedding } of reference.texts) {
  assert.equal(JSON.stringify(encoder.tokenize(text)), JSON.stringify(ids), "tokens for " + JSON.stringify(text));
  const mine = encoder.embed(text);
  assert.equal(mine.length, 384);
  const cosine = mine.reduce((s, v, i) => s + v * embedding[i], 0);
  // int8 weights cost a little precision; 0.995 keeps nearest-neighbour behaviour intact.
  assert.ok(cosine > 0.995, `cosine ${cosine.toFixed(5)} for ${JSON.stringify(text)}`);
}
// Very long input is cut to 256 tokens and still ends with [SEP].
const long = encoder.tokenize("word ".repeat(400));
assert.equal(long.length, 256);
assert.equal(long.at(-1), 102);

// The head reads clear cases. These sentences are in no evaluation set.
assert.equal(sentenceHead.classes.join(), "Frustration,Disappointment,Excitement,Neutral");
for (const [text, expected] of [
  ["I am absolutely furious about this.", "Frustration"],
  ["I am so sad it is over.", "Disappointment"],
  ["What a wonderful surprise, I am thrilled!", "Excitement"],
  ["Can you show me how to merge two dictionaries?", "Neutral"],
]) {
  const p = sentenceProbabilities(encoder.embed(text));
  assert.equal(sentenceHead.classes[p.indexOf(Math.max(...p))], expected, `${text}: ${p.map((v) => v.toFixed(2))}`);
  assert.ok(Math.abs(p.reduce((a, b) => a + b) - 1) < 1e-9);
}
const r = analyze("Can you show me how to merge two dictionaries?", null, sentenceProbabilities(encoder.embed("Can you show me how to merge two dictionaries?")));
assert.equal(r.winner, "Neutral");
console.log(`Encoder matches the reference on ${reference.texts.length} texts; sentence readings checked.`);
