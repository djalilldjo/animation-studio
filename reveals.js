import { schedule, wordTrack } from './story.js'

export function validateFrames(frames) {
  if (!Array.isArray(frames) || frames.length > 10) throw Error('Check PowerPoint reveal count.')
  return frames.map((f, i) => {
    if (typeof f?.label !== 'string' || f.label.length > 120)
      throw Error('Check PowerPoint reveal label.')
    const { label, x, y, w, h, patch } = f
    if (!i) return { label }
    if (
      ![x, y, w, h].every(Number.isFinite) ||
      x < 0 ||
      y < 0 ||
      w <= 0 ||
      h <= 0 ||
      x + w > 1.00001 ||
      y + h > 1.00001 ||
      typeof patch !== 'string' ||
      !/^data:image\/(?:png|webp);base64,[A-Za-z0-9+/]+=*$/.test(patch)
    )
      throw Error('Check the embedded PowerPoint reveal.')
    return { label, x, y, w, h, patch }
  })
}

export function parts(s) {
  const frames = s.powerpoint?.frames
  if (frames?.length) return frames
  return ['Top', 'Middle', 'Bottom'].map((label) => ({ label }))
}
export function enabled(s) {
  return !!s.powerpoint && (s.revealEnabled ?? !!s.powerpoint.frames?.length)
}
export function speechLength(s) {
  return Math.min(s.duration, s.audioDuration ?? s.duration)
}
// Prefer exact phrases, then distribute remaining cues among speech boundaries.
// Manual marks are absolute seconds and survive later script edits.
export function revealTimes(s) {
  const points = parts(s)
  const n = points.length
  const length = speechLength(s)
  const words = wordTrack({ ...s, duration: length }).filter((w) => w.start < length)
  const sentences = words.filter((w, i) => !i || /[.?!؟。…]\s*$/.test(words[i - 1].word))
  const anchors = schedule(
    { ...s, duration: length },
    points.map((p, i) => ({ phrase: s.anchors?.[i] || p.label })),
  )
  const result = [0]
  for (let i = 1; i < n; i++) {
    let next = s.duration
    for (let j = i + 1; j < n; j++)
      if (Number.isFinite(s.marks?.[j])) {
        next = s.marks[j]
        break
      }
    const source = sentences.length >= n ? sentences : words
    const guess =
      source.length >= n ? source[Math.floor((i * source.length) / n)].start : (length * i) / n
    const anchor = anchors[i].time
    const at = s.marks?.[i] ?? (anchor > result[i - 1] && anchor < length ? anchor : guess)
    result.push(Math.max(result[i - 1], Math.min(s.duration, next, at)))
  }
  return result
}
export function shownStep(times, time) {
  return Math.max(
    0,
    times.findLastIndex((t) => t <= time),
  )
}
export function fade(times, i, time) {
  const span = Math.min(0.32, (times[i + 1] ?? Infinity) - times[i])
  return time < times[i] ? 0 : span <= 0 ? 1 : Math.min(1, (time - times[i]) / span)
}

// Preview and MP4 export use the same slide coordinates and reveal masks.
export function paintPowerPoint(canvas, s, slidePicture, tiles, step, progress) {
  const ctx = canvas.getContext('2d')
  ctx.setTransform(1, 0, 0, 1, 0, 0)
  ctx.fillStyle = '#0b0d22'
  ctx.fillRect(0, 0, canvas.width, canvas.height)
  const scale = Math.min(
    canvas.width / slidePicture.naturalWidth,
    canvas.height / slidePicture.naturalHeight,
  )
  const w = slidePicture.naturalWidth * scale,
    h = slidePicture.naturalHeight * scale
  const x = (canvas.width - w) / 2,
    y = (canvas.height - h) / 2
  const frames = s.powerpoint.frames
  ctx.save()
  if (enabled(s) && !frames?.length) {
    ctx.beginPath()
    ctx.rect(x, y, w, (h * (step + progress)) / parts(s).length)
    ctx.clip()
  }
  ctx.drawImage(slidePicture, x, y, w, h)
  for (let i = tiles.length - 1; i >= Math.max(1, step); i--) {
    const tile = tiles[i]
    if (!tile.naturalWidth) continue
    const f = frames[i]
    ctx.globalAlpha = i === step ? 1 - progress : 1
    ctx.drawImage(tile, x + f.x * w, y + f.y * h, f.w * w, f.h * h)
  }
  ctx.restore()
}
export function audioHint(s) {
  const delta = s.duration - s.audioDuration
  const base = 'Audio ' + s.audioDuration.toFixed(1) + 's'
  if (Math.abs(delta) < 0.001) return base + ' · Duration matches recording.'
  return (
    base +
    ' · ' +
    Math.abs(delta).toFixed(1) +
    (delta > 0 ? 's of silence at the end.' : 's cut from playback. Original audio kept.')
  )
}
