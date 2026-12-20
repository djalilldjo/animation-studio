import test from 'node:test'
import assert from 'node:assert/strict'
import { Readable } from 'node:stream'
import { demo, validate, parseFile, locate, caption, decodeAudio, applyScript } from '../lesson.js'
import { cleanScene, infer } from '../animation.js'
import { cleanWords, matchScript } from '../alignment.js'
import { wav } from '../audio-tools.js'
import { copyVoice, videoPlan } from '../video.js'
import { effects, ease, transitionLength } from '../transitions.js'
import { timeline, continueSlide, picture, schedule } from '../story.js'
import { bstExample, mathExample } from '../examples.js'
import { enabled, revealTimes, shownStep, fade, audioHint, timedSteps, isFixed } from '../reveals.js'
import { readingTrack } from '../prompter.js'
import voice from '../api/voice.js'
import voices from '../api/voices.js'
import animate from '../api/animate.js'
import align from '../api/align.js'
import clone from '../api/clone.js'
import { multipart } from '../api/_auth.js'
import access from '../api/access.js'

test('transitions survive lesson import and preserve all voice and frame boundaries', () => {
  const original = Object.keys(effects).map((type, i) => ({
    title: type,
    narration: 'Test',
    duration: 1.073 + i / 3,
    audioDuration: 1.1,
    transition: { type, seconds: 0.6 },
  }))
  const { slides } = parseFile(JSON.parse(JSON.stringify({ slides: original })), 'lesson.json')
  assert.deepEqual(slides, original)
  const cuts = slides.map(({ duration }) => ({ duration }))
  assert.deepEqual(videoPlan(slides), videoPlan(cuts))
  assert.equal(transitionLength(cuts[0]), 0)
  assert.equal(transitionLength(slides[0]), 0)
  assert.equal(transitionLength(slides[1]), 0.6)
  assert.equal(transitionLength({ ...slides[1], duration: 0.5 }), 0.25)
})
test('invalid transition types and out-of-range speeds are rejected', () => {
  const base = { title: 'A', narration: '', duration: 1 }
  for (const [type, seconds] of [
    ['fake', 1],
    ['toString', 1],
    ['fade', 0],
    ['zoom', 2.1],
    ['up', '1'],
    ['wipe', NaN],
  ]) {
    assert.throws(
      () => validate({ slides: [{ ...base, transition: { type, seconds } }] }),
      /transition on slide 1/,
    )
  }
})
test('transition easing clamps endpoints and slows near both edges', () => {
  assert.deepEqual([-1, 0, 0.5, 1, 2].map(ease), [0, 0, 0.5, 1, 1])
  assert.ok(ease(0.1) < 0.1 && ease(0.9) > 0.9)
})
test('movie boundaries keep fractional slide durations in sync over a long lesson', () => {
  const slides = Array.from({ length: 150 }, () => ({ duration: 12.01713 }))
  const plan = videoPlan(slides)
  let samples = 0,
    frames = 0
  for (const [i, slide] of plan.entries()) {
    assert.equal(slide.firstFrame, frames)
    const elapsed = (i + 1) * slides[i].duration
    samples += slide.samples
    frames = slide.endFrame
    assert.equal(samples, Math.round(elapsed * 48000))
    assert.equal(frames, Math.ceil(elapsed * 30))
  }
  assert.throws(() => videoPlan([{ duration: 0.11 }, { duration: 0.001 }]), /Slide 2/)
})
test('movie audio duplicates mono, clips to slide length, and leaves silence after speech', () => {
  const left = new Float32Array([1, 2, 3, 4])
  const right = new Float32Array([5, 6, 7, 8])
  const voice = { length: 4, numberOfChannels: 1, getChannelData: (c) => [left, right][c] }
  const output = [new Float32Array(3), new Float32Array(3)]
  const read = (buffer, offset) => {
    copyVoice(buffer, offset, 3, output)
    return output.map((samples) => [...samples])
  }
  assert.deepEqual(read(voice, 0), [
    [1, 2, 3],
    [1, 2, 3],
  ])
  voice.numberOfChannels = 2
  assert.deepEqual(read(voice, 2), [
    [3, 4, 0],
    [7, 8, 0],
  ])
  assert.deepEqual(read(voice, 4), [
    [0, 0, 0],
    [0, 0, 0],
  ])
  read(voice, 0)
  assert.deepEqual(read(null, 0), [
    [0, 0, 0],
    [0, 0, 0],
  ])
})
test('seek lands exactly on boundaries and clamps the end', () => {
  assert.deepEqual(locate(demo.slides, 9), { index: 1, time: 0 })
  assert.deepEqual(locate(demo.slides, 25), { index: 2, time: 0 })
  assert.deepEqual(locate(demo.slides, 120), { index: 2, time: 10 })
})
test('captions respect pauses and sentence breaks', () => {
  const s = {
    ...demo.slides[0],
    words: [
      { word: 'Hi.', start: 0, end: 1 },
      { word: 'Next', start: 2, end: 3 },
    ],
  }
  assert.deepEqual(caption(s, 1.5), [{ text: 'Hi.', active: false }])
  assert.deepEqual(caption(s, 2), [{ text: 'Next', active: true }])
  assert.equal(caption({ ...s, words: [], narration: '' }, 1).length, 0)
})
test('load classic lessons and notebooks without evaluating code', () => {
  const original = {
    title: 'Legacy',
    slides: [{ title: 'Intro', type: 'diagram', duration: 2, narration: '' }],
  }
  assert.equal(validate(original).slides[0].animation.kind, 'vectors')
  const notebook = {
    cells: [{ cell_type: 'markdown' }, { cell_type: 'code', source: ['x = 1', '\nprint(x)'] }],
  }
  assert.equal(parseFile(notebook, 'lesson.ipynb').slides[0].code, 'x = 1\nprint(x)')
  assert.throws(() => parseFile({ cells: [] }, 'empty.ipynb'))
  assert.throws(() => validate({ slides: [{ ...original.slides[0], duration: -1 }] }))
  assert.throws(() => validate({ slides: [{ ...original.slides[0], words: [null] }] }))
})
test('scene validation rejects unusable data and strips extra properties', () => {
  assert.throws(() => cleanScene({ kind: 'bars', items: ['a'], values: [-1] }))
  assert.throws(() => cleanScene({ kind: 'vectors', items: ['a'], vectors: [[1]] }))
  assert.throws(() => cleanScene({ kind: 'script', items: ['x'] }))
  assert.equal(cleanScene({ kind: 'flow', items: ['x'], extra: true }).extra, undefined)
  for (const kind of ['flow', 'steps', 'network', 'vectors', 'bars'])
    assert.equal(infer(demo.slides[0], kind).kind, kind)
})
test('lesson bundle accepts only embedded audio', async () => {
  const blob = decodeAudio('data:audio/webm;codecs=opus;base64,YWJj')
  assert.equal(await blob.text(), 'abc')
  assert.equal(blob.type, 'audio/webm')
  assert.throws(() => decodeAudio('https://example.org/file.mp3'))
  assert.throws(() => decodeAudio('data:text/html;base64,YWJj'))
})
function response() {
  return {
    code: 200,
    headers: {},
    setHeader(k, v) {
      this.headers[k] = v
    },
    status(n) {
      this.code = n
      return this
    },
    end() {},
    send(v) {
      this.payload = v
    },
    json(v) {
      this.payload = v
    },
  }
}
const request = { headers: { authorization: 'Bearer test-token' }, method: 'POST' }
test('align existing narration against actual word times, preserving names, punctuation and repeated words', () => {
  const spoken = ['Start', 'at', 'the', 'route', 'left', 'then', 'left', 'again'].map((word, i) => ({
    word,
    start: i + 1,
    end: i + 1.45,
  }))
  const script = 'Start at the root. Left, then left again!'
  const { words, coverage } = matchScript(script, spoken, 9)
  assert.equal(coverage, 7 / 8)
  assert.equal(words.map((w) => w.word).join(' '), script)
  assert.equal(words[3].start, 4)
  assert.equal(words[6].start, 7)
  const s = { words, duration: 10, narration: script, timingOffset: -0.2 }
  assert.deepEqual(caption(s, 0.5), [])
  assert.equal(caption(s, 0.95)[0].active, true)
  assert.equal(schedule(s, [{ phrase: 'Left' }, { phrase: 'left' }])[1].time, 6.8)
  assert.throws(() => matchScript('Unrelated script', spoken, 10), /Too few/)
  assert.throws(() => matchScript(script, [], 10), /No usable/)
})
test('alignment normalizes Arabic marks and accents and interpolates missing words', () => {
  const words = [
    { word: 'إلى', start: 0.5, end: 1 },
    { word: '3', start: 3, end: 4 },
    { word: 'ecole', start: 4, end: 5 },
  ]
  const result = matchScript('إِلَى الرقم ٣ école', words, 6)
  assert.equal(result.coverage, 0.75)
  assert.deepEqual(result.words[1], { word: 'الرقم', start: 1, end: 3 })
  assert.deepEqual(
    cleanWords([null, { word: '', start: 0, end: 1 }, { word: 'ok', start: 1, end: 5 }], 3),
    [{ word: 'ok', start: 1, end: 3 }],
  )
})
test('PCM audio keeps sample count, duration and clipping bounds', async () => {
  const data = wav(new Float32Array([-2, 0, 2]), 48000)
  const v = new DataView(await data.arrayBuffer())
  assert.equal(data.type, 'audio/wav')
  assert.equal(data.size, 50)
  assert.equal(v.getUint32(24, true), 48000)
  assert.equal(v.getUint32(40, true), 6)
  assert.equal(v.getInt16(44, true), -32768)
  assert.equal(v.getInt16(48, true), 32767)
})
test('alignment validates word output and isolates OpenAI audio from ElevenLabs script requests', async (t) => {
  process.env.STUDIO_TOKEN = 'test-token'
  process.env.OPENAI_API_KEY = 'openai-test'
  process.env.ELEVENLABS_API_KEY = 'eleven-test'
  const send = async (provider, language = 'fr') => {
    const form = new FormData()
    form.append('audio', wav(new Float32Array(1600), 16000), 'clip.wav')
    form.append('language', language)
    form.append('text', 'Bonjour')
    const data = new Response(form)
    const stream = Readable.from([Buffer.from(await data.arrayBuffer())])
    const req = Object.assign(stream, {
      ...request,
      query: { provider },
      headers: { ...request.headers, 'content-type': data.headers.get('content-type') },
    })
    const res = response()
    await align(req, res)
    return res
  }
  let result = { text: 'Bonjour', words: [{ word: ' Bonjour', start: 0.1, end: 0.4 }] }
  t.mock.method(globalThis, 'fetch', async () => Response.json(result))
  const open = await send('openai')
  assert.equal(open.payload.words[0].word, 'Bonjour')
  const [url, first] = fetch.mock.calls[0].arguments
  assert.match(url, /api\.openai\.com/)
  assert.equal(first.body.get('language'), 'fr')
  assert.equal(first.body.get('timestamp_granularities[]'), 'word')
  assert.equal(first.body.has('text'), false)
  result = { words: [{ text: 'Bonjour', start: 0.1, end: 0.4, loss: 0.2 }] }
  assert.deepEqual((await send('elevenlabs')).payload, open.payload)
  const [other, second] = fetch.mock.calls[1].arguments
  assert.equal(other, 'https://api.elevenlabs.io/v1/forced-alignment')
  assert.equal(second.headers['xi-api-key'], 'eleven-test')
  assert.equal(second.body.get('text'), 'Bonjour')
  assert.equal(second.headers.Authorization, undefined)
  result = { text: 'No timestamps' }
  assert.equal((await send('openai')).code, 422)
  assert.equal((await send('openai', 'no-such-language')).code, 400)
  assert.equal(fetch.mock.callCount(), 3)
})
const animationRequest = {
  ...request,
  body: { title: 'How search works', narration: 'Find matching documents.' },
}
const nvidiaRequest = {
  ...request,
  body: { ...animationRequest.body, provider: 'nvidia' },
}
test('speaker notes keep paragraph breaks and respect recording and author timing', () => {
  const notes = 'First point.\n\nاشرح المثال.'
  const s = { title: 'Notes', duration: 10, anchors: ['Previous'], narration: '' }
  applyScript(s, notes)
  assert.equal(s.duration, 5)
  assert.equal(s.anchors, undefined)
  assert.equal(validate({ slides: [s] }).slides[0].narration, notes)
  for (const options of [{ manualDuration: true }, { audioDuration: 18 }]) {
    const slide = { ...s, ...options, duration: 18 }
    applyScript(slide, notes)
    assert.equal(slide.duration, 18)
  }
})
test('PowerPoint previews round trip as JPEG data and reject external media', () => {
  const powerpoint = { id: 'slide-a', content: 'PowerPoint text', image: 'data:image/jpeg;base64,AQID' }
  const slide = { title: 'Presentation', narration: '', duration: 10, powerpoint }
  assert.deepEqual(validate({ slides: [slide] }).slides[0].powerpoint, powerpoint)
  powerpoint.image = 'https://example.org/preview.jpg'
  assert.throws(() => validate({ slides: [slide] }), /PowerPoint preview/)
})
test('slide reveals follow voice alignment and manual marks, including reverse seeks', () => {
  const s = {
    duration: 15,
    audioDuration: 10,
    narration: 'Begin now. Turn left. Stop here.',
    powerpoint: { frames: [{ label: 'Search' }, { label: 'Branch' }, { label: 'Diagram' }] },
    anchors: ['Begin now', 'Turn left', 'Stop here'],
  }
  assert.ok(enabled(s))
  assert.deepEqual(revealTimes(s), [0, 10 / 3, 20 / 3])
  s.words = ['Begin', 'now', 'Turn', 'left', 'Stop', 'here'].map((word, i) => ({
    word,
    start: [0.5, 1, 4, 5, 8, 9][i],
    end: i + 1,
  }))
  assert.deepEqual(revealTimes(s), [0, 4, 8])
  s.marks = [0, 2.15, 7]
  const times = revealTimes(s)
  assert.deepEqual(times, [0, 2.15, 7])
  assert.equal(shownStep(times, 8), 2)
  assert.equal(shownStep(times, 1), 0)
  assert.equal(shownStep(times, 2.15), 1)
  assert.ok(fade(times, 1, 2.3) > 0 && fade(times, 1, 2.3) < 1)
  assert.deepEqual(caption(s, 12), [])
  assert.match(audioHint(s), /silence/)
  s.duration = 5
  assert.deepEqual(revealTimes(s), [0, 2.15, 5])
  assert.match(audioHint(s), /cut/)
  s.duration = 10
  assert.deepEqual(revealTimes(s), times)
  s.revealEnabled = false
  assert.equal(enabled(s), false)
})
test('fixed PowerPoint points leave timed cues at their original indexes', () => {
  const s = {
    narration: '',
    duration: 10,
    marks: [0, 2, 4, 5, 7],
    fixedSteps: [1, 3],
    powerpoint: { frames: ['A', 'B', 'C', 'D', 'E'].map((label) => ({ label })) },
  }
  assert.deepEqual(timedSteps(s), [2, 4])
  assert.equal(isFixed(s, 0), true)
  const times = revealTimes(s)
  assert.deepEqual(times, [0, null, 4, null, 7])
  assert.equal(shownStep(times, 3.9), 0)
  assert.equal(shownStep(times, 4.1), 2)
  assert.equal(shownStep(times, 7), 4)
  assert.ok(Math.abs(fade(times, 2, 4.16) - 0.5) < 0.001)
  s.fixedSteps = []
  assert.deepEqual(revealTimes(s), s.marks)
  s.fixedSteps = [1, 2, 3, 4]
  assert.equal(shownStep(revealTimes(s), 9), 0)
  assert.deepEqual(timedSteps(s), [])
})
test('flat slide bands and live recording marks skip fixed items', () => {
  const s = {
    title: 'A',
    narration: '',
    duration: 6,
    revealEnabled: true,
    fixedSteps: [1],
    marks: [0, null, 3.7],
    powerpoint: { id: 'a', image: 'data:image/jpeg;base64,AQID', content: '' },
  }
  assert.deepEqual(validate({ slides: [s] }).slides, [s])
  assert.deepEqual(revealTimes(s), [0, null, 3.7])
  for (const fixedSteps of [[0], [3], [1, 1], ['1'], false]) {
    assert.throws(() => validate({ slides: [{ ...s, fixedSteps }] }), /fixed steps/)
  }
})
test('reading guide preserves multilingual words, punctuation and paragraphs', () => {
  const script = 'Read slowly.\nثم  اقرأ، الآن!'
  const words = readingTrack(script)
  assert.equal(words.map((w) => w.word + w.space).join(''), script)
  assert.equal(words[0].start, 0)
  assert.ok(words[2].start - words[1].start > words[1].start)
  assert.ok(words.at(-1).start < words.length)
  assert.deepEqual(readingTrack('   '), [])
})
test('PowerPoint layer validation rejects URLs and out-of-bounds patches', () => {
  const patch = {
    label: 'Triangle',
    patch: 'data:image/webp;base64,AQID',
    x: 0.2,
    y: 0.1,
    w: 0.4,
    h: 0.5,
  }
  const s = {
    title: 'Math',
    duration: 9,
    narration: '',
    powerpoint: {
      id: 'a',
      content: 'Area',
      image: 'data:image/jpeg;base64,AQID',
      frames: [{ label: 'Area' }, patch],
    },
  }
  assert.deepEqual(validate({ slides: [s] }).slides, [s])
  patch.x = 0.9
  assert.throws(() => validate({ slides: [s] }), /reveal/)
  patch.x = 0.2
  patch.patch = 'https://example.org/patch'
  assert.throws(() => validate({ slides: [s] }), /reveal/)
})
test('AI teaching sections produce editable narration with ordered spoken anchors', async (t) => {
  process.env.STUDIO_TOKEN = 'test-token'
  process.env.NVIDIA_API_KEY = 'fixture'
  const sections = ['Why is searching fast?', 'Each comparison rules out a branch.']
  t.mock.method(globalThis, 'fetch', async () =>
    Response.json({ choices: [{ message: { content: JSON.stringify({ sections }) } }] }),
  )
  const res = response()
  const body = {
    mode: 'script',
    provider: 'nvidia',
    title: 'Search',
    content: 'Compare keys',
    position: 1,
    points: ['Search', 'Compare keys'],
  }
  await animate({ ...request, body }, res)
  assert.deepEqual(res.payload, {
    narration: sections.join('\n\n'),
    anchors: [sections[0], 'Each comparison rules out'],
  })
  const bad = response()
  await animate({ ...request, body: { ...body, points: [null] } }, bad)
  assert.equal(bad.code, 400)
  assert.equal(fetch.mock.callCount(), 1)
})
test('script generation limits image sharing to OpenAI and only returns spoken text', async (t) => {
  process.env.STUDIO_TOKEN = 'test-token'
  process.env.NVIDIA_API_KEY = 'nvidia-fixture'
  process.env.OPENAI_API_KEY = 'openai-fixture'
  let content = '{"narration":"  Start with the root.  ","other":"discard"}'
  t.mock.method(globalThis, 'fetch', async () => Response.json({ choices: [{ message: { content } }] }))
  const input = { mode: 'script', title: 'Tree', content: 'Look left', position: 1, language: 'French' }
  const image = 'data:image/jpeg;base64,AQID'
  for (const provider of ['nvidia', 'openai']) {
    const res = response()
    const body = { ...input, provider, ...(provider === 'openai' ? { image } : {}) }
    await animate({ ...request, body }, res)
    assert.deepEqual(res.payload, { narration: 'Start with the root.' })
    const sent = JSON.parse(fetch.mock.calls.at(-1).arguments[1].body)
    const user = sent.messages[1].content
    if (provider === 'nvidia') assert.equal(JSON.parse(user).language, 'French')
    else assert.equal(user[1].image_url.url, image)
  }
  for (const bad of [{ provider: 'nvidia', image }, { image: 'https://example.org' }, { content: '' }]) {
    const res = response()
    await animate({ ...request, body: { ...input, ...bad } }, res)
    assert.equal(res.code, 400)
  }
  assert.equal(fetch.mock.callCount(), 2)
  content = '{"narration":""}'
  const empty = response()
  await animate({ ...request, body: input }, empty)
  assert.equal(empty.code, 502)
})
test('phrase cues follow aligned words, punctuation, repeated visits and edited scripts', () => {
  const s = {
    duration: 14,
    narration: 'Go left. Go left!',
    words: [
      { word: 'Go', start: 0.3, end: 0.5 },
      { word: 'left.', start: 1, end: 2 },
      { word: 'Go', start: 7, end: 8 },
      { word: 'left!', start: 9, end: 10 },
    ],
  }
  const cues = [
    { phrase: 'go left', line: 4 },
    { phrase: 'missing', line: 6 },
    { phrase: 'GO LEFT', line: 4 },
  ]
  assert.deepEqual(
    schedule(s, cues).map((c) => c.time),
    [0.3, null, 7],
  )
  delete s.words
  assert.deepEqual(
    timeline({ ...s, cues }).lines.map((c) => c.time),
    [0, 7],
  )
  assert.equal(
    schedule({ ...s, narration: 'اذهب إلى اليسار.' }, [{ phrase: 'إلى اليسار' }])[0].time,
    14 / 3,
  )
})
test('BST takes the correct branches, rewinds, and continues with the return line', () => {
  const s = bstExample()
  const { events, lines } = timeline(s)
  assert.deepEqual(
    lines.map((c) => c.line),
    [2, 3, 4, 2, 3, 5, 2, 8],
  )
  const state = (i) => picture(s.animation, events, events[i].time + 0.6)
  const selected = (i) =>
    state(i)
      .filter((o) => o.highlight)
      .map((o) => o.id)
  assert.deepEqual(selected(5), ['n6', 'n3_n6'])
  assert.deepEqual(selected(2), ['n3', 'n8_n3'])
  assert.equal(state(3).at(-1).label, '6 ≠ 3')
  const next = continueSlide(s)
  assert.equal(next.animation.startLine, 8)
  assert.equal(next.animation.objects.at(-1).label, 'Found 6')
  assert.equal(next.animation.steps.length, 0)
  assert.equal(s.animation.objects.at(-1).label, 'Find 6')
  assert.deepEqual(validate({ title: 'Trees', slides: [s, next] }).slides, [s, next])
})
test('geometry reveals edges in order and updates equation values', () => {
  const s = mathExample()
  const { events } = timeline(s)
  assert.equal(events.length, 7)
  const frame = (t) => picture(s.animation, events, t)
  assert.equal(frame(1).find((o) => o.id === 'A_C').opacity, 0)
  const edge = frame(events[2].time + 0.1).find((o) => o.id === 'A_C')
  assert.ok(edge.draw > 0 && edge.draw < 1)
  assert.equal(frame(s.duration).at(-1).label, 'c = √25 = 5')
})
test('moving a node interpolates, scrubs and carries forward without stale transient state', () => {
  const s = {
    title: 'Move',
    duration: 3,
    narration: 'Slide across',
    animation: cleanScene({
      kind: 'story',
      objects: [{ id: 'a', type: 'box', x: 10, y: 20, label: 'Value', run: 'ignored' }],
      steps: [{ phrase: 'Slide', actions: [{ op: 'move', target: 'a', x: 90, y: 40 }] }],
    }),
  }
  const frame = (t) => picture(s.animation, timeline(s).events, t)[0]
  assert.ok(frame(0.2).x > 10 && frame(0.2).x < 90)
  assert.equal(frame(0).x, 10)
  const final = continueSlide(s).animation.objects[0]
  assert.deepEqual(final, { id: 'a', type: 'box', x: 90, y: 40, label: 'Value', color: 0 })
})
test('reject unsupported actions, duplicate IDs, dangling edges and invalid coordinates', () => {
  const node = { id: 'x', type: 'node', x: 2, y: 3 }
  const scene = { kind: 'story', steps: [], objects: [node] }
  for (const o of [
    node,
    { ...node, id: 'b', x: 101 },
    { id: 'a', type: 'script' },
    { id: 'edge', type: 'arrow', from: 'x', to: 'z' },
  ])
    assert.throws(() => cleanScene({ ...scene, objects: [node, o] }))
  for (const action of [
    { op: 'run', target: 'x' },
    { op: 'move', target: 'x', x: 0, y: 65 },
    { op: 'draw', target: 'y' },
  ])
    assert.throws(() => cleanScene({ ...scene, steps: [{ phrase: 'a', actions: [action] }] }))
})
test('both AI providers accept a code sample, return validated cues, and keep original narration', async (t) => {
  process.env.STUDIO_TOKEN = 'test-token'
  process.env.OPENAI_API_KEY = 'test-openai'
  process.env.NVIDIA_API_KEY = 'test-nvidia'
  const s = bstExample()
  const result = { ...s.animation, narration: s.narration }
  t.mock.method(globalThis, 'fetch', async () =>
    Response.json({ choices: [{ message: { content: JSON.stringify(result) } }] }),
  )
  for (const provider of ['nvidia', 'openai']) {
    const body = { title: s.title, code: s.code, provider, example: 'find 6' }
    const res = response()
    await animate({ ...request, body }, res)
    assert.equal(res.payload.narration, s.narration)
    assert.equal(res.payload.steps[5].endLine, 6)
    const sent = JSON.parse(fetch.mock.calls.at(-1).arguments[1].body)
    assert.equal(JSON.parse(sent.messages[1].content).example, 'find 6')
    const continuation = response()
    const initial = continueSlide(s).animation.objects
    await animate({ ...request, body: { ...body, narration: s.narration, initial } }, continuation)
    assert.deepEqual(continuation.payload.objects, initial)
    assert.equal(continuation.payload.narration, undefined)
    const missing = response()
    await animate({ ...request, body: { ...body, narration: 'Different script.' } }, missing)
    assert.equal(missing.code, 422)
  }
  result.steps[0].line = 999
  const bad = response()
  await animate({ ...request, body: { title: s.title, code: s.code } }, bad)
  assert.equal(bad.code, 502)
})
test('Nemotron generates a validated scene without OpenAI credentials', async (t) => {
  process.env.STUDIO_TOKEN = 'test-token'
  process.env.NVIDIA_API_KEY = '  nvidia-fixture\n'
  delete process.env.OPENAI_API_KEY
  const content = '```json\n{"kind":"bars","items":["A","B"],"values":[3,4],"extra":"ignored"}\n```'
  t.mock.method(globalThis, 'fetch', async () => Response.json({ choices: [{ message: { content } }] }))
  const res = response()
  await animate({ ...nvidiaRequest, body: JSON.stringify(nvidiaRequest.body) }, res)
  assert.deepEqual(res.payload, { kind: 'bars', items: ['A', 'B'], values: [3, 4], illustrative: true })
  assert.equal(fetch.mock.callCount(), 1)
  const [url, options] = fetch.mock.calls[0].arguments
  assert.equal(url, 'https://integrate.api.nvidia.com/v1/chat/completions')
  assert.equal(options.headers.Authorization, 'Bearer nvidia-fixture')
  const body = JSON.parse(options.body)
  assert.equal(body.model, 'nvidia/nemotron-3.5-lightning-30b-a3b')
  assert.equal(body.chat_template_kwargs.enable_thinking, false)
  assert.equal(body.stream, false)
  assert.deepEqual(JSON.parse(body.messages[1].content), { ...animationRequest.body, code: '' })
  assert.doesNotMatch(options.body, /nvidia-fixture|test-token/)
})
test('animation rejects unauthorized, unconfigured and unknown provider requests locally', async (t) => {
  process.env.STUDIO_TOKEN = 'test-token'
  process.env.OPENAI_API_KEY = 'openai-fixture'
  delete process.env.NVIDIA_API_KEY
  t.mock.method(globalThis, 'fetch', async () => assert.fail('No provider expected'))
  for (const [req, expected] of [
    [{ ...nvidiaRequest, headers: {} }, 401],
    [nvidiaRequest, 503],
    ...['__proto__', 'constructor', 'https://example.org', null].map((provider) => [
      { ...request, body: { ...animationRequest.body, provider } },
      400,
    ]),
  ]) {
    const res = response()
    await animate(req, res)
    assert.equal(res.code, expected)
    if (expected === 503) assert.match(res.payload, /NVIDIA_API_KEY/)
  }
  assert.equal(fetch.mock.callCount(), 0)
})
test('NVIDIA errors preserve provider isolation and never return upstream secrets', async (t) => {
  process.env.STUDIO_TOKEN = 'test-token'
  process.env.OPENAI_API_KEY = 'openai-fixture'
  process.env.NVIDIA_API_KEY = 'nvidia-fixture'
  let remote
  t.mock.method(globalThis, 'fetch', async () => remote)
  for (const status of [401, 403, 429, 503]) {
    remote = Response.json({ error: 'nvidia-fixture and private slide' }, { status })
    const res = response()
    await animate(nvidiaRequest, res)
    assert.equal(res.code, 502)
    assert.ok(res.payload.includes('NVIDIA Nemotron (HTTP ' + status + ')'))
    assert.doesNotMatch(res.payload, /fixture|private slide/)
  }
  remote = Response.json({ choices: [{ message: { content: '{"kind":"script","items":["x"]}' } }] })
  const bad = response()
  await animate(nvidiaRequest, bad)
  assert.match(bad.payload, /NVIDIA Nemotron returned an unusable scene/)
  assert.equal(fetch.mock.callCount(), 5)
  for (const call of fetch.mock.calls) {
    assert.equal(call.arguments[0], 'https://integrate.api.nvidia.com/v1/chat/completions')
    assert.equal(call.arguments[1].headers.Authorization, 'Bearer nvidia-fixture')
  }
  delete process.env.NVIDIA_API_KEY
})
test('animation reports safe upstream codes without leaking credentials, inputs or retrying', async (t) => {
  process.env.STUDIO_TOKEN = 'test-token'
  process.env.OPENAI_API_KEY = 'fixture-secret'
  const warnings = t.mock.method(console, 'warn', () => {})
  let remote
  t.mock.method(globalThis, 'fetch', async () => remote)
  for (const [status, code, advice] of [
    [401, 'invalid_api_key', /OPENAI_API_KEY/],
    [403, 'insufficient_permissions', /permissions/],
    [404, 'model_not_found', /ANIMATION_MODEL/],
    [429, 'insufficient_quota', /billing/],
    [429, 'project_spend_limit_exceeded', /spending limit/],
    [429, 'rate_limit_exceeded', /Wait before retrying/],
    [503, 'fixture-secret', /service status/],
  ]) {
    const before = fetch.mock.callCount()
    remote = Response.json(
      { error: { code, message: 'fixture-secret including private slide content' } },
      { status },
    )
    const res = response()
    await animate(animationRequest, res)
    assert.equal(fetch.mock.callCount(), before + 1)
    assert.equal(res.code, 502)
    assert.ok(res.payload.includes('HTTP ' + status))
    assert.match(res.payload, advice)
    assert.doesNotMatch(res.payload, /fixture-secret|private slide/)
  }
  assert.doesNotMatch(
    JSON.stringify(warnings.mock.calls.map((c) => c.arguments)),
    /fixture-secret|private slide/,
  )
})
test('animation validates provider output, strips extra fields and trims configuration', async (t) => {
  process.env.STUDIO_TOKEN = 'test-token'
  process.env.OPENAI_API_KEY = ' fixture-key\n'
  process.env.ANIMATION_MODEL = ' gpt-4o-mini '
  let scene = { kind: 'flow', items: ['Query', 'Result'], extra: 'private' }
  t.mock.method(globalThis, 'fetch', async () =>
    Response.json({ choices: [{ message: { content: JSON.stringify(scene) } }] }),
  )
  const ok = response()
  await animate(animationRequest, ok)
  assert.deepEqual(ok.payload, { kind: 'flow', items: scene.items, illustrative: true })
  const [url, options] = fetch.mock.calls[0].arguments
  assert.equal(url, 'https://api.openai.com/v1/chat/completions')
  assert.equal(options.headers.Authorization, 'Bearer fixture-key')
  assert.equal(JSON.parse(options.body).model, 'gpt-4o-mini')
  for (scene of [
    { kind: 'bars', items: ['x'], values: [-2] },
    { kind: 'vectors', items: ['a'] },
  ]) {
    const bad = response()
    await animate(animationRequest, bad)
    assert.equal(bad.code, 502)
    assert.match(bad.payload, /unusable scene/)
  }
  delete process.env.ANIMATION_MODEL
})
test('empty and oversized slide requests never reach OpenAI', async (t) => {
  t.mock.method(globalThis, 'fetch', async () => assert.fail('No request expected'))
  process.env.STUDIO_TOKEN = 'test-token'
  process.env.OPENAI_API_KEY = 'fixture-key'
  for (const body of [{}, 'invalid JSON', { code: 'x'.repeat(16001) }]) {
    const res = response()
    await animate({ ...request, body }, res)
    assert.equal(res.code, 400)
  }
  assert.equal(fetch.mock.callCount(), 0)
})
test('access check separates missing configuration from an incorrect token without a provider', (t) => {
  t.mock.method(globalThis, 'fetch', () => assert.fail('Verification must not contact providers'))
  for (const [configured, expected] of [
    ['', 503],
    ['  ', 503],
    ['different-token', 401],
    ['test-token', 204],
    [' test-token\r\n', 204],
  ]) {
    process.env.STUDIO_TOKEN = configured
    const res = response()
    access(request, res)
    assert.equal(res.code, expected)
    assert.equal(res.headers['Cache-Control'], 'no-store')
    assert.doesNotMatch(String(res.payload), /test-token|different-token/)
  }
  assert.equal(fetch.mock.callCount(), 0)
})
test('all provider routes enforce method, token and server credentials', async (t) => {
  t.mock.method(globalThis, 'fetch', async () => assert.fail('No remote calls expected'))
  process.env.STUDIO_TOKEN = 'test-token'
  delete process.env.OPENAI_API_KEY
  delete process.env.ELEVENLABS_API_KEY
  for (const fn of [animate, voice, voices, align, clone]) {
    for (const [input, code] of [
      [{ ...request, method: 'GET' }, 405],
      [{ ...request, headers: {} }, 401],
      [request, 503],
    ]) {
      const res = response()
      await fn(input, res)
      assert.equal(res.code, code)
      assert.equal(res.headers['Cache-Control'], 'no-store')
    }
  }
  assert.equal(fetch.mock.callCount(), 0)
})
test('strict voice consent and server-only credential forwarding', async (t) => {
  process.env.STUDIO_TOKEN = 'test-token'
  process.env.ELEVENLABS_API_KEY = 'provider-fixture'
  const body = { text: 'Hi', voiceId: 'abc123', consent: 'false' }
  t.mock.method(globalThis, 'fetch', async () => new Response('sample'))
  const rejected = response()
  await voice({ ...request, body }, rejected)
  assert.equal(rejected.code, 400)
  assert.equal(fetch.mock.callCount(), 0)
  const res = response()
  await voice({ ...request, body: { ...body, consent: true } }, res)
  assert.equal(fetch.mock.calls[0].arguments[1].headers['xi-api-key'], 'provider-fixture')
  assert.equal(res.headers['Content-Type'], 'audio/mpeg')
  assert.equal(res.payload.toString(), 'sample')
})
test('oversize audio never reaches a provider', async () => {
  await assert.rejects(multipart(Readable.from([Buffer.alloc(4000001)])), /under 4 MB/)
})

test('narration reports current and legacy error codes without exposing provider messages', async (t) => {
  process.env.STUDIO_TOKEN = 'test-token'
  process.env.ELEVENLABS_API_KEY = 'provider-fixture'
  let remote
  t.mock.method(globalThis, 'fetch', async () => remote)
  for (const [detail, pattern] of [
    [{ code: 'voice_not_found' }, /voice_not_found.*Load voices/],
    [{ status: 'paid_plan_required' }, /paid_plan_required.*Default voice/],
    [{ code: 'quota_exceeded' }, /credit balance/],
    [{ code: 'invalid_api_key' }, /ELEVENLABS_API_KEY/],
    [{ code: 'missing_permissions' }, /Text to Speech/],
    [{ code: 'unsupported_model' }, /another narration model/],
    [{ code: 'sk_private_key' }, /HTTP 400/],
  ]) {
    remote = Response.json(
      { detail: { ...detail, message: 'Do not reveal provider-fixture or private narration.' } },
      { status: 400 },
    )
    const res = response()
    await voice({ ...request, body: { voiceId: 'abc123', text: 'test', consent: true } }, res)
    assert.equal(res.code, 502)
    assert.match(res.payload, pattern)
    assert.doesNotMatch(res.payload, /provider-fixture|private narration|sk_private_key/)
  }
  remote = new Response('<html>Private diagnostics</html>', { status: 503 })
  const res = response()
  await voice({ ...request, body: { voiceId: 'abc123', text: 'test', consent: true } }, res)
  assert.match(res.payload, /HTTP 503/)
  assert.doesNotMatch(res.payload, /Private/)
})
test('voice listing uses the configured account and only returns picker fields', async (t) => {
  process.env.STUDIO_TOKEN = 'test-token'
  process.env.ELEVENLABS_API_KEY = ' provider-fixture '
  t.mock.method(globalThis, 'fetch', async () =>
    Response.json({
      voices: [
        { voice_id: 'abc123', name: 'Example', category: 'premade', description: 'private metadata' },
      ],
      has_more: true,
      next_page_token: 'page2',
    }),
  )
  const res = response()
  await voices({ ...request, body: { cursor: 'a&b' } }, res)
  const [url, options] = fetch.mock.calls[0].arguments
  assert.equal(url.origin + url.pathname, 'https://api.elevenlabs.io/v2/voices')
  assert.equal(url.searchParams.get('next_page_token'), 'a&b')
  assert.equal(options.headers['xi-api-key'], 'provider-fixture')
  assert.deepEqual(res.payload, {
    voices: [{ id: 'abc123', name: 'Example', isDefault: true }],
    cursor: 'page2',
  })
})
test('narration accepts only known models and never retries a paid request', async (t) => {
  process.env.STUDIO_TOKEN = 'test-token'
  process.env.ELEVENLABS_API_KEY = 'provider-fixture'
  t.mock.method(globalThis, 'fetch', async () => new Response('audio'))
  const body = { voiceId: 'abc123', text: 'Example', consent: true, model: 'fake' }
  const bad = response()
  await voice({ ...request, body }, bad)
  assert.equal(bad.code, 400)
  assert.equal(fetch.mock.callCount(), 0)
  body.model = 'eleven_flash_v2_5'
  await voice({ ...request, body }, response())
  assert.equal(fetch.mock.callCount(), 1)
  const [url, options] = fetch.mock.calls[0].arguments
  assert.equal(url, 'https://api.elevenlabs.io/v1/text-to-speech/abc123')
  assert.deepEqual(JSON.parse(options.body), { text: 'Example', model_id: 'eleven_flash_v2_5' })
})
