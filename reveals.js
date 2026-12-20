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
// The opening artwork is part of the base image. Later fixed points keep
// their original indices so existing marks and speech anchors stay attached.
export function isFixed(s, i) {
  return i === 0 || !!s.fixedSteps?.includes(i)
}
export function timedSteps(s) {
  return parts(s)
    .map((_, i) => i)
    .filter((i) => !isFixed(s, i))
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
  const result = Array(n).fill(null)
  result[0] = 0
  let previous = 0
  for (const i of timedSteps(s)) {
    let next = s.duration
    for (let j = i + 1; j < n; j++)
      if (!isFixed(s, j) && Number.isFinite(s.marks?.[j])) {
        next = s.marks[j]
        break
      }
    const source = sentences.length >= n ? sentences : words
    const guess =
      source.length >= n ? source[Math.floor((i * source.length) / n)].start : (length * i) / n
    const anchor = anchors[i].time
    const at = s.marks?.[i] ?? (anchor > previous && anchor < length ? anchor : guess)
    result[i] = previous = Math.max(previous, Math.min(s.duration, next, at))
  }
  return result
}
export function shownStep(times, time) {
  return Math.max(
    0,
    times.findLastIndex((t) => t != null && t <= time),
  )
}
export function fade(times, i, time) {
  if (times[i] == null) return 1
  const span = Math.min(0.32, (times.slice(i + 1).find(Number.isFinite) ?? Infinity) - times[i])
  return time < times[i] ? 0 : span <= 0 ? 1 : Math.min(1, (time - times[i]) / span)
}

// Each stored patch is the rectangle before that step appeared. When an
// earlier patch overlaps a fixed item, put back only the item's changed
// pixels. This also works for lessons saved before fixed steps existed.
const foregrounds = new WeakMap()
function fixedForeground(image, tiles, frames, i) {
  const tile = tiles[i]
  if (foregrounds.has(tile)) return foregrounds.get(tile)
  const f = frames[i],
    w = tile.naturalWidth,
    h = tile.naturalHeight
  const layer = document.createElement('canvas')
  layer.width = w
  layer.height = h
  const ctx = layer.getContext('2d', { willReadFrequently: true })
  ctx.drawImage(tile, 0, 0)
  const before = ctx.getImageData(0, 0, w, h).data
  const draw = (picture, r) =>
    ctx.drawImage(
      picture,
      Math.round(((r.x - f.x) * w) / f.w),
      Math.round(((r.y - f.y) * h) / f.h),
      Math.round((r.w * w) / f.w),
      Math.round((r.h * h) / f.h),
    )
  draw(image, { x: 0, y: 0, w: 1, h: 1 })
  for (let j = frames.length - 1; j > i; j--) if (tiles[j]?.naturalWidth) draw(tiles[j], frames[j])
  const pixels = ctx.getImageData(0, 0, w, h)
  const after = pixels.data
  // Ignore small color differences from the JPEG and WebP encoders.
  for (let k = 0; k < after.length; k += 4) {
    if (
      Math.abs(after[k] - before[k]) +
        Math.abs(after[k + 1] - before[k + 1]) +
        Math.abs(after[k + 2] - before[k + 2]) <
      32
    )
      after[k + 3] = 0
  }
  ctx.putImageData(pixels, 0, 0)
  foregrounds.set(tile, layer)
  return layer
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
    const count = parts(s).length
    ctx.rect(x, y, w, (h * (step + progress)) / count)
    for (let i = step + 1; i < count; i++) {
      if (isFixed(s, i)) ctx.rect(x, y + (i * h) / count, w, h / count)
    }
    ctx.clip()
  }
  ctx.drawImage(slidePicture, x, y, w, h)
  for (let i = tiles.length - 1; i >= Math.max(1, step); i--) {
    const tile = tiles[i]
    if (isFixed(s, i) || !tile.naturalWidth) continue
    const f = frames[i]
    ctx.globalAlpha = i === step ? 1 - progress : 1
    ctx.drawImage(tile, x + f.x * w, y + f.y * h, f.w * w, f.h * h)
  }
  ctx.globalAlpha = 1
  if (s.fixedSteps?.length) {
    for (let i = step + 1; i < tiles.length; i++) {
      if (!isFixed(s, i) || !tiles[i]?.naturalWidth) continue
      const f = frames[i]
      for (let j = Math.max(1, step); j < i; j++) {
        if (isFixed(s, j) || (j === step && progress === 1)) continue
        const r = frames[j]
        if (r.x >= f.x + f.w || r.x + r.w <= f.x || r.y >= f.y + f.h || r.y + r.h <= f.y) continue
        ctx.drawImage(
          fixedForeground(slidePicture, tiles, frames, i),
          x + f.x * w,
          y + f.y * h,
          f.w * w,
          f.h * h,
        )
        break
      }
    }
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
