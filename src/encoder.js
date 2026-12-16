// Sentence encoder: all-MiniLM-L6-v2 (Apache-2.0, sentence-transformers) in plain JavaScript.
// build.py converts the published weights to one file: "TENC", a little-endian u32 header
// length, a JSON header (vocabulary, sizes, tensor table) and the tensors. Large matrices are
// int8 with one float scale per row. Nothing here loads code or talks to the network.

function createEncoder(bytes) {
  if (bytes.byteOffset % 4) bytes = bytes.slice();
  const view = new DataView(bytes.buffer, bytes.byteOffset, bytes.byteLength);
  if (view.getUint32(0, true) !== 0x434e4554) throw new Error("Not a Tavi encoder file");
  const headerLength = view.getUint32(4, true);
  const header = JSON.parse(new TextDecoder().decode(bytes.subarray(8, 8 + headerLength)));
  const base = bytes.byteOffset + header.dataStart;
  const tensor = (name) => {
    const t = header.tensors[name];
    if (!t) throw new Error(`Missing tensor ${name}`);
    const size = t.shape.reduce((a, b) => a * b, 1);
    return {
      shape: t.shape,
      data:
        t.dtype === "i8"
          ? new Int8Array(bytes.buffer, base + t.offset, size)
          : new Float32Array(bytes.buffer, base + t.offset, size),
      scale: t.dtype === "i8" ? new Float32Array(bytes.buffer, base + t.scales, t.shape[0]) : null,
    };
  };
  const { hidden: H, heads, layers: L, maxTokens } = header;
  const vocab = new Map(header.vocab.split("\n").map((w, i) => [w, i]));
  const [cls, sep, unk] = ["[CLS]", "[SEP]", "[UNK]"].map((w) => vocab.get(w));
  const word = tensor("embeddings.word_embeddings.weight"),
    position = tensor("embeddings.position_embeddings.weight"),
    type = tensor("embeddings.token_type_embeddings.weight"),
    embedNorm = [tensor("embeddings.LayerNorm.weight"), tensor("embeddings.LayerNorm.bias")];
  const blocks = Array.from({ length: L }, (_, i) => {
    const p = `encoder.layer.${i}.`,
      dense = (n) => [tensor(p + n + ".weight"), tensor(p + n + ".bias")];
    return {
      q: dense("attention.self.query"),
      k: dense("attention.self.key"),
      v: dense("attention.self.value"),
      o: dense("attention.output.dense"),
      norm1: dense("attention.output.LayerNorm"),
      up: dense("intermediate.dense"),
      down: dense("output.dense"),
      norm2: dense("output.LayerNorm"),
    };
  });

  // BERT basic tokenization (uncased): clean, split CJK, lowercase, strip accents, split punctuation.
  const control = /[\p{Cc}\p{Cf}]/u,
    space = /[ \t\n\r\p{Zs}]/u,
    punct = /[\p{P}!-/:-@[-`{-~]/u;
  const cjk = (c) =>
    (c >= 0x4e00 && c <= 0x9fff) ||
    (c >= 0x3400 && c <= 0x4dbf) ||
    (c >= 0x20000 && c <= 0x2ceaf) ||
    (c >= 0xf900 && c <= 0xfaff) ||
    (c >= 0x2f800 && c <= 0x2fa1f);
  function basic(text) {
    let clean = "";
    for (const ch of text) {
      const c = ch.codePointAt(0);
      if (space.test(ch)) clean += " ";
      else if (c === 0 || c === 0xfffd || control.test(ch)) continue;
      else clean += cjk(c) ? ` ${ch} ` : ch;
    }
    const out = [];
    for (const raw of clean.normalize("NFC").split(" ")) {
      if (!raw) continue;
      let cur = "";
      for (const ch of raw.toLowerCase().normalize("NFD").replace(/\p{Mn}/gu, ""))
        if (punct.test(ch)) {
          if (cur) out.push(cur);
          out.push(ch);
          cur = "";
        } else cur += ch;
      if (cur) out.push(cur);
    }
    return out;
  }
  // WordPiece: greedy longest match, continuation pieces marked "##".
  function pieces(token) {
    const chars = [...token];
    if (chars.length > 100) return [unk];
    const ids = [];
    for (let start = 0; start < chars.length; ) {
      let end = chars.length,
        id;
      for (; end > start; end--) {
        id = vocab.get((start ? "##" : "") + chars.slice(start, end).join(""));
        if (id !== undefined) break;
      }
      if (end === start) return [unk];
      ids.push(id);
      start = end;
    }
    return ids;
  }
  const tokenize = (text) => [cls, ...basic(text).flatMap(pieces).slice(0, maxTokens - 2), sep];

  // y[t][o] = scale[o] * sum_i W[o][i] x[t][i] + b[o]. Each weight row is widened to floats
  // once and applied to four tokens per pass, which roughly triples plain-JS throughput.
  const wide = new Float32Array(4 * H * 4);
  function linear(x, n, [w, b]) {
    const [out, inn] = w.shape,
      W = w.data,
      y = new Float32Array(n * out);
    for (let o = 0; o < out; o++) {
      const row = o * inn,
        s = w.scale ? w.scale[o] : 1,
        bias = b.data[o];
      for (let i = 0; i < inn; i++) wide[i] = W[row + i];
      let t = 0;
      for (; t + 4 <= n; t += 4) {
        const x0 = t * inn,
          x1 = x0 + inn,
          x2 = x1 + inn,
          x3 = x2 + inn;
        let a0 = 0,
          a1 = 0,
          a2 = 0,
          a3 = 0;
        for (let i = 0; i < inn; i++) {
          const v = wide[i];
          a0 += v * x[x0 + i];
          a1 += v * x[x1 + i];
          a2 += v * x[x2 + i];
          a3 += v * x[x3 + i];
        }
        y[t * out + o] = a0 * s + bias;
        y[(t + 1) * out + o] = a1 * s + bias;
        y[(t + 2) * out + o] = a2 * s + bias;
        y[(t + 3) * out + o] = a3 * s + bias;
      }
      for (; t < n; t++) {
        const xo = t * inn;
        let a = 0;
        for (let i = 0; i < inn; i++) a += wide[i] * x[xo + i];
        y[t * out + o] = a * s + bias;
      }
    }
    return y;
  }
  function layerNorm(x, n, [g, b], residual) {
    for (let t = 0; t < n; t++) {
      const o = t * H;
      let mean = 0,
        variance = 0;
      if (residual) for (let i = 0; i < H; i++) x[o + i] += residual[o + i];
      for (let i = 0; i < H; i++) mean += x[o + i];
      mean /= H;
      for (let i = 0; i < H; i++) variance += (x[o + i] - mean) ** 2;
      const inv = 1 / Math.sqrt(variance / H + 1e-12);
      for (let i = 0; i < H; i++) x[o + i] = (x[o + i] - mean) * inv * g.data[i] + b.data[i];
    }
    return x;
  }
  // Exact GELU through erf (Abramowitz and Stegun 7.1.26, error below 1.5e-7).
  function gelu(v) {
    const a = Math.abs(v) / Math.SQRT2,
      t = 1 / (1 + 0.3275911 * a),
      e =
        1 -
        ((((1.061405429 * t - 1.453152027) * t + 1.421413741) * t - 0.284496736) * t + 0.254829592) *
          t *
          Math.exp(-a * a);
    return 0.5 * v * (1 + (v < 0 ? -e : e));
  }
  const row = (m, r, out, o) => {
    const w = m.shape[1],
      s = m.scale ? m.scale[r] : 1;
    for (let i = 0; i < w; i++) out[o + i] += m.data[r * w + i] * s;
  };

  // Mean of the final token vectors, normalized to length 1 (cosine-ready).
  function embed(text) {
    const ids = tokenize(text),
      n = ids.length,
      dh = H / heads,
      norm = 1 / Math.sqrt(dh);
    let x = new Float32Array(n * H);
    for (let t = 0; t < n; t++) {
      row(word, ids[t], x, t * H);
      row(position, t, x, t * H);
      row(type, 0, x, t * H);
    }
    layerNorm(x, n, embedNorm);
    const scores = new Float32Array(n);
    for (const blk of blocks) {
      const q = linear(x, n, blk.q),
        k = linear(x, n, blk.k),
        v = linear(x, n, blk.v),
        ctx = new Float32Array(n * H);
      for (let h = 0; h < heads; h++) {
        const off = h * dh;
        for (let i = 0; i < n; i++) {
          let max = -Infinity;
          for (let j = 0; j < n; j++) {
            let s = 0;
            for (let d = 0; d < dh; d++) s += q[i * H + off + d] * k[j * H + off + d];
            scores[j] = s * norm;
            if (scores[j] > max) max = scores[j];
          }
          let total = 0;
          for (let j = 0; j < n; j++) total += scores[j] = Math.exp(scores[j] - max);
          for (let j = 0; j < n; j++) {
            const p = scores[j] / total;
            for (let d = 0; d < dh; d++) ctx[i * H + off + d] += p * v[j * H + off + d];
          }
        }
      }
      x = layerNorm(linear(ctx, n, blk.o), n, blk.norm1, x);
      const up = linear(x, n, blk.up);
      for (let i = 0; i < up.length; i++) up[i] = gelu(up[i]);
      x = layerNorm(linear(up, n, blk.down), n, blk.norm2, x);
    }
    const out = new Float32Array(H);
    for (let t = 0; t < n; t++) for (let i = 0; i < H; i++) out[i] += x[t * H + i] / n;
    const length = Math.hypot(...out) || 1;
    return out.map((v) => v / length);
  }
  return { embed, tokenize, dimensions: H };
}
