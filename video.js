import { paint } from './animation.js'
import { timeline } from './story.js'
import { caption } from './lesson.js'
import { composite, transitionLength } from './transitions.js'
import { enabled, fade, paintPowerPoint, revealTimes, shownStep } from './reveals.js'

export const frameRate = 30
const sampleRate = 48000

// Round only absolute boundaries. Rounding every slide independently would
// accumulate sync errors across a deck of fractional recording durations.
export function videoPlan(slides) {
  let time = 0,
    endFrame = 0
  return slides.map((s, i) => {
    const start = time
    time += s.duration
    const firstFrame = endFrame
    endFrame = Math.ceil(time * frameRate - 1e-7)
    if (endFrame <= firstFrame)
      throw Error('Slide ' + (i + 1) + ' is too short to show at 30 fps. Increase its duration.')
    return {
      start,
      firstFrame,
      endFrame,
      samples: Math.round(time * sampleRate) - Math.round(start * sampleRate),
    }
  })
}

export function copyVoice(buffer, offset, length, channels) {
  for (let c = 0; c < channels.length; c++) {
    const output = channels[c]
    output.fill(0)
    if (!buffer || offset >= buffer.length) continue
    const input = buffer.getChannelData(Math.min(c, buffer.numberOfChannels - 1))
    output.set(input.subarray(offset, offset + length))
  }
}

function paintCaption(canvas, words) {
  if (!words.length) return
  const ctx = canvas.getContext('2d')
  ctx.save()
  const scale = canvas.width / 1200
  ctx.setTransform(scale, 0, 0, scale, 0, 0)
  ctx.font = '500 24px Inter, "Segoe UI", sans-serif'
  ctx.textBaseline = 'middle'
  const lines = []
  let row = [],
    width = 0
  const space = ctx.measureText(' ').width
  for (const word of words) {
    const w = Math.min(1030, ctx.measureText(word.text).width)
    if (row.length && width + space + w > 1030) {
      lines.push({ row, width })
      row = []
      width = 0
    }
    width += w + (row.length ? space : 0)
    row.push({ ...word, w })
  }
  lines.push({ row, width })
  const boxWidth = Math.max(...lines.map((l) => l.width)) + 48
  const height = lines.length * 35 + 24,
    top = 641 - height
  ctx.fillStyle = 'rgba(4,5,18,.84)'
  ctx.beginPath()
  ctx.roundRect(600 - boxWidth / 2, top, boxWidth, height, 13)
  ctx.fill()
  for (const [i, line] of lines.entries()) {
    const rtl = /^[^\p{L}]*[\p{Script=Arabic}\p{Script=Hebrew}]/u.test(
      line.row.map((w) => w.text).join(' '),
    )
    ctx.direction = rtl ? 'rtl' : 'ltr'
    ctx.textAlign = rtl ? 'right' : 'left'
    let x = 600 + ((rtl ? 1 : -1) * line.width) / 2
    for (const w of line.row) {
      ctx.fillStyle = w.active ? '#bdaaff' : '#fff'
      ctx.fillText(w.text, x, top + 30 + i * 35, Math.max(1, w.w))
      x += (rtl ? -1 : 1) * (w.w + space)
    }
  }
  ctx.restore()
}

async function image(src) {
  const img = new Image()
  img.src = src
  await img.decode()
  return img
}
export async function prepareVisual(s, index) {
  const track = timeline(s)
  const ppt = s.powerpoint
  const picture = ppt ? await image(ppt.image) : null
  const animated = enabled(s)
  const tiles = animated
    ? await Promise.all((ppt.frames || []).map((f) => (f.patch ? image(f.patch) : null)))
    : []
  const times = animated ? revealTimes(s) : [0]
  let previous, target
  return (canvas, time, words) => {
    if (ppt) {
      const step = shownStep(times, time)
      const progress = step ? fade(times, step, time) : 1
      const key = JSON.stringify([step, progress, words])
      if (target === canvas && previous === key) return false
      target = canvas
      previous = key
      paintPowerPoint(canvas, s, picture, tiles, step, progress)
    } else paint(canvas, s, index, time, track)
    return true
  }
}

// Rebuild the outgoing image without captions. Seeking into a transition
// produces the same picture as reaching it through continuous playback.
export function entrance(canvas, s, previous, before, draw) {
  const from = canvas.cloneNode(false),
    to = canvas.cloneNode(false)
  if (previous) before(from, Math.max(0, previous.duration - 1 / (2 * frameRate)))
  else {
    const ctx = from.getContext('2d')
    ctx.fillStyle = '#0b0d22'
    ctx.fillRect(0, 0, from.width, from.height)
  }
  const length = transitionLength(s)
  return (time) => {
    draw(to, time)
    composite(canvas, from, to, s.transition.type, time / length)
  }
}

async function decodeRecording(blob, index) {
  if (!blob) return null
  try {
    const decoder = new OfflineAudioContext(2, 1, sampleRate)
    return await decoder.decodeAudioData(await blob.arrayBuffer())
  } catch {
    throw Error(
      'Cannot decode the recording on slide ' + (index + 1) + '. Replace it with a playable audio file.',
    )
  }
}

export async function renderMovie(
  lesson,
  tracks,
  { height, withCaptions, signal, progress, fileHandle },
) {
  const {
    Output,
    BufferTarget,
    StreamTarget,
    Mp4OutputFormat,
    CanvasSource,
    AudioBufferSource,
    Quality,
    canEncodeVideo,
    canEncodeAudio,
  } = await import('./mp4-bundle.js')
  signal.throwIfAborted()
  const canvas = document.createElement('canvas')
  canvas.height = height
  canvas.width = (height * 16) / 9
  const quality = new Quality({ bitrate: height === 1080 ? 6500000 : 3500000 })
  if (!(await canEncodeVideo('avc', { width: canvas.width, height, quality })))
    throw Error(
      'H.264 encoding is unavailable. Try 720p or use a recent desktop Chrome or Edge browser.',
    )
  const audioOptions = { sampleRate, numberOfChannels: 2, quality: new Quality({ bitrate: 128000 }) }
  const sound = tracks.some(Boolean)
  const codec = sound && (await canEncodeAudio('aac', audioOptions)) ? 'aac' : 'opus'
  if (sound && codec === 'opus' && !(await canEncodeAudio(codec, audioOptions)))
    throw Error('Audio encoding is unavailable in this browser. Try desktop Chrome or Edge.')
  const plan = videoPlan(lesson.slides)
  const totalFrames = plan.at(-1).endFrame
  const video = new CanvasSource(canvas, { codec: 'avc', quality, keyFrameInterval: 2 })
  const audio = sound ? new AudioBufferSource({ codec, quality: audioOptions.quality }) : null
  // Stream long lessons to a temporary browser-managed file where possible.
  // Only commit the destination after both tracks have finished successfully.
  let file = null,
    output
  try {
    if (fileHandle) file = await fileHandle.createWritable()
    const target = file
      ? new StreamTarget(new WritableStream({ write: (chunk) => file.write(chunk) }), { chunked: true })
      : new BufferTarget()
    output = new Output({
      format: new Mp4OutputFormat({ fastStart: file ? false : 'in-memory' }),
      target,
    })
    output.addVideoTrack(video, { frameRate })
    if (audio) output.addAudioTrack(audio)
    await output.start()
    let lastUpdate = 0,
      before
    for (const [i, s] of lesson.slides.entries()) {
      signal.throwIfAborted()
      const { start, firstFrame, endFrame, samples } = plan[i]
      progress(i, firstFrame / totalFrames)
      const draw = await prepareVisual(s, i)
      const length = transitionLength(s)
      let blend = length ? entrance(canvas, s, lesson.slides[i - 1], before, draw) : null
      before = null
      const recording = await decodeRecording(tracks[i], i)
      let offset = 0
      for (let f = firstFrame; f < endFrame; f++) {
        signal.throwIfAborted()
        const t = Math.max(0, f / frameRate - start)
        if (audio) {
          // Fill up to half a second at a time. Pad short tracks with silence
          // and stop precisely at the slide boundary for trimmed recordings.
          while (offset < samples && (offset <= Math.round(t * sampleRate) || f === endFrame - 1)) {
            const length = Math.min(sampleRate / 2, samples - offset)
            const block = new AudioBuffer({ numberOfChannels: 2, length, sampleRate })
            copyVoice(recording, offset, length, [block.getChannelData(0), block.getChannelData(1)])
            await audio.add(block)
            offset += length
          }
        }
        const words = withCaptions ? caption(s, t) : []
        if (t < length) {
          blend(t)
          paintCaption(canvas, words)
        } else {
          blend = null
          if (draw(canvas, t, words)) paintCaption(canvas, words)
        }
        await video.add(f / frameRate, 1 / frameRate, {
          keyFrame: f === firstFrame || f % (frameRate * 2) === 0,
        })
        if (performance.now() - lastUpdate > 120) {
          progress(i, (f + 1) / totalFrames)
          await new Promise((resolve) => setTimeout(resolve, 0))
          lastUpdate = performance.now()
        }
      }
      if (lesson.slides[i + 1]?.transition) before = draw
    }
    signal.throwIfAborted()
    progress(plan.length - 1, 1, true)
    await output.finalize()
    signal.throwIfAborted()
    if (file) {
      await file.close()
      file = null
      return null
    }
    return new Blob([target.buffer], { type: 'video/mp4' })
  } finally {
    if (output?.state === 'started') await output.cancel().catch(() => {})
    if (file) await file.abort().catch(() => {})
    canvas.width = canvas.height = 1
  }
}
