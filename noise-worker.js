import { Rnnoise } from '@shiguredo/rnnoise-wasm'

// One isolated state per clip. Flush this build's two-frame analysis delay
// and blend a little dry speech back in to protect quiet consonants.
self.onmessage = async ({ data: samples }) => {
  let state
  try {
    const engine = await Rnnoise.load()
    state = engine.createDenoiseState()
    const size = engine.frameSize,
      frame = new Float32Array(size)
    const latency = 2 * size
    for (let start = 0; start < samples.length + latency; start += size) {
      for (let j = 0; j < size; j++) frame[j] = (samples[start + j] || 0) * 32768
      state.processFrame(frame)
      if (start < latency) continue
      for (let j = 0; j < size && start - latency + j < samples.length; j++) {
        const i = start - latency + j
        samples[i] = (0.88 * frame[j]) / 32768 + 0.12 * samples[i]
      }
    }
    self.postMessage(samples, [samples.buffer])
  } catch {
    self.postMessage(null)
  } finally {
    state?.destroy()
  }
}
