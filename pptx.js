// Loaded only on .pptx import. Keep PowerPoint data and rendering local.
import { parseZip, buildPresentation, renderSlide, buildTextIndex } from '@aiden0z/pptx-renderer/browser'
import { toCanvas } from 'html-to-image'

async function snapshot(deck, slide, host) {
  const handle = renderSlide(deck, slide, { externalMedia: 'block', onNavigate: () => {} })
  try {
    host.replaceChildren(handle.element)
    await handle.ready
    await Promise.allSettled(Array.from(handle.element.querySelectorAll('img'), (i) => i.decode()))
    const ratio = Math.min(1600 / deck.width, 1200 / deck.height)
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
    return canvas.toDataURL('image/jpeg', 0.9)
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
      const image = await snapshot(deck, page, host)
      if (!image.startsWith('data:image/jpeg;base64,'))
        throw Error('Cannot preview slide ' + (i + 1) + '.')
      slides.push({
        title,
        type: 'powerpoint',
        duration: 10,
        narration: '',
        powerpoint: { id: crypto.randomUUID(), image, content: lines.join('\n') },
      })
    }
    return { title: file.name.replace(/\.pptx$/i, ''), slides }
  } finally {
    host.remove()
  }
}
