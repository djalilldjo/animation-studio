export const effects = {
  none: 'None (cut)',
  fade: 'Crossfade',
  left: 'Push left',
  right: 'Push right',
  up: 'Push up',
  wipe: 'Wipe right',
  zoom: 'Soft zoom',
  dip: 'Fade through black',
}

export function transitionLength(s) {
  if (!s.transition || s.transition.type === 'none') return 0
  return Math.min(s.transition.seconds, s.duration / 2)
}

export function ease(fraction) {
  const p = Math.max(0, Math.min(1, fraction))
  return p * p * (3 - 2 * p)
}

// Composite only the pictures. The new slide's voice and captions follow
// the existing lesson clock, independent of how far its entrance has moved.
export function composite(canvas, from, to, type, fraction) {
  const ctx = canvas.getContext('2d')
  const w = canvas.width,
    h = canvas.height
  const p = ease(fraction)
  ctx.save()
  ctx.resetTransform()
  if (type === 'left' || type === 'right' || type === 'up') {
    const dx = type === 'up' ? 0 : type === 'left' ? -w : w
    const dy = type === 'up' ? -h : 0
    const x = Math.round(dx * p),
      y = Math.round(dy * p)
    ctx.drawImage(from, x, y)
    ctx.drawImage(to, x - dx, y - dy)
  } else if (type === 'dip') {
    ctx.fillStyle = '#000'
    ctx.fillRect(0, 0, w, h)
    ctx.globalAlpha = Math.abs(2 * p - 1)
    ctx.drawImage(p < 0.5 ? from : to, 0, 0)
  } else {
    ctx.drawImage(from, 0, 0)
    if (type === 'wipe') {
      const width = Math.round(p * w)
      if (width) ctx.drawImage(to, 0, 0, width, h, 0, 0, width, h)
    } else {
      ctx.globalAlpha = p
      const scale = type === 'zoom' ? 1 + 0.09 * (1 - p) : 1
      ctx.drawImage(to, ((1 - scale) * w) / 2, ((1 - scale) * h) / 2, w * scale, h * scale)
    }
  }
  ctx.restore()
}
