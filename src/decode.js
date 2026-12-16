// One worker per prompt. The page terminates this worker after decoding.
// The runtime uses MEMFS. No audio URL or persistent model cache is created.
// The page compiles the WebAssembly module once and sends it with each take.
self.onmessage = async ({ data: { module, weights, audio } }) => {
  let m, context;
  try {
    m = await createWhisperNodeModule({
      print: () => {},
      printErr: () => {},
      instantiateWasm: (imports, done) =>
        done(new WebAssembly.Instance(module, imports)),
    });
    m.FS.writeFile("/tiny.bin", weights);
    context = await m.__wasm_init_whisper("/tiny.bin", false, false, "", -1);
    m.FS.unlink("/tiny.bin");
    if (!context.ok) throw Error();
    const result = await m.__wasm_transcribe(context.id, audio, {
      language: "en",
      maxThreads: 1,
      temperature: 0,
      temperatureInc: 0,
      bestOf: 1,
      beamSize: 1,
      maxContext: 0,
      audioCtx: Math.min(
        1500,
        Math.max(320, Math.ceil((audio.length / 320 + 88) / 32) * 32),
      ),
      singleSegment: true,
      suppressBlank: true,
      suppressNst: true,
      includeTokens: true,
    });
    if (!result.ok) throw Error();
    const text = result.result.trim();
    const uncertain = result.segments.some(
      (s) => s.noSpeechProb > 0.55 || s.avgLogprob < -0.95,
    );
    // Whisper pieces: a leading space starts a new word. A word is as sure as its
    // least confident letter piece; punctuation pieces do not count.
    const heard = [];
    for (const s of result.segments)
      for (const t of s.tokens || []) {
        if (!heard.length || /^\s/.test(t.text)) heard.push({ text: "", p: 1 });
        heard.at(-1).text += t.text;
        if (/[\p{L}\p{N}]/u.test(t.text)) heard.at(-1).p = Math.min(heard.at(-1).p, t.p);
      }
    self.postMessage({ text, uncertain, heard });
  } catch {
    self.postMessage({ failed: true });
  } finally {
    audio.fill(0);
    if (context?.ok) m.__wasm_free_whisper(context.id);
  }
};
