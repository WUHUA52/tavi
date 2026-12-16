function clamp(x, a = 0, b = 1) {
  return Math.max(a, Math.min(b, x));
}
function quant(a, q) {
  return a[Math.floor((a.length - 1) * q)];
}
function sorted(a) {
  return a.slice().sort((a, b) => a - b);
}
function avg(a) {
  return a.reduce((x, y) => x + y, 0) / a.length;
}
function frame(x, sr) {
  let n = x.length,
    k = Math.max(1, Math.floor(sr / 10000)),
    m = Math.floor(n / k),
    y = new Float32Array(m);
  let sum = 0,
    energy = 0,
    high = 0,
    peak = 0;
  for (let i = 0; i < n; i++) {
    let v = x[i];
    peak = Math.max(peak, Math.abs(v));
    sum += v;
    energy += v * v;
  }
  let offset = sum / n,
    db = 10 * Math.log10(Math.max(1e-12, energy / n - offset * offset));
  if (db < -73) return { db, hz: 0, peak };
  let power = 0;
  for (let i = 0; i < m; i++) {
    let t = 0;
    for (let j = 0; j < k; j++) t += x[i * k + j];
    let v = t / k - offset;
    y[i] = v;
    power += v * v;
    if (i) high += (y[i] - y[i - 1]) ** 2;
  }
  const rate = sr / k,
    lo = Math.floor(rate / 490),
    hi = Math.ceil(rate / 72),
    r = new Float32Array(hi + 2);
  let best = 0,
    idx = 0;
  for (let l = lo - 1; l <= hi + 1; l++) {
    let xy = 0,
      xx = 0,
      yy = 0;
    for (let i = 0; i < m - l; i++) {
      let a = y[i],
        b = y[i + l];
      xy += a * b;
      xx += a * a;
      yy += b * b;
    }
    r[l] = (2 * xy) / (xx + yy + 1e-15);
  }
  for (let l = lo; l <= hi; l++)
    if (r[l] >= r[l - 1] && r[l] > r[l + 1]) {
      let quality = r[l] - (0.095 * l) / hi;
      if (quality > best) {
        best = quality;
        idx = l;
      }
    }
  let hz = 0;
  if (idx && r[idx] > 0.58) {
    let d =
      (0.5 * (r[idx - 1] - r[idx + 1])) /
      (r[idx - 1] + r[idx + 1] - 2 * r[idx] || 1);
    hz = rate / (idx + d);
  }
  y.fill(0);
  return {
    db,
    hz,
    peak,
    bright: 10 * Math.log10((high + 1e-12) / (power + 1e-12)),
    corr: r[idx],
  };
}
function describe(all) {
  let loud = quant(sorted(all.map((f) => f.db)), 0.93);
  let valid = (f) => f.hz > 0 && f.db >= Math.max(-68, loud - 24);
  let start = all.findIndex(valid),
    end = all.findLastIndex(valid);
  if (start < 0 || end - start < 20) return null;
  let span = all.slice(start, end + 1),
    v = span.filter(valid);
  if (v.length < 13 || v.length / span.length < 0.11) return null;
  let p = sorted(v.map((f) => 12 * Math.log2(f.hz / 100))),
    d = sorted(v.map((f) => f.db));
  let mid = quant(p, 0.5),
    clean = v.filter((f) => Math.abs(12 * Math.log2(f.hz / 100) - mid) < 10);
  let pitches = clean.map((f) => 12 * Math.log2(f.hz / 100)),
    a = sorted(pitches);
  let e = span.map((f) => f.db),
    peaks = 0,
    last = -10;
  for (let i = 2; i < e.length - 2; i++) {
    if (e[i] < loud - 16 || e[i] < e[i - 1] || e[i] < e[i + 1] || i - last < 5)
      continue;
    let depth =
      e[i] -
      Math.max(
        Math.min(...e.slice(Math.max(i - 7, 0), i)),
        Math.min(...e.slice(i + 1, i + 8)),
      );
    if (depth > 3) {
      peaks++;
      last = i;
    }
  }
  let sz = Math.max(2, Math.floor(a.length / 4));
  let vec = [
    avg(a),
    quant(d, 0.7),
    quant(a, 0.9) - quant(a, 0.1),
    quant(d, 0.9) - quant(d, 0.15),
    avg(clean.map((f) => f.bright)),
    avg(clean.map((f) => f.corr)),
    v.length / span.length,
    peaks / (span.length * 0.02),
    avg(pitches.slice(-sz)) - avg(pitches.slice(0, sz)),
  ];
  return {
    vec,
    sec: span.length * 0.02,
    clip: span.filter((f) => f.peak > 0.995).length / span.length,
    hz: 100 * 2 ** (vec[0] / 12),
  };
}

const emoModel = {
    labels: ["anger", "happiness", "neutral", "sadness"],
    mean: [
      2.554088674195516, 2.615995668770699, 0.45330788091037444,
      0.36904122548950263, 0.41170189877256047, 0.008217640657880077,
      0.042418447539346246, 0.1584820971534652, 0.17809731062111822,
    ],
    scale: [
      3.8797299766581292, 5.988377436927642, 2.8617938210201403,
      3.416814937056301, 1.9623252167609266, 0.040970014678994984,
      0.20529841667495946, 1.356225842146177, 3.462569683204199,
    ],
    w: [
      [
        -0.39396908915781537, 2.447676060725303, -0.04143818031981664,
        0.011137400352943097, 0.7414477475909304, -0.07636175938455712,
        -0.2316126170095902, 0.2710705312953035, -0.0946768242950817,
      ],
      [
        1.3519353594325627, 0.08294137334228371, 0.6526444001284186,
        0.011675188674358487, 0.2930583549110761, 0.04437867921751353,
        0.5073528103965189, 0.025595194714743294, 0.11535024603132911,
      ],
      [
        -1.248366974740846, -0.39619761444753854, 0.17896702701476985,
        0.0032339313891121355, 0.06295123937102899, -0.037529260355347635,
        -0.15457198979678896, 0.036885547666581565, 0.03329313544892776,
      ],
      [
        0.2904007044661001, -2.1344198196200503, -0.790173246823371,
        -0.02604652041641323, -1.0974573418730347, 0.06951234052239137,
        -0.12116820359013865, -0.3335512736766268, -0.053966557185175894,
      ],
    ],
    b: [
      0.07321998906978815, 0.36732420153088396, 0.4393055045847581,
      -0.8798496951854327,
    ],
  },
  urgentModel = {
    labels: ["not_urgent", "urgent"],
    mean: [
      2.9472641345923267, 2.354580316299952, -0.2283803283105103,
      0.8791312150296516, 1.1432283265728165, -4.4893943565154536e-5,
      -0.004567960720532575, -0.1642788345004503, 0.7293749579009886,
    ],
    scale: [
      4.962230636440443, 5.0498293887692824, 2.504816568160687,
      2.2422845001350136, 1.812050170147004, 0.028776412530193207,
      0.08659962638659444, 0.8238178075739057, 2.6131119526634485,
    ],
    w: [
      [
        3.3640828461544765, 1.5599525283172806, -0.817098959741354,
        0.07755197643173206, 1.1694568654300201, -1.8151164984011072,
        0.3919220181907473, -0.5746937725574023, 0.19442948762195006,
      ],
    ],
    b: [0.9161859651704474],
  };
function logits(m, d) {
  return m.w.map((w, j) =>
    w.reduce(
      (sum, c, i) =>
        sum + c * clamp((d[i] - m.mean[i]) / m.scale[i], -3.6, 3.6),
      m.b[j],
    ),
  );
}
