// One worker per prompt. The page terminates this worker after decoding.
// The runtime uses MEMFS. No audio URL or persistent model cache is created.
self.onmessage = async ({ data: { wasm, weights, audio } }) => {
  let m, context;
  try {
    const compiled = await WebAssembly.compile(wasm);
    m = await createWhisperNodeModule({
      print: () => {},
      printErr: () => {},
      instantiateWasm: (imports, done) =>
        done(new WebAssembly.Instance(compiled, imports)),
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
    });
    if (!result.ok) throw Error();
    const text = result.result.trim();
    const uncertain = result.segments.some(
      (s) => s.noSpeechProb > 0.55 || s.avgLogprob < -0.95,
    );
    self.postMessage({ text, uncertain });
  } catch {
    self.postMessage({ failed: true });
  } finally {
    audio.fill(0);
    if (context?.ok) m.__wasm_free_whisper(context.id);
  }
};
