function finish(cancel = false, error = "") {
  let t = capture;
  if (!t) return;
  capture = null;
  clearTimeout(t.timer);
  if (t.stream)
    for (let track of t.stream.getTracks()) {
      track.onended = null;
      track.stop();
    }
  if (t.node?.port) {
    t.node.port.onmessage = null;
    t.node.port.close();
  }
  if (t.node) t.node.onaudioprocess = null;
  for (let n of [t.input, t.node, t.gain]) if (n) n.disconnect();
  if (t.ctx && t.ctx.state !== "closed") t.ctx.close().catch(() => {});
  if (t.window) t.window.fill(0);
  bars.forEach((b) => (b.style.height = "3px"));
  let cur = cancel ? null : describe(t.frames);
  t.frames.length = 0;

  if (
    cancel ||
    !cur ||
    cur.clip > 0.22 ||
    cur.sec < (t.calibrate ? 0.85 : 0.43)
  ) {
    t.samples.fill(0);
    render();
    if (!cancel)
      error =
        cur?.clip > 0.22
          ? "The sound clipped. Move back from the microphone and try again."
          : "No clear speech detected. Try a longer sentence in a quiet room.";
    if (error) notify(error);
    return;
  }
  if (t.calibrate) {
    ref = cur;
    t.samples.fill(0);
    taught.clear();
    last = null;
    $("blend").checked = true;
    render();
    txt(
      "sub",
      "Baseline ready. Record a prompt to combine words with your delivery.",
    );
    return;
  }
  const audio = resample(t.samples, t.size, t.ctx.sampleRate);
  t.samples.fill(0);
  transcribe(audio, cur);
}
function resample(x, n, rate) {
  // Average a short input interval for each sample at Whisper's 16 kHz.
  const scale = rate / 16000,
    y = new Float32Array(Math.floor(n / scale));
  let peak = 0;
  for (let i = 0; i < y.length; i++) {
    const a = Math.floor(i * scale),
      b = Math.floor((i + 1) * scale);
    for (let j = a; j < b; j++) y[i] += x[j];
    y[i] /= Math.max(1, b - a);
    peak = Math.max(peak, Math.abs(y[i]));
  }
  const gain = Math.min(30, 0.86 / (peak || 1));
  for (let i = 0; i < y.length; i++) y[i] *= gain;
  return y;
}
function consume(t, data) {
  if (capture !== t) {
    data.fill(0);
    return;
  }
  if (!t.calibrate) {
    let n = Math.min(t.samples.length - t.size, data.length);
    t.samples.set(data.subarray(0, n), t.size);
    t.size += n;
  }
  let win = t.window,
    step = win.length / 2;
  for (let i = 0; i < data.length; i++) {
    win[t.pos++] = data[i];
    if (t.pos < win.length) continue;
    let f = frame(win, t.ctx.sampleRate);
    t.frames.push(f);
    win.copyWithin(0, step);
    t.pos = step;
    let n = t.frames.length;
    if (f.hz > 0 && f.db > Math.max(-66, t.floor + 7)) {
      t.voiced++;
      t.latest = n;
    }
    if (!f.hz) t.floor = clamp(t.floor * 0.91 + f.db * 0.09, -80, -43);
    if (n % 3 === 0) {
      let level = clamp((f.db + 64) / 51);
      t.levels.shift();
      t.levels.push(level);
      bars.forEach(
        (b, i) => (b.style.height = 3 + 23 * t.levels[i] ** 1.5 + "px"),
      );
      document.body.style.setProperty("--loud", String(1 + 0.14 * level));
      txt("flag", "Recording  ·  " + (n / 50).toFixed(1) + " s");
      if (n === 249 && t.voiced < 5)
        txt("sub", "No clear speech yet. Check your microphone input.");
    }
    if (
      n >= 1250 ||
      ($("auto").checked && t.voiced >= 11 && n - t.latest >= 70)
    ) {
      finish();
      break;
    }
  }
  data.fill(0);
}

async function begin(calibrate = false) {
  if (capture || job) return;
  const t = (capture = {
    calibrate,
    frames: [],
    levels: Array(37).fill(0),
    voiced: 0,
    latest: 0,
    floor: -74,
    pos: 0,
    samples: new Float32Array(0),
    size: 0,
  });
  clearView();
  pendingUI(t);
  try {
    if (!navigator.mediaDevices?.getUserMedia || window.top !== window.self)
      throw new Error("openfile");
    try {
      t.ctx = new AudioContext({ sampleRate: 48000 });
    } catch {
      t.ctx = new AudioContext();
    }
    const ready = t.ctx.resume();
    let stream = await navigator.mediaDevices.getUserMedia({
      audio: {
        autoGainControl: false,
        echoCancellation: false,
        noiseSuppression: false,
        channelCount: 1,
      },
      video: false,
    });
    if (t !== capture) {
      stream.getTracks().forEach((a) => a.stop());
      return;
    }
    t.stream = stream;
    stream.getAudioTracks()[0].onended = () => {
      if (t === capture)
        finish(true, "Mic disconnected. Check your input and retry.");
    };
    await ready;
    if (t !== capture) return;
    if (!calibrate)
      t.samples = new Float32Array(Math.ceil(26 * t.ctx.sampleRate));
    t.input = t.ctx.createMediaStreamSource(stream);
    t.window = new Float32Array(2 * Math.round(t.ctx.sampleRate * 0.02));
    t.gain = t.ctx.createGain();
    t.gain.gain.value = 0;
    t.gain.connect(t.ctx.destination);
    if (t.ctx.audioWorklet) {
      const src =
        "class Recorder extends AudioWorkletProcessor{constructor(){super();this.buf=new Float32Array(1024);this.i=0}process(a){let d=a[0][0];if(d)for(let x of d){this.buf[this.i++]=x;if(this.i===1024){this.port.postMessage(this.buf,[this.buf.buffer]);this.buf=new Float32Array(1024);this.i=0}}return true}}registerProcessor('recorder',Recorder)";
      let url = "data:text/javascript;charset=utf-8," + encodeURIComponent(src);
      try {
        await t.ctx.audioWorklet.addModule(url);
        if (t !== capture) return;
        t.node = new AudioWorkletNode(t.ctx, "recorder");
        t.node.port.onmessage = (e) => consume(t, e.data);
      } catch {
        /* A local ScriptProcessor fallback supports older browsers. */
      }
    }
    if (t !== capture) return;
    if (!t.node) {
      t.node = t.ctx.createScriptProcessor(2048, 1, 1);
      t.node.onaudioprocess = (e) =>
        consume(t, e.inputBuffer.getChannelData(0));
    }
    t.input.connect(t.node);
    t.node.connect(t.gain);

    recordingUI(t);
    // Warm up the recognizer while the person speaks.
    if (!calibrate) prepare().catch(() => {});
    t.timer = setTimeout(() => {
      if (capture === t) finish();
    }, 25500);
  } catch (e) {
    if (capture === t)
      finish(
        true,
        e.message === "openfile"
          ? "Download the file and open it directly in desktop Chrome or Edge. You can also type a prompt."
          : e.name === "NotAllowedError"
            ? "Microphone blocked. Allow mic access in browser and system settings, or type instead."
            : e.name === "NotFoundError"
              ? "No microphone found. Connect one or type instead."
              : "Could not start the mic. Try opening the file directly in Chrome or Edge.",
      );
  }
}
function bytes(id) {
  const b64 = document.getElementById(id).textContent;
  if (Uint8Array.fromBase64) return Uint8Array.fromBase64(b64);
  const raw = atob(b64),
    buf = new Uint8Array(raw.length);
  for (let j = 0; j < buf.length; j++) buf[j] = raw.charCodeAt(j);
  return buf;
}
// Decode the embedded runtime and model once per page, not once per take.
// The model and compiled module hold no user data; audio still gets a fresh worker.
let runtime = null;
function prepare() {
  if (!runtime) {
    runtime = (async () => {
      const module = await WebAssembly.compile(bytes("binary"));
      const ready = {
        module,
        weights: bytes("weights"),
        url: URL.createObjectURL(
          new Blob([bytes("workerJS")], { type: "text/javascript" }),
        ),
      };
      // Release about 47 MB of base64 text now that it is decoded.
      for (const id of ["binary", "weights", "workerJS"]) $(id).textContent = "";
      return ready;
    })();
    runtime.catch(() => (runtime = null));
  }
  return runtime;
}
function endWorker() {
  if (!job) return;
  clearTimeout(job.timer);
  job.worker?.terminate();
  job = null;
}
function transcribe(audio, cur) {
  const j = (job = {});
  busyUI();
  function failed() {
    if (job !== j) return;
    endWorker();
    render();
    notify(
      "Offline transcription failed. Try a shorter take in desktop Chrome or Edge, or type your message. No audio was sent.",
    );
  }
  j.timer = setTimeout(failed, 90000);
  prepare()
    .then(({ module, weights, url }) => {
      if (job !== j) return audio.fill(0);
      const worker = (j.worker = new Worker(url, { type: "classic" }));
      worker.onerror = failed;
      worker.onmessage = ({ data }) => {
        if (job !== j) return;
        if (data.failed) return failed();
        endWorker();
        const text = tidyTranscript(data.text);
        if (!text || !/[a-z0-9]/i.test(text)) {
          render();
          notify(
            "No clear words were recognized. Record another take or type instead.",
          );
          return;
        }
        message(text, cur, "voice", data.uncertain, -1, data.heard);
      };
      // The weights are copied, not transferred, so the next take can reuse them.
      worker.postMessage({ audio, module, weights }, [audio.buffer]);
    })
    .catch(() => {
      if (audio.byteLength) audio.fill(0);
      failed();
    });
}
