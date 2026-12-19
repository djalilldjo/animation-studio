// Scenes are data only. All slide text is painted as text, including model output.
const colors = ['#ad89ff', '#4ceadf', '#ffb66e', '#6aabff', '#f984ba', '#e6ecff']
const clamp = (n) => Math.max(0, Math.min(n, 1))
const chartTypes = ['vectors', 'bars', 'network', 'steps', 'flow']
export function cleanScene(a) {
  if (
    !a ||
    !chartTypes.includes(a.kind) ||
    !Array.isArray(a.items) ||
    !a.items.length ||
    a.items.some((x) => typeof x !== 'string')
  )
    throw Error('An animation needs a supported type and text labels.')
  const scene = {
    kind: a.kind,
    items: a.items.slice(0, 6).map((x) => x.slice(0, 90)),
    illustrative: !!a.illustrative,
  }
  if (a.kind === 'vectors') {
    const vectors = a.vectors ?? [
      [3, 4],
      [4, 3],
    ]
    if (
      !Array.isArray(vectors) ||
      !vectors.length ||
      vectors.some((v) => !Array.isArray(v) || v.length !== 2 || !v.every(Number.isFinite))
    )
      throw Error('Vectors need pairs of numbers.')
    scene.vectors = vectors.slice(0, 6)
  }
  if (a.kind === 'network')
    scene.items = Array.from({ length: 3 }, (_, i) => scene.items[i] ?? 'Layer ' + (i + 1))
  if (a.kind === 'vectors') scene.items = scene.vectors.map((_, i) => scene.items[i] ?? 'V' + (i + 1))
  if (a.kind === 'bars') {
    if (
      !Array.isArray(a.values) ||
      a.values.length !== a.items.length ||
      a.values.some((x) => !Number.isFinite(x) || x < 0)
    )
      throw Error('Provide a nonnegative value for each bar.')
    scene.values = a.values.slice(0, 6)
  }
  return scene
}
export function infer(s, kind) {
  const text = [s.title, s.narration, s.code].join(' ').toLowerCase()
  if (!kind)
    kind = /rank|scores/.test(text)
      ? 'steps'
      : /cosine|vector|embedding/.test(text)
        ? 'vectors'
        : /neural|layer|relu|backprop/.test(text)
          ? 'network'
          : /retriev|rag|tool/.test(text)
            ? 'flow'
            : 'steps'
  const scenes = {
    vectors: {
      items: ['Q / A', 'B', 'C'],
      vectors: [
        [3, 4],
        [4, 3],
        [-4, 3],
      ],
    },
    bars: { items: ['A', 'B', 'C'], values: [1, 0.96, 0] },
    network: { items: ['Input', 'Hidden', 'Output'] },
    flow: { items: ['Query', 'Retrieve', 'Context', 'Answer'] },
    steps: {
      items: /rank|scores/.test(text)
        ? ['Calculate scores', 'Sort descending', 'Retrieve top results']
        : (s.narration || s.code || s.title || 'Step 1')
            .trim()
            .split(/\n|(?<=[.!?])\s+/)
            .filter(Boolean)
            .slice(0, 5),
    },
  }
  return cleanScene({ kind, ...scenes[kind], illustrative: true })
}
const font = 'Inter, "Segoe UI", sans-serif'
function type(c, text, x, y, size, weight = 500, color = 'white', align = 'left', maxWidth = 1100) {
  c.font = weight + ' ' + size + 'px ' + font
  c.textAlign = align
  c.fillStyle = color
  c.fillText(text, x, y, maxWidth)
}
function path(c, x, y, X, Y, color, width = 1) {
  c.beginPath()
  c.moveTo(x, y)
  c.lineTo(X, Y)
  c.strokeStyle = color
  c.lineWidth = width
  c.stroke()
}
function dot(c, x, y, r, color) {
  c.fillStyle = color
  c.beginPath()
  c.arc(x, y, r, 0, Math.PI * 2)
  c.fill()
}
function rect(c, x, y, w, h, r, fill, stroke) {
  c.beginPath()
  c.roundRect(x, y, w, h, r)
  c.fillStyle = fill
  c.fill()
  if (stroke) {
    c.lineWidth = 1.5
    c.strokeStyle = stroke
    c.stroke()
  }
}
function glow(c, x, y, r, color) {
  let g = c.createRadialGradient(x, y, 0, x, y, r)
  g.addColorStop(0, color)
  g.addColorStop(1, color.slice(0, 7) + '00')
  c.fillStyle = g
  c.fillRect(x - r, y - r, 2 * r, 2 * r)
}
// Cache the perspective grid and the ambient point cloud across frames and thumbnails.
const backdrops = new Map()
function background(vectors) {
  if (backdrops.has(vectors)) return backdrops.get(vectors)
  const bg = document.createElement('canvas')
  bg.width = 1920
  bg.height = 1080
  const c = bg.getContext('2d')
  c.scale(1.6, 1.6)
  c.fillStyle = '#0c0e24'
  c.fillRect(0, 0, 1200, 675)
  glow(c, 590, 30, 820, '#32206999')
  glow(c, 1150, 490, 560, '#17367977')
  glow(c, 0, 670, 480, '#301b7799')
  if (vectors) {
    glow(c, 780, 395, 460, '#5530bd90')
    c.save()
    c.beginPath()
    c.rect(0, 235, 1200, 440)
    c.clip()
    for (let i = -20; i <= 20; i++) path(c, 787 + i * 33, 235, 787 + i * 124, 675, '#919cfa35', 1.2)
    for (let y = 238; y < 700; y += 12 + (y - 238) * 0.127) path(c, 0, y, 1200, y, '#919cfa35', 1.2)
    const fade = c.createLinearGradient(0, 230, 0, 665)
    fade.addColorStop(0, '#15123400')
    fade.addColorStop(0.52, '#18133400')
    fade.addColorStop(1, '#0c0d24cd')
    c.fillStyle = fade
    c.fillRect(0, 234, 1200, 460)
    c.restore()
  }
  let seed = 295
  const random = () => (seed = Math.imul(seed, 16807) >>> 0) / 4294967296
  for (let i = 0; i < 950; i++) {
    const x = random() * 1200,
      y = random() * 675
    const r = random() ** 5 * 1.8 + 0.4
    if (r > 2) glow(c, x, y, 8, '#8e98ff66')
    dot(c, x, y, r, '#bbc1ff66')
  }
  // A ribbon of samples winding through the embedding space.
  if (vectors)
    for (let j = 0; j < 37; j++) {
      const f = j / 36
      for (let i = 0; i < 198; i++) {
        const x = 260 + i * 5.1
        const y =
          365 +
          70 * Math.sin(x * 0.007 + f * 1.9) +
          42 * Math.sin(x * 0.012 + f * 2) +
          85 * f -
          0.13 * (x - 690)
        c.globalAlpha = (0.12 + random() * 0.56) * clamp(i / 38)
        dot(c, x, y, random() * 1.35 + 0.5, x < 920 ? '#a689ff' : '#54cdfc')
      }
    }
  c.globalAlpha = 1
  const shade = c.createLinearGradient(0, 0, 600, 0)
  shade.addColorStop(0, '#10102af5')
  shade.addColorStop(0.6, '#10102ac7')
  shade.addColorStop(1, '#12133300')
  c.fillStyle = shade
  c.fillRect(0, 0, 600, 675)
  backdrops.set(vectors, bg)
  return bg
}
function wrap(c, text, width, maxLines) {
  const lines = []
  let line = ''
  for (const word of text.split(/\s+/)) {
    if (line && c.measureText(line + ' ' + word).width > width) {
      lines.push(line)
      line = ''
    }
    line += (line ? ' ' : '') + word
  }
  lines.push(line)
  if (lines.length > maxLines) lines[maxLines - 1] += '…'
  return lines.slice(0, maxLines)
}
function heading(c, s, index, cover) {
  const y = cover ? 190 : 82
  path(c, 66, y - 8, 112, y - 8, '#a68aff', 4)
  type(c, 'SLIDE  ' + String(index + 1).padStart(2, '0'), 130, y, 22, 650, '#b9a6ff')
  const title = s.title || 'Untitled slide'
  if (cover) {
    let size = title.length > 26 ? 58 : 76
    c.font = '720 ' + size + 'px ' + font
    const lines = wrap(c, title, 430, 4)
    lines.forEach((line, i) =>
      type(
        c,
        line,
        62,
        265 + size * (i * 1.09 + (2 - lines.length) * 0.12),
        size,
        720,
        i ? '#b49aff' : '#ffffff',
        'left',
        440,
      ),
    )
  } else type(c, title, 63, 155, 53, 680, 'white', 'left', 1080)
}
function vectors(c, a, p) {
  const ox = 787
  // Fit negative components into the stage while retaining a common scale.
  const base = 4 / Math.max(1, ...a.vectors.flat().map(Math.abs))
  const projected = a.vectors.map(([x, y]) => (9 * x - 72 * y) * base)
  const low = Math.min(0, ...projected),
    high = Math.max(0, ...projected)
  const fit = Math.min(1, 400 / (high - low || 1))
  const scale = base * fit,
    oy = Math.min(433, 504 - high * fit)
  path(c, 498, oy - 45, 1190, oy + 63, '#b7bcff72', 2)
  path(c, ox, 548, ox, 57, '#b7bcff72', 2)
  path(c, 580, oy + 122, 1070, oy - 167, '#b7bcff72', 2)
  const boxes = []
  a.vectors.forEach(([vx, vy], i) => {
    const color = colors[i],
      dx = vx * scale * 58,
      dy = vx * scale * 9 - vy * scale * 72
    const x = ox + dx,
      y = oy + dy
    const progress = p === 0 ? 1 : clamp((p * 1.9 - i * 0.23) * 2.5)
    c.save()
    c.globalAlpha = 0.28 + 0.72 * progress
    c.setLineDash([6, 7])
    path(c, x, y, x, oy + vx * scale * 9, color + '80', 2)
    c.setLineDash([])
    dot(c, x, oy + vx * scale * 9, 4, color)
    glow(c, x, y, 104, color + '40')
    const angle = Math.atan2(dy, dx),
      len = Math.hypot(dx, dy)
    c.save()
    c.translate(ox, oy)
    c.rotate(angle)
    c.shadowColor = color
    c.shadowBlur = 18
    path(c, 0, 0, Math.max(0, len - 20), 0, color, 7)
    if (progress < 1) path(c, 0, 0, (len - 20) * progress, 0, 'white', 6)
    path(c, 0, 0, Math.max(0, len - 20), 0, '#ffffff90', 2)
    c.fillStyle = color
    c.beginPath()
    c.moveTo(len, 0)
    c.lineTo(len - 30, 13)
    c.lineTo(len - 24, 0)
    c.lineTo(len - 30, -13)
    c.fill()
    const pulse = (p * 2 + i * 0.32) % 1
    if (p > 0 && len > 35) {
      glow(c, pulse * (len - 28), 0, 26, color)
      dot(c, pulse * (len - 28), 0, 4, '#ffffff')
    }
    c.restore()
    c.restore()
    const label = (a.items[i] || 'V' + (i + 1)) + '  (' + vx + ', ' + vy + ')'
    c.font = '600 23px ' + font
    const w = Math.min(210, c.measureText(label).width + 34)
    const left = Math.max(474, Math.min(1180 - w, x - w / 2 + (i === 1 ? 42 : 0)))
    let top = Math.max(22, Math.min(491, y - 64))
    for (
      let j = 0;
      j < 9 &&
      boxes.some((b) => Math.abs(b.top - top) < 52 && left < b.left + b.w + 4 && left + w + 4 > b.left);
      j++
    )
      top = top > 438 ? 30 : top + 53
    boxes.push({ left, top, w, label, color })
  })
  boxes.forEach(({ left, top, w, label, color }) => {
    rect(c, left, top, w, 46, 12, '#13152ef5', color + 'ba')
    type(c, label, left + w / 2, top + 31, 23, 600, color, 'center', w - 20)
  })
  glow(c, ox, oy, 46, '#ab88ff')
  dot(c, ox, oy, 12, 'white')
  dot(c, ox, oy, 7, '#9265ff')
  const [q, d] = a.vectors
  if (d && p > 0.75) {
    const den = Math.hypot(...q) * Math.hypot(...d)
    if (den)
      type(
        c,
        'cos θ = ' + ((q[0] * d[0] + q[1] * d[1]) / den).toFixed(3),
        ox,
        526,
        23,
        600,
        'white',
        'center',
      )
  }
}
function plot(c, a, p) {
  const n = a.items.length,
    active = Math.min(n - 1, Math.floor(n * p))
  if (a.kind === 'network') {
    const layers = [2, 3, 1].map((count, i) =>
      Array.from({ length: count }, (_, j) => [102 + i * 220, 174 + (j - (count - 1) / 2) * 104]),
    )
    layers.forEach((layer, i) => {
      if (i)
        layers[i - 1].forEach((u) =>
          layer.forEach((v) => path(c, ...u, ...v, i <= active ? colors[1] : '#7774c2', 3)),
        )
    })
    layers.forEach((layer, i) => {
      layer.forEach(([x, y]) => {
        glow(c, x, y, 64, colors[i] + '60')
        dot(c, x, y, 28, colors[i])
        dot(c, x, y, 21, '#292453')
      })
      type(c, a.items[i] || 'Layer', layer[0][0], 377, 26, 580, colors[i], 'center', 195)
    })
  } else if (a.kind === 'bars') {
    const max = Math.max(...a.values, 1)
    a.values.forEach((v, i) => {
      const w = 570 / n,
        x = 36 + w * i + w / 2,
        h = 240 * (v / max) * (0.65 + 0.35 * clamp(p * n - i))
      const gr = c.createLinearGradient(0, 320 - h, 0, 335)
      gr.addColorStop(0, colors[i])
      gr.addColorStop(1, colors[i] + '45')
      rect(c, x - w * 0.31, 320 - h, w * 0.62, h + 6, 7, gr)
      type(c, String(v), x, 302 - h, 27, 650, colors[i], 'center', w - 5)
      type(c, a.items[i], x, 366, 26, 520, 'white', 'center', w - 5)
    })
  } else {
    const vertical = a.kind === 'steps' || n > 4
    a.items.forEach((item, i) => {
      const h = vertical ? 370 / n - 12 : 135,
        w = vertical ? 560 : 640 / n - 20,
        x = vertical ? 40 : 10 + (i * 640) / n,
        y = vertical ? 10 + (370 / n) * i : 120
      const color = colors[i]
      if (i)
        path(
          c,
          vertical ? 320 : x - 20,
          vertical ? y - 12 : y + h / 2,
          vertical ? 320 : x,
          vertical ? y : y + h / 2,
          '#ac9bff',
          3,
        )
      rect(c, x, y, w, h, 14, i === active ? '#403174' : '#1b1d3f', color)
      c.font = '540 23px ' + font
      const lines = wrap(c, item, w - 20, Math.max(1, Math.floor(h / 26)))
      lines.forEach((line, j) =>
        type(
          c,
          line,
          x + w / 2,
          y + h / 2 + 8 + (j - (lines.length - 1) / 2) * 26,
          23,
          540,
          'white',
          'center',
          w - 24,
        ),
      )
    })
  }
}
function code(c, s, time, width) {
  const lines = (s.code || s.text || '').split('\n')
  const line =
    s.cues?.filter((cue) => cue.time <= time).at(-1)?.line ||
    Math.min(lines.length, Math.floor((time / s.duration) * lines.length) + 1)
  const start = Math.max(0, Math.min(line - 4, lines.length - 7))
  rect(c, 66, 199, width, 335, 18, '#0a0d22da', '#49456c')
  const size = width < 650 ? 22 : 27
  lines.slice(start, start + 7).forEach((l, i) => {
    const y = 242 + i * 44,
      number = start + i + 1
    if (number === line) {
      rect(c, 67, y - 32, width - 2, 43, 4, '#35285e')
      path(c, 69, y - 32, 69, y + 11, '#ab8bff', 5)
    }
    type(c, number, 105, y, 22, 500, '#978fae', 'right')
    c.save()
    c.textAlign = 'left'
    c.font = size + 'px Consolas,monospace'
    c.translate(130, y)
    c.scale(Math.min(1, (width - 78) / Math.max(1, c.measureText(l).width)), 1)
    let x = 0
    for (const token of l.split(/(#.*|\b(?:import|from|as|for|in|def|print|return)\b|\b\d+\.?\d*\b)/)) {
      c.fillStyle = token.startsWith('#')
        ? '#64dabd'
        : /^\d/.test(token)
          ? '#ffc581'
          : /^(import|from|as|for|in|def|print|return)$/.test(token)
            ? '#c39aff'
            : '#eef0ff'
      c.fillText(token, x, 0)
      x += c.measureText(token).width
    }
    c.restore()
  })
}
export function paint(canvas, s, index, time = 0) {
  const c = canvas.getContext('2d')
  c.setTransform(canvas.width / 1200, 0, 0, canvas.height / 675, 0, 0)
  const a = s.animation,
    p = clamp(time / s.duration),
    v = a?.kind === 'vectors',
    hasCode = !!(s.code || s.text)
  c.drawImage(background(v), 0, 0, 1200, 675)
  heading(c, s, index, v && !hasCode)
  if (hasCode) code(c, s, time, a ? 535 : 1068)
  if (v) {
    c.save()
    if (hasCode) {
      c.translate(260, 152)
      c.scale(0.76, 0.69)
    }
    vectors(c, a, p)
    c.restore()
  } else if (a) {
    c.save()
    c.translate(hasCode ? 605 : 265, 178)
    c.scale(hasCode ? 0.86 : 1.05, 0.95)
    plot(c, a, p)
    c.restore()
  } else if (!hasCode) {
    c.font = '450 36px ' + font
    wrap(c, s.narration, 1020, 5).forEach((l, i) => type(c, l, 67, 245 + i * 54, 36, 450, '#c7bfff'))
  }
  if (a?.illustrative) type(c, 'Illustrative example', 1130, 58, 19, 500, '#c4bfdc', 'right')
  canvas.setAttribute(
    'aria-label',
    [s.title, ...(a?.items || []), s.code || s.text].filter(Boolean).join(' · '),
  )
}
