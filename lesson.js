import { cleanScene, infer } from './animation.js'
import { parts, validateFrames } from './reveals.js'
import { effects } from './transitions.js'
import { wordTrack, cleanStep } from './story.js'
export const demo = {
  title: 'NVIDIA RAG: Embeddings and Vector Search',
  slides: [
    {
      title: 'Search by meaning',
      type: 'diagram',
      duration: 9,
      narration:
        'A query becomes a vector. We compare its direction with document vectors to find relevant evidence.',
      animation: {
        kind: 'vectors',
        items: ['Q / A', 'B', 'C'],
        vectors: [
          [3, 4],
          [4, 3],
          [-4, 3],
        ],
      },
    },
    {
      title: 'Cosine similarity',
      type: 'code',
      duration: 16,
      code: 'import numpy as np\nq = np.array([3, 4])\nd = np.array([4, 3])\ndot = q @ d  # 24\nscore = dot / (5 * 5)\nprint(score)  # 0.96',
      narration:
        'Import NumPy. Define the query vector. Define the document vector. Calculate the dot product. Divide by the product of the norms. The score is zero point nine six.',
      cues: [
        { time: 0, line: 1 },
        { time: 2, line: 2 },
        { time: 4, line: 3 },
        { time: 7, line: 4 },
        { time: 10, line: 5 },
        { time: 13, line: 6 },
      ],
    },
    {
      title: 'Rank the documents',
      type: 'code',
      duration: 10,
      code: 'scores = [1.0, 0.96, 0.0]\nranking = np.argsort(-np.array(scores))\nprint(ranking)  # [0, 1, 2]',
      narration:
        'The registration document ranks first. Fees ranks second. Sports ranks last. These are illustrative vectors, not actual NVIDIA model outputs.',
      animation: { kind: 'bars', items: ['Registration', 'Fees', 'Sports'], values: [1, 0.96, 0] },
    },
  ],
}
export function validate(input) {
  if (!Array.isArray(input?.slides) || !input.slides.length)
    throw Error('This lesson needs at least one slide.')
  const slides = input.slides.map((s, i) => {
    const fail = (what) => {
      throw Error('Check ' + what + ' on slide ' + (i + 1) + '.')
    }
    if (
      typeof s?.title !== 'string' ||
      typeof s.narration !== 'string' ||
      !Number.isFinite(s.duration) ||
      s.duration <= 0
    )
      fail('the title, narration and duration')
    for (const key of ['code', 'text', 'example'])
      if (s[key] != null && typeof s[key] !== 'string') fail(key)
    if (
      s.cues != null &&
      (!Array.isArray(s.cues) || s.cues.some((c) => !Number.isInteger(c?.line) || c.line < 1))
    )
      fail('code cues')
    if (
      s.words != null &&
      (!Array.isArray(s.words) ||
        s.words.some(
          (w) => !Number.isFinite(w?.start) || !Number.isFinite(w.end) || typeof w.word !== 'string',
        ))
    )
      fail('word timings')
    const copy = { ...s }
    if (s.transition != null) {
      const { type, seconds } = s.transition
      if (
        typeof type !== 'string' ||
        !Object.hasOwn(effects, type) ||
        !Number.isFinite(seconds) ||
        seconds < 0.1 ||
        seconds > 2
      )
        fail('transition')
      copy.transition = { type, seconds }
    }
    if (s.timingOffset != null && (!Number.isFinite(s.timingOffset) || Math.abs(s.timingOffset) > 30))
      fail('caption offset')
    if (s.audioDuration != null && (!Number.isFinite(s.audioDuration) || s.audioDuration <= 0))
      fail('recording duration')
    if (s.powerpoint != null) {
      const { id, content, image } = s.powerpoint
      if (
        typeof id !== 'string' ||
        !id ||
        typeof content !== 'string' ||
        typeof image !== 'string' ||
        !/^data:image\/jpeg;base64,[A-Za-z0-9+/]+=*$/.test(image)
      )
        fail('PowerPoint preview')
      copy.powerpoint = { id, content, image }
      if (s.powerpoint.frames) copy.powerpoint.frames = validateFrames(s.powerpoint.frames)
      if (s.fixedSteps != null) {
        const count = parts(copy).length
        if (
          !Array.isArray(s.fixedSteps) ||
          s.fixedSteps.length >= count ||
          s.fixedSteps.some((i) => !Number.isInteger(i) || i < 1 || i >= count) ||
          new Set(s.fixedSteps).size !== s.fixedSteps.length
        )
          fail('fixed steps')
        copy.fixedSteps = s.fixedSteps.slice()
      }
      if (
        s.anchors != null &&
        (!Array.isArray(s.anchors) ||
          s.anchors.length > 10 ||
          s.anchors.some((a) => typeof a !== 'string'))
      )
        fail('reveal phrases')
      if (
        s.marks != null &&
        (!Array.isArray(s.marks) ||
          s.marks.length > 10 ||
          s.marks.some((t) => t != null && (!Number.isFinite(t) || t < 0)))
      )
        fail('reveal times')
    }
    if (s.cues) copy.cues = s.cues.map(cleanStep)
    if (s.animation) copy.animation = cleanScene(s.animation)
    else if (s.type === 'diagram') copy.animation = infer(s, 'vectors')
    return copy
  })
  return { title: typeof input.title === 'string' ? input.title : 'Untitled lesson', slides }
}
export function applyScript(s, script) {
  s.narration = script
  delete s.words
  delete s.anchors
  if (!s.manualDuration && !s.audioDuration)
    s.duration = Math.max(5, Math.ceil(script.split(/\s+/).length / 2.3))
}
export function parseFile(data, name) {
  if (Array.isArray(data?.cells))
    return validate({
      title: name.replace(/\.ipynb$/i, ''),
      slides: data.cells
        .filter((c) => c.cell_type === 'code')
        .map((c, i) => ({
          title: 'Code cell ' + (i + 1),
          type: 'code',
          code: Array.isArray(c.source) ? c.source.join('') : c.source,
          narration: '',
          duration: 15,
        })),
    })
  return validate(data)
}
export function caption(s, time) {
  if (s.audioDuration && time >= s.audioDuration) return []
  const words = wordTrack(s)
  if (s.words?.length && time < words[0].start) return []
  const pos = Math.max(
    0,
    words.findLastIndex((w) => time >= w.start),
  )
  let start = 0
  while (start < words.length) {
    let end = start + 1
    while (
      end < words.length &&
      end - start < 10 &&
      !/[.?!]$/.test(words[end - 1].word) &&
      words
        .slice(start, end + 1)
        .map((w) => w.word)
        .join(' ').length < 77
    )
      end++
    if (pos < end)
      return words
        .slice(start, end)
        .map((v, i) => ({ text: v.word, active: i + start === pos && time < v.end }))
    start = end
  }
  return []
}
export function locate(slides, seconds) {
  let index = 0
  while (index < slides.length - 1 && seconds >= slides[index].duration)
    seconds -= slides[index++].duration
  return { index, time: Math.min(slides[index].duration, Math.max(0, seconds)) }
}
const database = () =>
  new Promise((resolve, reject) => {
    const open = indexedDB.open('ledmi-studio', 1)
    open.onupgradeneeded = () => open.result.createObjectStore('lessons')
    open.onerror = () => reject(open.error)
    open.onsuccess = () => resolve(open.result)
  })
let connection
export async function draft(value) {
  const db = await (connection ??= database())
  return new Promise((resolve, reject) => {
    const tx = db.transaction('lessons', value ? 'readwrite' : 'readonly')
    const store = tx.objectStore('lessons')
    const op = value ? store.put(value, 'draft') : store.get('draft')
    tx.oncomplete = () => resolve(op.result)
    tx.onabort = () => reject(tx.error)
  })
}
export function encodeAudio(blob) {
  if (!blob) return null
  return new Promise((resolve, reject) => {
    const reader = new FileReader()
    reader.onload = () => resolve(reader.result)
    reader.onerror = () => reject(reader.error)
    reader.readAsDataURL(blob)
  })
}
export function decodeAudio(value) {
  if (!value) return null
  const match = /^data:(audio\/[\w.+-]+)(?:;[^,]*)?;base64,/i.exec(value)
  if (!match) throw Error('Expected an embedded audio recording.')
  const bytes = Uint8Array.from(atob(value.slice(match[0].length)), (c) => c.charCodeAt(0))
  return new Blob([bytes], { type: match[1] })
}
