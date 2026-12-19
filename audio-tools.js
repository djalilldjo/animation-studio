// Use linear PCM so processing doesn't insert codec padding into slide timing.
export function wav(samples, rate) {
  const bytes = new ArrayBuffer(44 + 2 * samples.length),
    view = new DataView(bytes)
  function tag(offset, text) {
    for (let i = 0; i < text.length; i++) view.setUint8(offset + i, text.charCodeAt(i))
  }
  tag(0, 'RIFF')
  view.setUint32(4, bytes.byteLength - 8, true)
  tag(8, 'WAVEfmt ')
  view.setUint32(16, 16, true)
  view.setUint16(20, 1, true)
  view.setUint16(22, 1, true)
  view.setUint32(24, rate, true)
  view.setUint32(28, 2 * rate, true)
  view.setUint16(32, 2, true)
  view.setUint16(34, 16, true)
  tag(36, 'data')
  view.setUint32(40, bytes.byteLength - 44, true)
  for (let i = 0; i < samples.length; i++)
    view.setInt16(44 + 2 * i, Math.max(-32768, Math.min(32767, Math.round(samples[i] * 32768))), true)
  return new Blob([bytes], { type: 'audio/wav' })
}
async function mono(blob, rate) {
  const context = new OfflineAudioContext(1, 1, rate)
  const buffer = await context.decodeAudioData(await blob.arrayBuffer())
  const result = new Float32Array(buffer.length)
  for (let ch = 0; ch < buffer.numberOfChannels; ch++) {
    const channel = buffer.getChannelData(ch)
    for (let i = 0; i < channel.length; i++) result[i] += channel[i] / buffer.numberOfChannels
  }
  return result
}
export async function reduceNoise(blob) {
  const samples = await mono(blob, 48000)
  const worker = new Worker(new URL('./noise-bundle.js', import.meta.url), { type: 'module' })
  try {
    const result = await new Promise((resolve, reject) => {
      worker.onmessage = (e) =>
        e.data ? resolve(e.data) : reject(Error('Noise reduction unavailable.'))
      worker.onerror = () => reject(Error('Cannot load noise reduction. Check your connection.'))
      worker.postMessage(samples, [samples.buffer])
    })
    return wav(result, 48000)
  } finally {
    worker.terminate()
  }
}

// Downsample large files locally for speech recognition. Keep the playback
// copy unchanged and split near quiet sections below the Vercel upload cap.
export async function speechFiles(blob) {
  if (blob.size < 3900000 && /^audio\/(webm|wav|x-wav|mpe?g|mp3|mp4|m4a|flac)(;|$)/i.test(blob.type))
    return [{ file: blob, offset: 0 }]
  const rate = 16000
  const samples = await mono(blob, rate)
  const chunks = []
  for (let start = 0; start < samples.length;) {
    let end = samples.length
    if (end - start > 120 * rate) {
      let min = Infinity
      for (let i = start + 110 * rate; i < start + 120 * rate; i += 800) {
        let energy = 0
        for (let j = 0; j < 800; j++) energy += samples[i + j] ** 2
        if (energy < min) {
          min = energy
          end = i + 400
        }
      }
    }
    chunks.push({ offset: start / rate, file: wav(samples.subarray(start, end), rate) })
    start = end
  }
  return chunks
}
