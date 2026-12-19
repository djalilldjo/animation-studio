// Loaded only on .pptx import. Keep PowerPoint data and rendering local.
import { parseZip, buildPresentation, renderSlide, buildTextIndex } from '@aiden0z/pptx-renderer/browser'
import { toCanvas } from 'html-to-image'

// Order teaching points by reading position. Leave backgrounds, large decorative
// shapes and master furniture visible. Paragraphs in a single box get separate cues.
function teachingPoints(root, deck) {
  const origin = root.getBoundingClientRect()
  const points = []
  function add(node, label) {
    const box = node.getBoundingClientRect()
    if (!box.width && !box.height) return
    points.push({
      node,
      label: label.trim().replace(/\s+/g, ' ').slice(0, 110),
      x: box.left - origin.left,
      y: box.top - origin.top,
    })
  }
  for (const node of root.children) {
    const text = node.textContent.trim()
    const paragraphs = Array.from(node.querySelectorAll('div')).filter(
      (d) => d.parentElement.style.flexDirection === 'column' && d.textContent.trim(),
    )
    if (paragraphs.length > 1 && !node.querySelector('table,canvas,img')) {
      for (const p of paragraphs) add(p, p.textContent)
    } else if (text) add(node, text)
    else {
      const { width, height } = node.getBoundingClientRect()
      if (width * height > deck.width * deck.height * 0.85 || Math.max(width, height) < 16) continue
      if (node.querySelector('img,canvas,svg') || node.matches('img,canvas,svg'))
        add(node, node.querySelector('img') ? 'Picture' : 'Diagram')
    }
  }
  points.sort((a, b) => Math.round(a.y / 20) - Math.round(b.y / 20) || a.x - b.x)
  // Bound the number of snapshots for dense decks. Keep the opening title alone.
  const groups = []
  for (const [i, p] of points.entries()) {
    const group =
      i === 0 ? 0 : 1 + Math.floor(((i - 1) * Math.min(9, points.length - 1)) / (points.length - 1))
    ;(groups[group] ??= []).push(p)
  }
  return groups
}

// A patch contains just the pixels needed to undo one reveal. Replaying them
// backwards from the full slide preserves transparency, overlaps and artwork.
function difference(before, after) {
  const { width: w, height: h } = before
  const pixels = (c) => new Uint32Array(c.getContext('2d').getImageData(0, 0, w, h).data.buffer)
  const a = pixels(before),
    b = pixels(after)
  let left = w,
    top = h,
    right = -1,
    bottom = -1
  for (let y = 0; y < h; y++)
    for (let x = 0; x < w; x++) {
      const i = y * w + x
      if (a[i] === b[i]) continue
      left = Math.min(left, x)
      right = Math.max(right, x)
      top = Math.min(top, y)
      bottom = y
    }
  if (right < 0) return null
  // Cover JPEG compression fringes around the original text and shape edges.
  left = Math.max(0, left - 10)
  top = Math.max(0, top - 10)
  right = Math.min(w - 1, right + 10)
  bottom = Math.min(h - 1, bottom + 10)
  const tile = document.createElement('canvas')
  tile.width = right - left + 1
  tile.height = bottom - top + 1
  tile.getContext('2d').drawImage(before, -left, -top)
  return {
    x: left / w,
    y: top / h,
    w: tile.width / w,
    h: tile.height / h,
    patch: tile.toDataURL('image/webp', 0.94),
  }
}

async function snapshot(deck, slide, host) {
  const handle = renderSlide(deck, slide, { externalMedia: 'block', onNavigate: () => {} })
  try {
    host.replaceChildren(handle.element)
    await handle.ready
    await Promise.allSettled(Array.from(handle.element.querySelectorAll('img'), (i) => i.decode()))
    const ratio = Math.min(1600 / deck.width, 1200 / deck.height)
    const capture = async () => {
      const canvas = await toCanvas(handle.element, {
        pixelRatio: ratio,
        skipFonts: true,
        width: deck.width,
        height: deck.height,
        filter: (node) => !['VIDEO', 'AUDIO', 'IFRAME'].includes(node.tagName),
      })
      const c = canvas.getContext('2d')
      c.globalCompositeOperation = 'destination-over'
      c.fillStyle = 'white'
      c.fillRect(0, 0, canvas.width, canvas.height)
      return canvas
    }
    let full = await capture()
    const image = full.toDataURL('image/jpeg', 0.9)
    const groups = teachingPoints(handle.element, deck)
    const frames = []
    const name = (group) =>
      group
        .map((p) => p.label)
        .join(' · ')
        .slice(0, 120)
    for (let i = groups.length - 1; i > 0; i--) {
      for (const point of groups[i]) point.node.style.opacity = '0'
      const earlier = await capture()
      const change = difference(earlier, full)
      if (change) frames.unshift({ label: name(groups[i]), ...change })
      full = earlier
    }
    if (frames.length) frames.unshift({ label: name(groups[0]) })
    return { image, frames }
  } finally {
    handle.dispose()
    host.replaceChildren()
  }
}
export async function readPowerPoint(file, progress) {
  if (file.size > 64 * 1024 * 1024) throw Error('Split this presentation into files under 64 MB.')
  let deck
  try {
    const files = await parseZip(await file.arrayBuffer(), {
      maxEntries: 5000,
      maxTotalUncompressedBytes: 256 * 1024 * 1024,
      maxEntryUncompressedBytes: 64 * 1024 * 1024,
    })
    deck = buildPresentation(files)
  } catch {
    throw Error('Cannot read this PowerPoint. Save an unencrypted .pptx file and try again.')
  }
  if (!deck.slides.length || !(deck.width > 0 && deck.height > 0))
    throw Error('This presentation has no readable slides.')
  if (deck.slides.length > 150) throw Error('Split the presentation into decks of up to 150 slides.')
  const text = buildTextIndex(deck)
  const host = document.createElement('div')
  host.inert = true
  host.style.cssText =
    'position:fixed;top:0;left:-100000px;pointer-events:none;font:normal 16px Arial;color:black;'
  document.body.append(host)
  const slides = []
  try {
    for (const [i, page] of deck.slides.entries()) {
      progress(i + 1, deck.slides.length)
      const lines = text
        .filter((t) => t.slideIndex === page.index)
        .map((t) => t.text.trim())
        .filter(Boolean)
      const title = lines[0]?.split('\n')[0].slice(0, 90) || 'Slide ' + (i + 1)
      const { image, frames } = await snapshot(deck, page, host)
      if (!image.startsWith('data:image/jpeg;base64,'))
        throw Error('Cannot preview slide ' + (i + 1) + '.')
      slides.push({
        title,
        type: 'powerpoint',
        duration: 10,
        narration: '',
        powerpoint: { id: crypto.randomUUID(), image, frames, content: lines.join('\n') },
      })
    }
    return { title: file.name.replace(/\.pptx$/i, ''), slides }
  } finally {
    host.remove()
  }
}
