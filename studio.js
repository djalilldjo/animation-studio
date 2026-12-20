import { icon, templates } from './icons.js'
import { cleanWords, matchScript } from './alignment.js'
import { reduceNoise, speechFiles } from './audio-tools.js'
import { paint, infer, cleanScene } from './animation.js'
import { timeline, schedule, continueSlide } from './story.js'
import {
  audioHint,
  enabled,
  fade,
  parts,
  revealTimes,
  shownStep,
  paintPowerPoint,
  isFixed,
  timedSteps,
} from './reveals.js'
import { bstExample, mathExample } from './examples.js'
import { effects, transitionLength } from './transitions.js'
import { prepareVisual, entrance, renderMovie } from './video.js'
import { createPrompter } from './prompter.js'
import {
  demo,
  validate,
  parseFile,
  locate,
  caption,
  draft,
  encodeAudio,
  decodeAudio,
  applyScript,
} from './lesson.js'

const $ = (id) => document.getElementById(id)
const prompter = createPrompter()
const el = (name, text, cls) => {
  const node = document.createElement(name)
  if (text != null) node.textContent = text
  if (cls) node.className = cls
  return node
}
let lesson = structuredClone(demo),
  tracks = lesson.slides.map(() => null),
  index = 0
const slide = () => lesson.slides[index]
const duration = () => slide().duration
const total = () => lesson.slides.reduce((sum, s) => sum + s.duration, 0)
const offset = () => lesson.slides.slice(0, index).reduce((sum, s) => sum + s.duration, 0)
const pad = (n) => String(n).padStart(2, '0')
const format = (t) => pad(Math.floor(t / 60)) + ':' + pad(Math.floor(t % 60))
let statusTimer
function status(message, persistent = false) {
  $('status').textContent = message
  $('status').hidden = false
  clearTimeout(statusTimer)
  if (!persistent) statusTimer = setTimeout(() => ($('status').hidden = true), 4800)
}
function saved(message) {
  $('saved').innerHTML = message ? '' : icon('saved')
  $('saved').append(message || 'Saved locally')
}
const originalAudio = new WeakMap()
const cleaning = new Set(),
  aligning = new Set()
function snapshot() {
  return { lesson, tracks, index, originals: tracks.map((blob) => originalAudio.get(blob)) }
}
// Keep large, immutable JPEG strings out of the text editor and undo cloning.
function editableLesson() {
  return {
    ...lesson,
    slides: lesson.slides.map((s) =>
      s.powerpoint ? { ...s, powerpoint: { id: s.powerpoint.id, content: s.powerpoint.content } } : s,
    ),
  }
}
function restorePictures(data) {
  const images = new Map(
    lesson.slides.filter((s) => s.powerpoint).map((s) => [s.powerpoint.id, s.powerpoint]),
  )
  for (const s of data.slides ?? [])
    if (s?.powerpoint && !s.powerpoint.image) {
      const original = images.get(s.powerpoint.id)
      s.powerpoint.image = original?.image
      if (original?.frames) s.powerpoint.frames = original.frames
    }
  return data
}
function historySnapshot() {
  return { lesson: restorePictures(structuredClone(editableLesson())), tracks: tracks.slice(), index }
}
let revision = 0
async function persist() {
  const id = ++revision
  saved('Saving…')
  try {
    await draft(snapshot())
    if (id === revision) saved()
  } catch {
    saved('Unsaved')
    status('Browser storage unavailable. Export your lesson before leaving.')
  }
}
const undo = [],
  redo = []
let editing
function remember(field) {
  if (!field || editing !== field) {
    undo.push(historySnapshot())
    if (undo.length > 40) undo.shift()
    redo.length = 0
  }
  editing = field
}
document.addEventListener('focusout', () => (editing = null))
function restore(data) {
  lesson = validate(data.lesson)
  tracks = data.tracks
  data.originals?.forEach((blob, i) => {
    if (blob && tracks[i]) originalAudio.set(tracks[i], blob)
  })
  setAudioLengths()
  select(data.index)
}
function historyStep(from, to) {
  if (!from.length) return
  to.push(historySnapshot())
  restore(from.pop())
  persist()
}
$('undo').onclick = () => historyStep(undo, redo)
$('redo').onclick = () => historyStep(redo, undo)
function change(fn, field) {
  pause()
  remember(field)
  fn()
  time = Math.min(time, duration())
  sync(field)
  persist()
}
function structure(fn) {
  remember()
  const target = fn()
  select(target)
  persist()
}
function load(data, media = data.slides.map(() => null)) {
  structure(() => {
    lesson = data
    tracks = media
    setAudioLengths()
    return 0
  })
}
function setAudioLengths() {
  lesson.slides.forEach((s, i) => {
    if (tracks[i]) s.audioDuration ??= s.duration
    else delete s.audioDuration
  })
}
function startLesson() {
  const name = $('newName').value.trim() || 'Untitled lesson'
  jsonDirty = false
  load({ title: name, slides: [{ title: 'New slide', type: 'text', narration: '', duration: 10 }] })
  $('tabs').firstElementChild.click()
}
$('newLesson').onclick = () => {
  dialog('blank', 'New lesson')
  $('newName').value = ''
  $('newName').focus()
  $('confirm').textContent = 'Create lesson'
}
const canvas = el('canvas')
canvas.width = 1920
canvas.height = 1080
canvas.setAttribute('role', 'img')
$('visual').append(canvas)
const slidePicture = el('img')
let currentImage,
  tiles = [],
  times = [],
  lastReveal
$('visual').append(slidePicture)
const layer = el('canvas', null, 'entrance')
layer.width = canvas.width
layer.height = canvas.height
layer.hidden = true
layer.setAttribute('aria-hidden', 'true')
$('visual').append(layer)
let blend,
  preparing,
  previewing = false
for (const [type, name] of Object.entries(effects)) $('transition').add(new Option(name, type))
function transitionEditor(s, field) {
  const length = transitionLength(s)
  $('transition').value = s.transition?.type ?? 'none'
  if (field !== 'transitionSeconds') $('transitionSeconds').value = s.transition?.seconds ?? 0.6
  $('transitionSpeed').hidden = $('previewTransition').hidden = $('transitionHint').hidden = !length
  $('allTransitions').hidden =
    lesson.slides.length < 2 || (!length && !lesson.slides.some(transitionLength))
  $('allTransitions').textContent = length ? 'Apply to all slides' : 'Remove all transitions'
  if (length)
    $('transitionHint').textContent =
      (index
        ? 'Plays from slide ' + index + ' as this slide starts.'
        : 'Opens from a dark background.') +
      (length < s.transition.seconds
        ? ' Shortened to ' + Number(length.toFixed(3)) + 's to fit this slide.'
        : '')
}
function setEffect(s, type, seconds) {
  if (type === 'none') delete s.transition
  else s.transition = { type, seconds }
}
$('transition').onchange = () =>
  change(() => {
    setEffect(slide(), $('transition').value, slide().transition?.seconds ?? 0.6)
    time = 0
  })
$('transitionSeconds').oninput = () => {
  const n = $('transitionSeconds').valueAsNumber
  if (n >= 0.1 && n <= 2)
    change(() => {
      slide().transition.seconds = n
      time = 0
    }, 'transitionSeconds')
}
$('transitionSeconds').onchange = () => {
  $('transitionSeconds').value = slide().transition?.seconds ?? 0.6
}
$('allTransitions').onclick = () =>
  change(() => {
    const { type, seconds } = slide().transition ?? { type: 'none' }
    for (const s of lesson.slides) setEffect(s, type, seconds)
    time = 0
  })
$('previewTransition').onclick = () => {
  if (recording) return status('Stop recording before previewing.')
  pause()
  time = 0
  play(true)
}

// Load the two adjacent images on demand. Discard stale decodes after
// selection changes so rapid scrubbing cannot paint the wrong slide.
function drawEntrance() {
  const s = slide()
  if (recording || (!playing && time === 0) || time >= transitionLength(s)) {
    layer.hidden = true
    return
  }
  if (blend) {
    blend(time)
    layer.hidden = false
    return
  }
  if (!preparing) {
    const previous = lesson.slides[index - 1]
    const task = Promise.all([previous && prepareVisual(previous, index - 1), prepareVisual(s, index)])
      .then(([before, draw]) => {
        if (preparing !== task) return
        blend = entrance(layer, s, previous, before, draw)
        drawEntrance()
      })
      .catch(() => {
        if (preparing !== task) return
        layer.hidden = true
        status('Unable to load a transition image. Check the slides.')
      })
    preparing = task
  }
  return preparing
}
function chapter(s, i) {
  const b = el('button', null, 'chapter')
  b.setAttribute('aria-current', i === index)
  b.setAttribute('aria-label', 'Slide ' + (i + 1) + ', ' + (s.title || 'Untitled slide'))
  const thumb = el('div', null, 'thumb'),
    image = el(s.powerpoint ? 'img' : 'canvas')
  if (s.powerpoint) {
    image.src = s.powerpoint.image
    image.alt = ''
    image.loading = 'lazy'
  } else {
    image.width = 480
    image.height = 270
    paint(image, s, i, s.animation?.kind === 'story' ? s.duration : 0)
  }
  thumb.append(image, el('time', format(s.duration)))
  if (transitionLength(s)) thumb.append(el('span', effects[s.transition.type], 'transitionBadge'))
  const text = el('div', null, 'chapterText')
  text.append(el('span', pad(i + 1)), el('span', s.title || 'Untitled slide'))
  b.append(thumb, text)
  b.onclick = () => select(i)
  return b
}
let track
function sync(field) {
  const s = slide(),
    hasAudio = !!tracks[index]
  track = timeline(s)
  blend = preparing = null
  transitionEditor(s, field)
  prompter.sync(s)
  $('recordSteps').hidden = live?.slide !== s || !live.steps.length
  $('powerPanel').hidden = !s.powerpoint
  $('normalPanel').hidden = !!s.powerpoint
  slidePicture.hidden = !s.powerpoint || enabled(s)
  $('narration').rows = s.powerpoint ? 6 : 3
  canvas.hidden = !!s.powerpoint && !enabled(s)
  if (s.powerpoint) {
    if (currentImage !== s.powerpoint.image || tiles.length !== (s.powerpoint.frames?.length || 0)) {
      slidePicture.onload = () => drawReveals(true)
      slidePicture.src = s.powerpoint.image
      currentImage = s.powerpoint.image
      tiles = (s.powerpoint.frames || []).map((part, i) => {
        if (!i) return null
        const img = new Image()
        img.onload = () => drawReveals(true)
        img.src = part.patch
        return img
      })
    }
    slidePicture.alt = s.powerpoint.content || s.title
    if (field !== 'slideContent') $('slideContent').value = s.powerpoint.content
    deckControls()
    times = revealTimes(s)
    revealEditor(s)
  }
  cueEditor(s)
  if (field !== 'example') $('example').value = s.example || ''
  $('lessonName').textContent = lesson.title || 'Untitled lesson'
  $('slideCount').textContent = lesson.slides.length
  if (field) $('chapters').children[index].replaceWith(chapter(s, index))
  else $('chapters').replaceChildren(...lesson.slides.map(chapter))
  for (const key of ['title', 'duration', 'narration', 'code']) {
    if (field !== key)
      $(key).value =
        key === 'duration'
          ? Number(s.duration.toFixed(3))
          : key === 'code'
            ? (s.code ?? s.text ?? '')
            : s[key]
  }
  $('sourceName').textContent =
    s.text != null && s.code == null ? 'Slide text' : s.code ? 'Slide code' : 'Add code'
  $('wordCount').textContent = (s.narration.match(/\S+/g)?.length || 0) + ' words'
  $('audioState').textContent = hasAudio ? 'Audio attached' : ''
  if (originalAudio.has(tracks[index])) $('audioState').textContent = 'Noise reduced'
  $('adjustTiming').hidden = !s.words?.length
  if (field !== 'timingOffset') $('timingOffset').value = s.timingOffset || 0
  $('audioInfo').textContent = hasAudio
    ? 'Audio attached · ' +
      format(s.audioDuration) +
      (s.words?.length ? ' · Aligned' : ' · Estimated captions')
    : 'Use Upload audio or Record in Narration, or generate a voice below.'
  for (const id of ['detach', 'clone', 'exportAudio']) $(id).disabled = !hasAudio
  audioControls()
  $('locked').hidden = $('fitAudio').hidden = !hasAudio
  if (hasAudio) $('locked').textContent = audioHint(s)
  $('undo').disabled = !undo.length
  $('redo').disabled = !redo.length
  $('delete').disabled = lesson.slides.length === 1
  $('prev').disabled = $('moveUp').disabled = index === 0
  $('next').disabled = $('moveDown').disabled = index === lesson.slides.length - 1
  for (const button of $('templates').children)
    button.setAttribute('aria-pressed', button.dataset.kind === (s.animation?.kind || 'none'))
  if (!field) sceneEditor(s.animation)
  if (!jsonDirty) $('editor').value = JSON.stringify(editableLesson(), null, 2)
  render(true)
}
// Both the visual and captions use a single media clock, including when seeking.
let time = 0,
  playing = false,
  last = 0,
  frame,
  recording = false,
  url,
  run = 0,
  lastCaption
const audio = new Audio()
let live
function drawReveals(force = false) {
  const s = slide()
  if (!enabled(s)) return
  if (
    !slidePicture.naturalWidth ||
    !slidePicture.complete ||
    tiles.some((tile) => tile && !tile.complete)
  ) {
    if (force) canvas.getContext('2d').clearRect(0, 0, canvas.width, canvas.height)
    return
  }
  const manual = live?.slide === s
  const step = manual ? live.marks.length - 1 : shownStep(times, time)
  const progress = manual || step <= 0 || time >= duration() ? 1 : fade(times, step, time)
  const key = step + '-' + progress
  if (!force && lastReveal === key) return
  lastReveal = key
  paintPowerPoint(canvas, s, slidePicture, tiles, step, progress)
  canvas.setAttribute(
    'aria-label',
    s.title +
      ' · ' +
      parts(s)
        .filter((_, i) => i <= step || isFixed(s, i))
        .map((p) => p.label)
        .join(' · '),
  )
  for (const [i, row] of Array.from($('revealRows').children).entries())
    row.setAttribute('aria-current', String(i === step))
}
function revealEditor(s) {
  $('revealOn').checked = enabled(s)
  $('revealEditor').hidden = !enabled(s)
  const timed = timedSteps(s)
  $('syncSpeech').hidden = $('syncNote').hidden = !tracks[index] || !timed.length
  $('autoTimes').hidden = !timed.length
  const mode = s.marks?.length
    ? 'Manual times'
    : s.words?.length
      ? 'Aligned to voice'
      : s.narration.trim()
        ? 'Estimated from script'
        : 'Even timing'
  $('upgradeDeck').hidden = !!s.powerpoint.frames
  const count = parts(s).length
  $('revealHint').textContent =
    (s.powerpoint.frames?.length ? '' : 'Flat preview · ') +
    (timed.length
      ? count - timed.length + ' fixed · ' + timed.length + ' timed · ' + mode
      : 'All steps visible from the start')
  const list = $('revealRows')
  list.replaceChildren()
  parts(s).forEach((p, i) => {
    const row = el('div', null, 'cueRow')
    const fixed = isFixed(s, i)
    const next = times.slice(i + 1).find(Number.isFinite) ?? s.duration
    const prior = times.slice(0, i).findLast(Number.isFinite) ?? 0
    const jump = el('button', i + 1 + '. ' + p.label)
    jump.title = 'Preview ' + p.label
    jump.onclick = () => {
      pause()
      time = fixed ? 0 : Math.min(duration(), times[i] + Math.min(0.34, (next - times[i]) * 0.9))
      render(true)
    }
    const when = el('input')
    when.type = 'number'
    when.setAttribute('aria-label', 'Reveal ' + (i + 1) + ' in seconds')
    when.min = 0
    when.step = 'any'
    when.max = s.duration
    when.disabled = fixed || !!live
    when.value = Number((times[i] ?? 0).toFixed(2))
    when.onchange = () => {
      const v = when.valueAsNumber
      if (!Number.isFinite(v) || v < prior || v > next) {
        when.value = Number(times[i].toFixed(2))
        return status('Keep reveal times in order and within the slide.')
      }
      change(() => {
        s.marks = times.map((t, j) => t ?? s.marks?.[j] ?? null)
        s.marks[i] = v
        s.fixedMarks = true
      })
      jump.click()
    }
    const label = el('label', null, 'check fixedChoice')
    const pin = el('input')
    pin.type = 'checkbox'
    pin.checked = fixed
    pin.disabled = i === 0 || !!live
    pin.setAttribute('aria-label', 'Fixed step ' + (i + 1) + ' · ' + p.label)
    label.title =
      i === 0 ? 'The opening step is always visible.' : 'Show from the start and skip during recording.'
    pin.onchange = () => {
      change(() => {
        const steps = new Set(s.fixedSteps)
        if (pin.checked) steps.add(i)
        else steps.delete(i)
        if (steps.size) s.fixedSteps = [...steps].sort((a, b) => a - b)
        else delete s.fixedSteps
        time = 0
      })
      list.children[i].querySelector('input[type=checkbox]').focus({ preventScroll: true })
    }
    label.append(pin, 'Fixed')
    row.append(jump, when, el('span', 'sec'), label)
    list.append(row)
  })
}
$('revealOn').onchange = () =>
  change(() => {
    slide().revealEnabled = $('revealOn').checked
    time = 0
  })
$('autoTimes').onclick = () =>
  change(() => {
    delete slide().marks
    delete slide().fixedMarks
    time = 0
  })
function render(rebuild = false) {
  const s = slide()
  if (enabled(s)) drawReveals(rebuild)
  if (!s.powerpoint && (rebuild || s.animation || s.code || s.text || s.cues))
    paint(canvas, s, index, time, track)
  drawEntrance()
  const active =
    track.events.findLast((row) => row.time <= time) ?? track.lines.findLast((row) => row.time <= time)
  for (const row of $('cueRows').children) {
    const state = String(row.cue === active)
    if (row.getAttribute('aria-current') !== state) row.setAttribute('aria-current', state)
  }
  const words = caption(s, time)
  const key = JSON.stringify(words)
  if (lastCaption !== key) {
    $('caption').replaceChildren(
      ...words.map(({ text, active }, i) => el(active ? 'b' : 'span', (i ? ' ' : '') + text)),
    )
    lastCaption = key
  }
  const elapsed = offset() + time
  $('seek').value = (elapsed / total()) * 10000
  $('seek').style.setProperty('--pos', Number($('seek').value) / 100 + '%')
  $('clock').textContent = format(elapsed)
  $('total').textContent = '/ ' + format(total())
  $('seek').setAttribute('aria-valuetext', format(elapsed) + ' of ' + format(total()))
}
function select(i, at = 0) {
  pause()
  $('alignStatus').hidden = true
  $('animationResult').hidden = true
  editing = null
  if (i !== index) $('source').open = false
  index = i
  time = at
  if (url) URL.revokeObjectURL(url)
  audio.removeAttribute('src')
  if (tracks[index]) audio.src = url = URL.createObjectURL(tracks[index])
  audio.load()
  sync()
  const b = $('chapters').children[index]
  if (!document.fullscreenElement) {
    const rail = $('chapters')
    const r = rail.getBoundingClientRect(),
      item = b.getBoundingClientRect()
    if (item.left < r.left || item.right > r.right) rail.scrollLeft += item.left - r.left - 6
    if (item.top < r.top || item.bottom > r.bottom) rail.scrollTop += item.top - r.top - 6
  }
}
function pause() {
  playing = false
  previewing = false
  run++
  audio.pause()
  cancelAnimationFrame(frame)
  $('play').innerHTML = icon('play')
  $('play').setAttribute('aria-label', 'Play')
}
async function play(preview = false) {
  if (recording) return status('Stop recording before playing the lesson.')
  if (time >= duration()) select(index === lesson.slides.length - 1 ? 0 : index)
  const id = ++run
  playing = true
  previewing = preview
  $('play').innerHTML = icon('pause')
  $('play').setAttribute('aria-label', 'Pause')
  if (time < transitionLength(slide())) {
    await drawEntrance()
    if (id !== run) return
    render()
  }
  if (tracks[index] && time < slide().audioDuration) {
    try {
      audio.currentTime = time
      audio.playbackRate = +$('speed').value
      await audio.play()
    } catch {
      if (id === run) {
        pause()
        status('Cannot play this audio. Try another recording.')
      }
      return
    }
  }
  if (id !== run) return
  last = performance.now()
  frame = requestAnimationFrame(tick)
}
function tick(now) {
  if (!playing) return
  if (now - last < 1000 / 45) {
    frame = requestAnimationFrame(tick)
    return
  }
  const elapsed = ((now - last) / 1000) * +$('speed').value
  if (tracks[index] && time < slide().audioDuration && !audio.ended) time = audio.currentTime
  else time = (tracks[index] ? Math.max(time, slide().audioDuration) : time) + elapsed
  last = now
  if (previewing && time >= transitionLength(slide())) {
    time = transitionLength(slide())
    pause()
    render(true)
    return
  }
  if (time >= duration()) {
    if (index < lesson.slides.length - 1) {
      const hold = transitionLength(lesson.slides[index + 1]) > 0
      if (hold) {
        if (!slidePicture.hidden && slidePicture.naturalWidth)
          paintPowerPoint(layer, slide(), slidePicture, [], 0, 1)
        else layer.getContext('2d').drawImage(canvas, 0, 0)
      }
      select(index + 1)
      if (hold) layer.hidden = false
      play()
      return
    }
    time = duration()
    pause()
  } else frame = requestAnimationFrame(tick)
  render()
}
$('play').onclick = () => (playing ? pause() : play())
$('prev').onclick = () => select(index - 1)
$('next').onclick = () => select(index + 1)
$('seek').oninput = () => {
  previewing = false
  const pos = locate(lesson.slides, (+$('seek').value / 10000) * total())
  const resume = playing
  if (pos.index !== index) {
    select(pos.index, pos.time)
    if (resume && time < duration()) play()
  } else {
    time = pos.time
    if (tracks[index]) {
      if (time >= slide().audioDuration) audio.pause()
      else if (resume && audio.paused) {
        pause()
        play()
      } else audio.currentTime = time
    }
    last = performance.now()
    render()
  }
}
$('speed').onchange = () => (audio.playbackRate = +$('speed').value)
$('cc').onclick = () => {
  $('caption').hidden = !$('caption').hidden
  $('cc').setAttribute('aria-pressed', !$('caption').hidden)
}
$('mute').onclick = () => {
  audio.muted = !audio.muted
  $('mute').setAttribute('aria-pressed', audio.muted)
  $('mute').innerHTML = icon(audio.muted ? 'muted' : 'sound')
  $('mute').title = audio.muted ? 'Unmute' : 'Mute'
  $('mute').setAttribute('aria-label', $('mute').title)
}
$('full').onclick = async () => {
  try {
    if (document.fullscreenElement) await document.exitFullscreen()
    else await $('player').requestFullscreen()
  } catch {
    status('Fullscreen is unavailable in this browser.')
  }
}
$('present').onclick = () => {
  $('full').click()
  if (!playing) play()
}

function field(id, fn) {
  $(id).oninput = () => change(() => fn(slide(), $(id).value), id)
}
field('title', (s, v) => (s.title = v))
field('slideContent', (s, v) => (s.powerpoint.content = v))
field('example', (s, v) => (s.example = v))
let beforeCorrection
$('narration').onfocus = () => {
  beforeCorrection = { slide: slide(), words: slide().words, offset: slide().timingOffset }
}
$('narration').onblur = () => {
  beforeCorrection = null
}
field('narration', (s, v) => {
  s.narration = v
  delete s.words
  delete s.timingOffset
  if (beforeCorrection?.slide === s && beforeCorrection.words?.length && v.trim()) {
    // Always match against the original timings, not the previous keystroke.
    try {
      const result = matchScript(v, beforeCorrection.words, s.audioDuration ?? s.duration)
      if (result.coverage >= 0.7 && result.words.length >= beforeCorrection.words.length * 0.7) {
        s.words = result.words
        if (beforeCorrection.offset) s.timingOffset = beforeCorrection.offset
      }
    } catch {
      // Substantial rewrites use estimated timings until the next alignment.
    }
  }
})
$('timingOffset').oninput = () => {
  const offset = $('timingOffset').valueAsNumber
  if (Number.isFinite(offset) && Math.abs(offset) <= 30)
    change(() => (slide().timingOffset = offset), 'timingOffset')
}
$('timingOffset').onchange = () => ($('timingOffset').value = slide().timingOffset || 0)
field('code', (s, v) => {
  if (s.text != null && s.code == null) s.text = v
  else s.code = v
  if (!s.cues?.some((c) => c.phrase)) delete s.cues
})
$('readCode').onclick = () => $('codeFile').click()
$('codeFile').onchange = async (e) => {
  const file = e.target.files[0]
  e.target.value = ''
  if (!file) return
  const current = slide()
  const original = $('code').value
  try {
    if (file.size > 64000) throw Error('Paste the function you want to explain from this large file.')
    const code = await file.text()
    if (!code.trim() || code.includes('\0') || code.length > 15000)
      throw Error('Choose a text source file with up to 15,000 characters.')
    if (current !== slide() || original !== $('code').value)
      throw Error('The slide changed. Choose the file again.')
    change(() => {
      current.code = code.replace(/\r\n?/g, '\n')
      delete current.text
      delete current.cues
    })
    status('Code loaded locally. Review your narration and generate a new walkthrough.')
  } catch (error) {
    status(error.message)
  }
}
function editDuration(seconds, field) {
  change(() => {
    slide().duration = seconds
    slide().manualDuration = true
  }, field)
}
$('fitAudio').onclick = () =>
  change(() => {
    slide().duration = slide().audioDuration
    delete slide().manualDuration
  })
$('duration').oninput = () => {
  const n = $('duration').valueAsNumber
  if (Number.isFinite(n) && n >= 0.1) editDuration(n, 'duration')
}
$('duration').onchange = () => ($('duration').value = duration())
$('minus').onclick = () => editDuration(Math.max(0.1, duration() - 1))
$('plus').onclick = () => editDuration(duration() + 1)
function insert(duplicate) {
  structure(() => {
    const s = duplicate
      ? structuredClone(slide())
      : { title: 'New slide', narration: '', type: 'text', duration: 10 }
    lesson.slides.splice(index + 1, 0, s)
    tracks.splice(index + 1, 0, duplicate ? tracks[index] : null)
    return index + 1
  })
  $('tabs').firstElementChild.click()
  $('title').focus()
  $('title').select()
}
$('add').onclick = () => insert(false)
$('duplicate').onclick = () => insert(true)
$('delete').onclick = () =>
  structure(() => {
    tracks.splice(index, 1)
    lesson.slides.splice(index, 1)
    return Math.min(index, lesson.slides.length - 1)
  })
function move(delta) {
  structure(() => {
    for (const list of [tracks, lesson.slides]) list.splice(index + delta, 0, list.splice(index, 1)[0])
    return index + delta
  })
}
$('moveUp').onclick = () => move(-1)
$('moveDown').onclick = () => move(1)
function addScene(s) {
  structure(() => {
    lesson.slides.splice(index + 1, 0, s)
    tracks.splice(index + 1, 0, null)
    return index + 1
  })
  if (matchMedia('(max-width:760px)').matches) $('visual').scrollIntoView({ block: 'center' })
}
$('bstExample').onclick = () => addScene(bstExample())
$('mathExample').onclick = () => addScene(mathExample())
$('continueScene').onclick = () => {
  addScene(continueSlide(slide()))
  status('Final picture copied. Add narration and cues, or generate the next part.')
}
function cueEditor(s) {
  const story = s.animation?.kind === 'story'
  $('walkthrough').hidden = !story && !s.code && !s.cues?.length
  $('continueScene').hidden = !story
  $('walkTitle').textContent = story ? 'Animation cues' : 'Code cues'
  $('cueRows').replaceChildren()
  if ($('walkthrough').hidden) return
  const rows = [...track.steps, ...track.cues]
  const lineCount = (s.code || s.text || '').split('\n').length
  $('cueInfo').textContent = rows.length
    ? (s.words?.length ? 'Aligned to speech' : 'Estimated timing') + ' · Select a phrase to edit'
    : story
      ? 'Add cues to this picture or generate the next part.'
      : 'Link a narration phrase to a line or range.'
  for (const cue of rows) {
    const row = el('div', null, 'cueRow')
    row.cue = cue
    const invalid = cue.time == null || cue.time > s.duration
    const jump = el('button', invalid ? '—' : cue.time.toFixed(1) + 's')
    jump.disabled = invalid
    jump.title = 'Preview this cue'
    jump.onclick = () => {
      pause()
      const next = rows.filter((r) => r.time > cue.time).map((r) => r.time)
      const available = Math.min(s.duration, ...next) - cue.time
      time = cue.time + Math.min(0.55, available * 0.8)
      render()
    }
    const edit = el('button', cue.phrase || 'Timed cue')
    const lines = cue.line ? 'L' + cue.line + (cue.endLine ? '–' + cue.endLine : '') : ''
    const issue = invalid ? 'Check phrase' : (cue.endLine ?? cue.line) > lineCount ? 'Check line' : ''
    edit.title = cue.phrase || 'Edit cue'
    edit.onclick = () => openCue(cue)
    const tag = el('span', issue || lines || cue.actions?.[0]?.op || '', issue ? 'danger' : '')
    row.append(jump, edit, tag)
    $('cueRows').append(row)
  }
}
let editedCue
$('addCue').onclick = () => openCue()
function openCue(cue) {
  editedCue = cue
  dialog('cuePanel', cue ? 'Edit cue' : 'New cue')
  $('confirm').textContent = 'Save cue'
  $('cueError').textContent = ''
  $('removeCue').hidden = !cue
  $('cuePhrase').value = cue?.phrase || ''
  $('cueLine').value = cue?.line ? cue.line + (cue.endLine ? '-' + cue.endLine : '') : ''
  const objects = slide().animation?.objects || []
  $('cueAction').hidden = !objects.length || !!(cue && !cue.actions)
  $('cueObject').replaceChildren(
    ...objects.map((o) => new Option(o.id + ' · ' + (o.label || o.type), o.id)),
  )
  $('cueOp').options[0].textContent = cue?.actions?.length
    ? 'Keep current actions'
    : 'Code highlight only'
  $('existingActions').textContent = cue?.actions?.length
    ? 'Choose a movement to replace ' + cue.actions.map((a) => a.op + ' ' + a.target).join(', ') + '.'
    : ''
  $('cueOp').value = ''
  $('cueValue').value = $('cueX').value = $('cueY').value = ''
  $('cueOp').onchange()
  $('cuePhrase').focus()
}
$('cueOp').onchange = () => {
  const op = $('cueOp').value
  $('cueOptions').hidden = !op
  $('cuePosition').hidden = op !== 'move'
  $('cueText').hidden = op !== 'relabel'
}
function cueList() {
  const s = slide()
  return (editedCue ? editedCue.actions : s.animation?.kind === 'story')
    ? s.animation.steps
    : s.cues || []
}
function applyCues(list) {
  const s = slide()
  if (cueList() === s.animation?.steps) {
    const animation = cleanScene({ ...s.animation, steps: list })
    change(() => (s.animation = animation))
  } else change(() => (s.cues = list))
  $('dialog').close()
}
$('removeCue').onclick = () => applyCues(cueList().filter((_, i) => i !== editedCue.index))
function saveCue() {
  const s = slide(),
    phrase = $('cuePhrase').value.trim()
  const item = { phrase }
  if (!phrase) throw Error('Enter a phrase from the narration.')
  const line = $('cueLine').value.trim()
  if (line) {
    if (!/^\d+(?:\s*[-–]\s*\d+)?$/.test(line)) throw Error('Use a line number or a range like 2-4.')
    const [first, end] = line.split(/[-–]/).map(Number)
    const count = (s.code || s.text || '').split('\n').length
    if (!(s.code || s.text) || first < 1 || (end ?? first) > count || (end ?? first) < first)
      throw Error('Choose lines within the current code.')
    item.line = first
    if (end) item.endLine = end
  }
  if (!$('cueAction').hidden) {
    const op = $('cueOp').value,
      target = $('cueObject').value
    item.actions = editedCue?.actions || []
    if (op) {
      const action = { op, target }
      if (op === 'move')
        Object.assign(action, { x: $('cueX').valueAsNumber, y: $('cueY').valueAsNumber })
      if (op === 'relabel') action.label = $('cueValue').value
      item.actions = [action]
    }
  }
  if (!item.line && !item.actions?.length) throw Error('Choose a code line or movement.')
  const list = cueList().slice()
  if (editedCue) list.splice(editedCue.index, 1)
  // Place new anchors in narration order, including repeated phrases in loops.
  const before = schedule(s, list).filter((c) => c.time != null).length
  const positions = Array.from({ length: list.length + 1 }, (_, i) => list.length - i)
  if (editedCue) positions.unshift(editedCue.index)
  for (const i of positions) {
    const candidate = list.toSpliced(i, 0, item)
    const matches = schedule(s, candidate)
    if (matches[i].time != null && matches.filter((c) => c.time != null).length > before) {
      applyCues(candidate)
      return
    }
  }
  throw Error('Use a matching, unused phrase from the narration.')
}
function sceneEditor(a) {
  $('sceneEditor').hidden = !a || a.kind === 'story'
  if ($('sceneEditor').hidden) return
  const vector = a.kind === 'vectors',
    bars = a.kind === 'bars',
    network = a.kind === 'network'
  const count = vector ? a.vectors.length : network ? 3 : a.items.length
  $('sceneLabel').textContent = vector ? 'Edit vectors' : bars ? 'Edit bars' : 'Edit labels'
  const fields = $('sceneFields')
  fields.replaceChildren()
  const header = el('div', null, 'row')
  for (const name of ['Label', ...(vector ? ['X', 'Y'] : bars ? ['Value'] : [])])
    header.append(el('span', name))
  fields.append(header)
  for (let i = 0; i < count; i++) {
    const row = el('div', null, 'row')
    const input = (label, value, update, numeric = false) => {
      const node = el('input')
      node.type = numeric ? 'number' : 'text'
      if (!numeric) node.maxLength = 90
      if (numeric) {
        node.step = 'any'
        if (bars) node.min = 0
      }
      node.value = value
      node.setAttribute('aria-label', label + ' ' + (i + 1))
      node.oninput = () => {
        if (numeric && (!node.validity.valid || node.value === '')) return
        value = numeric ? node.valueAsNumber : node.value
        change(() => update(value), 'scene-' + label + i)
      }
      node.onblur = () => {
        if (numeric && (node.value === '' || !node.validity.valid)) node.value = value
      }
      row.append(node)
    }
    input('Label', a.items[i] ?? 'Layer ' + (i + 1), (v) => (a.items[i] = v.slice(0, 90)))
    if (vector)
      for (const [j, axis] of ['X', 'Y'].entries())
        input(axis, a.vectors[i][j], (v) => (a.vectors[i][j] = v), true)
    if (bars) input('Value', a.values[i], (v) => (a.values[i] = v), true)
    if (!network) {
      const remove = el('button')
      remove.innerHTML = icon('close')
      remove.setAttribute('aria-label', 'Remove item ' + (i + 1))
      remove.disabled = count === 1
      remove.onclick = () =>
        change(() => {
          a.items.splice(i, 1)
          if (vector) a.vectors.splice(i, 1)
          if (bars) a.values.splice(i, 1)
        })
      row.append(remove)
    }
    fields.append(row)
  }
  $('addItem').hidden = network || count >= 6
  $('addItem').onclick = () =>
    change(() => {
      a.items.push('Item ' + (count + 1))
      if (vector) a.vectors.push([1, 1])
      if (bars) a.values.push(1)
    })
}
function setAnimation(s, a) {
  $('animationResult').hidden = true
  change(() => {
    if (a) s.animation = a
    else {
      delete s.animation
      s.type = s.code ? 'code' : 'text'
    }
  })
}
templates($('templates'), (kind) => {
  if (kind === (slide().animation?.kind || 'none')) return
  setAnimation(slide(), kind === 'none' ? null : infer(slide(), kind))
})
$('localFallback').onclick = $('autoAnimate').onclick = () => setAnimation(slide(), infer(slide()))
$('allAnimate').onclick = () => {
  $('animationResult').hidden = true
  change(() =>
    lesson.slides.forEach((s) => {
      if (!s.powerpoint) s.animation = infer(s)
    }),
  )
  status('Local templates applied. Review illustrative values before presenting.')
}
for (const b of $('tabs').children)
  b.onclick = () => {
    for (const t of $('tabs').children) {
      t.setAttribute('aria-pressed', t === b)
      $(t.dataset.tab).hidden = t !== b
    }
  }
let jsonDirty = false
$('editor').oninput = () => (jsonDirty = true)
$('resetJSON').onclick = () => {
  jsonDirty = false
  $('editor').value = JSON.stringify(editableLesson(), null, 2)
}
$('apply').onclick = () => {
  try {
    const data = validate(restorePictures(JSON.parse($('editor').value)))
    jsonDirty = false
    load(data)
    status('Lesson applied. You can undo to restore the previous version.')
  } catch (e) {
    status(e.message)
  }
}
function closeMenus(except) {
  for (const b of document.querySelectorAll('.popup>button')) {
    const show = b === except && $(b.getAttribute('aria-controls')).hidden
    $(b.getAttribute('aria-controls')).hidden = !show
    b.setAttribute('aria-expanded', show)
  }
}
document.addEventListener('click', (e) => closeMenus(e.target.closest('.popup>button')))
document.addEventListener('keydown', (ev) => {
  if (ev.key === 'Escape') closeMenus()
  if ($('dialog').open || $('movieDialog').open || ev.target.matches('input,textarea,select,summary'))
    return
  if ((ev.ctrlKey || ev.metaKey) && ev.key.toLowerCase() === 'z') {
    ev.preventDefault()
    $(ev.shiftKey ? 'redo' : 'undo').click()
  } else if (ev.code === 'Space' && !ev.target.closest('button')) {
    ev.preventDefault()
    $('play').click()
  }
})
function dialog(panel, title) {
  pause()
  for (const node of $('form').querySelectorAll('section')) node.hidden = node.id !== panel
  $('dialogTitle').textContent = title
  $('confirm').textContent = 'Done'
  $('dialog').showModal()
}
$('settings').onclick = $('access').onclick = () => dialog('credentials', 'Studio settings')
function accessResult(message, error = false) {
  $('accessResult').textContent = message
  $('accessResult').classList.toggle('danger', error)
}
$('token').oninput = () => {
  accessResult('Verification uses no API credits.')
  clearVoices()
}
$('verifyToken').onclick = async () => {
  const token = $('token').value.trim()
  if (!token) {
    accessResult('Paste the token value first.', true)
    $('token').focus()
    return
  }
  $('verifyToken').disabled = true
  accessResult('Verifying…')
  try {
    const res = await api('access', {})
    if (res.status !== 204) throw Error('Verification unavailable. Refresh the studio and try again.')
    if ($('token').value.trim() === token) accessResult('Token verified. Click Done to continue.')
  } catch (error) {
    if ($('token').value.trim() === token) accessResult(error.message, true)
  } finally {
    $('verifyToken').disabled = false
  }
}
$('rename').onclick = () => {
  dialog('renamePanel', 'Rename lesson')
  $('name').value = lesson.title
  $('name').select()
}
$('showTranscript').onclick = () => {
  $('transcript').textContent = lesson.slides
    .map((s, i) => i + 1 + '. ' + s.title + '\n' + s.narration)
    .join('\n\n')
  dialog('transcript', 'Full transcript')
}
$('close').onclick = () => $('dialog').close()
$('form').onsubmit = (ev) => {
  if (!$('cuePanel').hidden) {
    ev.preventDefault()
    try {
      saveCue()
    } catch (error) {
      $('cueError').textContent = error.message
    }
    return
  }
  if (!$('blank').hidden) startLesson()
  if (!$('renamePanel').hidden) {
    const name = $('name').value.trim()
    if (!name) {
      ev.preventDefault()
      $('name').focus()
      return
    }
    change(() => (lesson.title = name))
  }
}
function download(blob, name) {
  const link = el('a')
  link.href = URL.createObjectURL(blob)
  link.download = name
  link.click()
  setTimeout(() => URL.revokeObjectURL(link.href), 5000)
}
const audioName = (blob, i) =>
  'slide-' +
  (i + 1) +
  '.' +
  ({ mpeg: 'mp3', mp4: 'm4a', 'x-wav': 'wav' }[blob.type.split(/[\/;]/)[1]] ||
    blob.type.split(/[\/;]/)[1] ||
    'webm')
$('exportAudio').onclick = () => download(tracks[index], audioName(tracks[index], index))
let exportController, movieUrl
const videoDialog = $('movieDialog')
function closeMovie() {
  if (exportController) {
    exportController.abort()
    $('movieStatus').textContent = 'Cancelling…'
    return
  }
  videoDialog.close()
}
videoDialog.oncancel = (ev) => {
  ev.preventDefault()
  closeMovie()
}
videoDialog.onclose = () => {
  if (movieUrl) URL.revokeObjectURL(movieUrl)
  movieUrl = null
  $('movieDownload').removeAttribute('href')
}
$('movieClose').onclick = $('movieCancel').onclick = closeMovie
$('exportMovie').onclick = () => {
  if (recording) return status('Stop recording before exporting.')
  if (cleaning.size || aligning.size || scripting)
    return status('Wait for audio and script processing to finish before exporting.')
  pause()
  const count = lesson.slides.length
  const missing = count - tracks.filter(Boolean).length
  const cuts = lesson.slides.flatMap((s, i) =>
    tracks[i] && s.audioDuration > s.duration + 0.001 ? [i + 1] : [],
  )
  $('movieSummary').textContent =
    count + (count === 1 ? ' slide' : ' slides') + ' · ' + format(Math.round(total())) + ' · 30 fps'
  $('movieNotice').textContent = [
    missing === count
      ? 'No recordings attached. This video will be silent.'
      : missing
        ? missing +
          (missing === 1 ? ' slide has' : ' slides have') +
          ' no recording and will play silently.'
        : '',
    cuts.length
      ? 'Audio ends early on ' +
        (cuts.length === 1 ? 'slide ' : 'slides ') +
        cuts.join(', ') +
        '. Use Fit to recording to include the full voice track.'
      : '',
  ]
    .filter(Boolean)
    .join(' ')
  $('movieCaptions').checked = !$('caption').hidden
  $('directLabel').hidden = typeof window.showSaveFilePicker !== 'function'
  $('directSave').checked = !$('directLabel').hidden && total() >= 300
  $('movieStatus').textContent = ''
  $('movieStatus').classList.remove('danger')
  $('movieProgress').hidden = $('movieDownload').hidden = true
  $('movieStart').hidden = $('movieSettings').hidden = false
  $('movieCancel').textContent = 'Cancel'
  videoDialog.showModal()
}
$('movieStart').onclick = async () => {
  if (exportController) return
  const controller = (exportController = new AbortController())
  const { signal } = controller
  const name =
    (lesson.title
      .replace(/[\\/:*?"<>|]/g, '-')
      .trim()
      .slice(0, 130) || 'Lesson') + '.mp4'
  const message = $('movieStatus')
  message.textContent = 'Preparing the video encoder…'
  message.classList.remove('danger')
  $('movieStart').hidden = $('movieSettings').hidden = true
  $('movieProgress').hidden = false
  $('movieBar').value = 0
  $('movieSlide').textContent = ''
  try {
    const fileHandle = $('directSave').checked
      ? await window.showSaveFilePicker({
          suggestedName: name,
          types: [{ description: 'MP4 video', accept: { 'video/mp4': ['.mp4'] } }],
        })
      : null
    signal.throwIfAborted()
    const copy = historySnapshot()
    const result = await renderMovie(copy.lesson, copy.tracks, {
      fileHandle,
      signal,
      height: Number($('resolution').value),
      withCaptions: $('movieCaptions').checked,
      progress(i, fraction, finishing) {
        if (signal.aborted) return
        $('movieSlide').textContent =
          'Slide ' +
          (i + 1) +
          ' of ' +
          copy.lesson.slides.length +
          ' · ' +
          (copy.lesson.slides[i].title || 'Untitled')
        $('movieBar').value = fraction * 100
        message.textContent = finishing
          ? 'Finishing the MP4…'
          : 'Exporting · ' + Math.floor(fraction * 100) + '%'
      },
    })
    if (result) {
      const link = $('movieDownload')
      link.href = movieUrl = URL.createObjectURL(result)
      link.download = name
      link.hidden = false
      link.click()
    }
    message.textContent = result
      ? 'MP4 ready · ' + (result.size / 1000000).toFixed(1) + ' MB'
      : 'MP4 saved to disk.'
    $('movieCancel').textContent = 'Done'
  } catch (error) {
    if (signal.aborted || error.name === 'AbortError') videoDialog.close()
    else {
      message.classList.add('danger')
      message.textContent = error.message || 'Could not export the video. Try 720p.'
      $('movieProgress').hidden = true
      $('movieStart').hidden = $('movieSettings').hidden = false
    }
  } finally {
    exportController = null
  }
}
function saveJSON(data, name) {
  download(new Blob([JSON.stringify(data, null, 2)], { type: 'application/json' }), name)
}
$('save').onclick = () => saveJSON(lesson, 'lesson.json')
$('bundle').onclick = async () => {
  try {
    const data = structuredClone(lesson)
    data.audio = await Promise.all(tracks.map(encodeAudio))
    saveJSON(data, 'lesson-with-audio.json')
  } catch {
    status('Audio export failed. Export the lesson and audio separately.')
  }
}
async function openDeck(file, notesOnly = false) {
  const before = revision
  $('importBtn').disabled = $('upgradeDeck').disabled = $('loadNotes').disabled = true
  status('Loading the PowerPoint reader… The first import may take a minute.', true)
  try {
    const { readPowerPoint } = await import('./pptx-bundle.js').catch(() => {
      throw Error('Could not load the PowerPoint reader. Check your connection and try again.')
    })
    const deck = await readPowerPoint(
      file,
      (i, n) => status('Reading PowerPoint slide ' + i + ' of ' + n + '…', true),
      notesOnly,
    )
    if (before !== revision || recording)
      throw Error('Lesson changed while opening the presentation. Import again when ready.')
    return notesOnly ? deck : validate(deck)
  } finally {
    $('importBtn').disabled = $('upgradeDeck').disabled = $('loadNotes').disabled = false
  }
}
$('upgradeDeck').onclick = () => $('originalDeck').click()
$('loadNotes').onclick = () => $('notesFile').click()
$('notesFile').onchange = $('originalDeck').onchange = async (e) => {
  const file = e.target.files[0]
  e.target.value = ''
  if (!file) return
  try {
    const notesOnly = e.target === $('notesFile')
    const deck = await openDeck(file, notesOnly)
    const originals = lesson.slides.filter((s) => s.powerpoint)
    if (
      originals.length !== deck.slides.length ||
      originals.some((s, i) => s.powerpoint.content !== deck.slides[i].powerpoint.content)
    )
      throw Error('The deck does not match the current slide text and order. Your lesson is unchanged.')
    const fill = originals.map(
      (s, i) => !s.narration.trim() && !s.words?.length && deck.slides[i].narration,
    )
    const count = fill.filter(Boolean).length
    if (notesOnly && !count)
      return status('No speaker notes found for blank scripts. Existing narration kept.')
    change(() => {
      originals.forEach((s, i) => {
        if (fill[i]) applyScript(s, fill[i])
        if (notesOnly) return
        s.powerpoint = deck.slides[i].powerpoint
        delete s.revealEnabled
        delete s.fixedSteps
        delete s.marks
        delete s.fixedMarks
      })
      time = 0
    })
    status(
      notesOnly
        ? 'Filled ' + count + ' blank scripts from speaker notes.'
        : 'PowerPoint previews updated. Existing scripts and recordings kept.',
    )
  } catch (error) {
    status(error.message)
  }
}
$('importBtn').onclick = () => $('import').click()
$('import').onchange = async (e) => {
  const file = e.target.files[0]
  e.target.value = ''
  if (!file) return
  try {
    if (/\.pptx$/i.test(file.name)) {
      const deck = await openDeck(file)
      jsonDirty = false
      $('scriptProgress').textContent = ''
      $('scriptProvider').value = animationProvider.value
      $('includeImage').checked = false
      $('scriptProvider').onchange()
      load(deck)
      $('tabs').firstElementChild.click()
      $('content').parentElement.scrollTop = 0
      const count = deck.slides.filter((s) => s.narration.trim()).length
      status(
        deck.slides.length +
          ' slides imported. ' +
          (count
            ? count + ' with speaker notes as narration.'
            : 'No speaker notes found. You can generate scripts.'),
      )
      return
    }
    const data = JSON.parse(await file.text()),
      parsed = parseFile(data, file.name)
    const media = parsed.slides.map((_, i) => decodeAudio(data.audio?.[i]))
    jsonDirty = false
    load(parsed, media)
    status('Lesson imported.')
  } catch (err) {
    status(err.message)
  } finally {
    $('importBtn').disabled = false
  }
}
// Capture the original slide object. A pending recording or request can outlive a selection.
function target(s) {
  const i = lesson.slides.indexOf(s)
  if (i < 0) throw Error('The original slide was replaced. Try again.')
  return i
}
function audioControls() {
  const s = slide(),
    blob = tracks[index],
    clean = cleaning.has(s),
    busy = aligning.has(s)
  $('cleanAudio').disabled = !blob || busy || clean
  $('cleanAudio').textContent = clean
    ? 'Reducing noise…'
    : originalAudio.has(blob)
      ? 'Restore original audio'
      : 'Reduce background noise'
  $('noiseProgress').hidden = !clean
  $('noiseProgress').textContent = clean ? 'Reducing noise on this device…' : ''
  $('align').disabled = $('syncSpeech').disabled = !blob || busy || clean
  $('alignMode').disabled = $('speechLanguage').disabled = busy
  $('languagePanel').hidden = $('alignMode').value === 'forced'
  $('alignHint').textContent =
    $('alignMode').value === 'forced'
      ? 'Sends your recording and exact script to ElevenLabs. Use when you read the script closely. May use credits.'
      : ($('alignMode').value === 'spoken'
          ? 'Replaces the written script with speech. '
          : 'Keeps existing narration and fills blank scripts. ') +
        'Sends audio to OpenAI. Long files may use multiple paid requests.'
}
$('alignMode').onchange = audioControls
async function processAudio(s, blob) {
  if (!blob || cleaning.has(s)) return
  cleaning.add(s)
  audioControls()
  const original = originalAudio.get(blob)
  try {
    const next = original || (await reduceNoise(blob))
    const i = target(s)
    if (tracks[i] !== blob) return
    if (!original) originalAudio.set(next, blob)
    structure(() => {
      tracks[i] = next
      return index
    })
    status((original ? 'Original audio restored' : 'Noise reduced') + ' on slide ' + (i + 1) + '.')
  } catch {
    status('Noise reduction failed. The original audio is still attached. Try a shorter WAV or MP3.')
  } finally {
    cleaning.delete(s)
    audioControls()
  }
}
$('cleanAudio').onclick = () => processAudio(slide(), tracks[index])
async function attach(s, blob, marks, clean = false) {
  const probe = new Audio(),
    src = URL.createObjectURL(blob)
  try {
    await new Promise((resolve, reject) => {
      const timer = setTimeout(() => reject(Error('Could not read the audio duration.')), 15000)
      const finish = () => {
        clearTimeout(timer)
        resolve()
      }
      probe.onloadedmetadata = () => {
        if (Number.isFinite(probe.duration)) finish()
        else {
          probe.onseeked = finish
          probe.currentTime = 1e10
        }
      }
      probe.onerror = () => {
        clearTimeout(timer)
        reject(Error('This audio file could not be played.'))
      }
      probe.src = src
    })
    if (!Number.isFinite(probe.duration) || probe.duration <= 0)
      throw Error('Could not determine the audio duration.')
    const i = target(s)
    structure(() => {
      tracks[i] = blob
      s.audioDuration = probe.duration
      if (!s.manualDuration) s.duration = probe.duration
      if (marks?.length > 1) {
        s.marks = marks
        delete s.fixedMarks
      } else if (!s.fixedMarks) delete s.marks
      delete s.words
      delete s.timingOffset
      return index
    })
    status(
      'Audio attached to slide ' +
        (i + 1) +
        (marks?.length > 1 ? ' with your reveal times.' : '. Use Voice to align captions.'),
    )
    if (clean) await processAudio(s, blob)
  } finally {
    URL.revokeObjectURL(src)
  }
}
$('detach').onclick = () =>
  structure(() => {
    tracks[index] = null
    delete slide().audioDuration
    delete slide().words
    delete slide().timingOffset
    return index
  })
$('upload').onclick = () => $('audioFile').click()
$('audioFile').onchange = async (e) => {
  const file = e.target.files[0]
  e.target.value = ''
  if (file)
    try {
      await attach(slide(), file, undefined, $('autoNoise').checked)
    } catch (e) {
      status(e.message)
    }
}
let recorder
function updateLive() {
  const steps = parts(live.slide),
    next = live.steps[live.cursor]
  $('recordStep').textContent =
    live.cursor +
    ' / ' +
    live.steps.length +
    ' · ' +
    (steps[next] ? 'Next: ' + steps[next].label : 'All steps shown')
  $('nextReveal').disabled = next == null
  drawReveals(true)
}
$('nextReveal').onclick = () => {
  if (!live || live.slide !== slide() || live.cursor >= live.steps.length) return
  const index = live.steps[live.cursor++]
  while (live.marks.length < index) live.marks.push(null)
  live.marks.push((performance.now() - live.start) / 1000)
  updateLive()
}
function stopRecording() {
  recording = false
  prompter.stop()
  live = null
  $('recordSteps').hidden = true
  $('revealOn').disabled = false
  $('record').disabled = false
  if (slide().powerpoint) revealEditor(slide())
  render(true)
  $('record').classList.remove('recording')
  $('record').innerHTML = icon('mic') + 'Record'
}
$('record').onclick = async () => {
  if (recording) {
    $('record').disabled = true
    recorder.stop()
    return
  }
  let stream
  try {
    if (!navigator.mediaDevices?.getUserMedia || !window.MediaRecorder)
      throw Error('Recording needs HTTPS or localhost and microphone support.')
    pause()
    $('record').disabled = true
    const s = slide()
    const clean = $('autoNoise').checked
    stream = await navigator.mediaDevices.getUserMedia({
      audio: clean ? { echoCancellation: true, noiseSuppression: true } : true,
    })
    const rec = new MediaRecorder(stream),
      parts = []
    if (s !== slide()) throw Error('Slide changed. Press Record on the selected slide.')
    recorder = rec
    rec.ondataavailable = (e) => parts.push(e.data)
    rec.onstop = async () => {
      stream.getTracks().forEach((t) => t.stop())
      const marks = live?.marks
      stopRecording()
      try {
        await attach(s, new Blob(parts, { type: rec.mimeType }), marks, clean)
      } catch (e) {
        status(e.message)
      }
    }
    rec.start()
    $('status').hidden = true
    recording = true
    layer.hidden = true
    if (enabled(s)) {
      live = { slide: s, start: performance.now(), marks: [0], steps: timedSteps(s), cursor: 0 }
      revealEditor(s)
      $('revealOn').disabled = true
      $('recordSteps').hidden = !live.steps.length
      time = 0
      render(true)
      updateLive()
    }
    $('record').classList.add('recording')
    $('record').innerHTML = icon('mic') + 'Stop'
    prompter.begin(s)
  } catch (e) {
    stream?.getTracks().forEach((t) => t.stop())
    stopRecording()
    status(e.message)
  } finally {
    $('record').disabled = false
  }
}
async function api(path, body) {
  const token = $('token').value.trim()
  if (!token) {
    dialog('credentials', 'Studio access required')
    $('token').focus()
    throw Error('Enter your studio token, then retry the action.')
  }
  const form = body instanceof FormData
  const res = await fetch('/api/' + path, {
    method: 'POST',
    headers: {
      Authorization: 'Bearer ' + token,
      ...(form ? {} : { 'Content-Type': 'application/json' }),
    },
    body: form ? body : JSON.stringify(body),
  })
  if (res.status === 401)
    throw Error(
      'Token mismatch. Copy the current STUDIO_TOKEN value from Vercel Production. Redeploy if you changed it.',
    )
  if (!res.ok)
    throw Error(
      res.status === 404 || res.status === 405
        ? 'This action needs the Vercel API.'
        : (await res.text()).slice(0, 260) || 'Provider request failed.',
    )
  return res
}
let scripting = false,
  stopScripts = false
const needsScript = (s, i) => !!s.powerpoint && !s.narration.trim() && !tracks[i]
function deckControls() {
  const deck = lesson.slides.filter((s) => s.powerpoint)
  const written = deck.filter((s) => s.narration.trim()).length
  const recorded = tracks.filter((blob, i) => blob && lesson.slides[i]?.powerpoint).length
  $('deckCount').textContent = written + ' / ' + deck.length + ' scripts · ' + recorded + ' recorded'
  $('writeDeck').disabled = scripting || !lesson.slides.some(needsScript)
  $('writeOne').disabled = scripting || !needsScript(slide(), index)
  $('useText').disabled = $('writeOne').disabled || !slide().powerpoint?.content.trim()
  $('stopScripts').hidden = !scripting
  for (const id of ['scriptProvider', 'scriptLanguage', 'includeImage']) $(id).disabled = scripting
}
$('scriptProvider').onchange = () => {
  $('includeLabel').hidden = $('scriptProvider').value !== 'openai'
  $('includeImage').checked = false
}
$('useText').onclick = () => change(() => applyScript(slide(), slide().powerpoint.content.trim()))
$('stopScripts').onclick = () => {
  stopScripts = true
}
$('writeDeck').onclick = () => writeScripts(false)
$('writeOne').onclick = () => writeScripts(true)
async function writeScripts(single) {
  if (scripting) return
  const provider = $('scriptProvider').value,
    language = $('scriptLanguage').value.trim()
  const withImage = provider === 'openai' && $('includeImage').checked
  const queue = lesson.slides.filter((s, i) => needsScript(s, i) && (!single || i === index))
  const progress = $('scriptProgress')
  progress.classList.remove('danger')
  scripting = true
  stopScripts = false
  deckControls()
  let done = 0,
    skipped = 0,
    position = 0
  try {
    for (const s of queue) {
      if (stopScripts) break
      const i = target(s)
      position = i + 1
      const { content, image } = s.powerpoint
      if (!needsScript(s, i) || (!content.trim() && !withImage)) {
        skipped++
        continue
      }
      progress.textContent =
        'Writing slide ' + position + ' · ' + done + ' of ' + queue.length + ' scripts saved'
      const body = { mode: 'script', provider, language, position, title: s.title, content }
      if (s.powerpoint.frames?.length)
        body.points = s.powerpoint.frames.map((p) =>
          content.includes(p.label) || ['Picture', 'Diagram'].includes(p.label)
            ? p.label
            : 'Visual step',
        )
      if (withImage) body.image = image
      const data = await (await api('animate', body)).json()
      if (typeof data.narration !== 'string' || !data.narration.trim())
        throw Error('Missing narration. Try again.')
      const current = target(s)
      if (!needsScript(s, current) || s.powerpoint.content !== content || s.title !== body.title) {
        skipped++
        continue
      }
      // Do not interrupt an author editing or recording another slide.
      remember()
      applyScript(s, data.narration.trim())
      if (data.anchors?.length === body.points?.length && data.anchors) s.anchors = data.anchors
      else delete s.anchors
      if (index === current) {
        pause()
        time = 0
        sync()
      } else {
        $('chapters').children[current].replaceWith(chapter(s, current))
        if (!jsonDirty) $('editor').value = JSON.stringify(editableLesson(), null, 2)
        $('undo').disabled = false
        $('redo').disabled = true
        render()
      }
      deckControls()
      await persist()
      done++
    }
    progress.textContent =
      (stopScripts ? 'Stopped. ' : '') +
      done +
      ' scripts added.' +
      (skipped
        ? ' Skipped ' + skipped + ' edited or empty slides. Add slide text or use OpenAI with images.'
        : '')
  } catch (error) {
    progress.classList.add('danger')
    progress.textContent =
      'Slide ' + position + ' · ' + error.message + ' ' + done + ' scripts added. Retry to resume.'
  } finally {
    scripting = false
    deckControls()
  }
}
function voiceResult(message = '', error = false) {
  $('voiceResult').textContent = message
  $('voiceResult').hidden = !message
  $('voiceResult').classList.toggle('danger', error)
}
function provider(button, fn) {
  let busy = false
  const isVoice = ['generate', 'clone', 'loadVoices', 'moreVoices'].includes(button)
  const b = $(button)
  b.onclick = async () => {
    if (busy) return
    busy = true
    const label = b.innerHTML
    b.disabled = true
    b.textContent = 'Working…'
    if (isVoice) voiceResult()
    if (button === 'aiAnimate') $('animationResult').hidden = true
    const original = slide()
    try {
      await fn(original, tracks[index])
    } catch (err) {
      if (isVoice) voiceResult(err.message, true)
      else if (button === 'aiAnimate' && original === slide()) {
        $('animationError').textContent = err.message
        $('animationResult').hidden = false
        $('animationResult').scrollIntoView({ block: 'nearest' })
      } else status(err.message)
    } finally {
      busy = false
      b.innerHTML = label
      b.disabled = button === 'clone' && !tracks[index]
    }
  }
}
function uploadAudio(blob, key, consent = false) {
  if (!blob) throw Error('Attach audio first.')
  if (blob.size >= 4000000) throw Error('Use audio under 4 MB for this service.')
  const form = new FormData()
  form.append(key, blob, audioName(blob, index))
  if (consent) form.append('consent', 'true')
  return form
}
function consent() {
  if (!$('consent').checked) throw Error('Confirm that you have permission to use this voice.')
}
let voiceCursor = null
function clearVoices() {
  voiceCursor = null
  $('voicePicker').hidden = true
  $('voiceList').replaceChildren()
  voiceResult()
}
async function listVoices(cursor) {
  const token = $('token').value
  const data = await (await api('voices', { cursor })).json()
  if ($('token').value !== token) return
  const select = $('voiceList')
  if (!cursor) select.replaceChildren(new Option('Choose a voice…', ''))
  const existing = new Set(Array.from(select.options, (option) => option.value))
  for (const v of data.voices.sort((a, b) => Number(b.isDefault) - Number(a.isDefault))) {
    if (existing.has(v.id)) continue
    select.add(new Option(v.name + (v.isDefault ? ' · Default' : ''), v.id))
    existing.add(v.id)
  }
  voiceCursor = data.cursor
  $('moreVoices').hidden = !voiceCursor
  $('voicePicker').hidden = false
  const id = $('voice').value.trim()
  select.value = existing.has(id) ? id : ''
  if (existing.size === 1) voiceResult('No voices returned. Enter an authorized voice ID manually.')
  else if (id && !select.value)
    voiceResult('The current ID is outside this list. Choose a listed voice to try it instead.')
}
provider('loadVoices', () => listVoices(null))
provider('moreVoices', () => listVoices(voiceCursor))
$('voiceList').onchange = () => {
  if ($('voiceList').value) $('voice').value = $('voiceList').value
  $('consent').checked = false
  voiceResult()
}
$('voice').oninput = () => {
  $('voiceList').value = ''
  $('consent').checked = false
  voiceResult()
}
provider('generate', async (s) => {
  consent()
  const voiceId = $('voice').value.trim(),
    text = s.narration.trim()
  if (!voiceId || !text) throw Error('Enter a voice ID and narration first.')
  const res = await api('voice', { voiceId, text, model: $('voiceModel').value, consent: true })
  await attach(s, await res.blob())
})
provider('clone', async (s, blob) => {
  consent()
  const data = await (await api('clone', uploadAudio(blob, 'sample', true))).json()
  if (!data.voice_id) throw Error('The provider did not return a voice ID.')
  $('voice').value = data.voice_id
  $('voiceList').value = ''
  voiceResult(
    data.requires_verification
      ? 'Voice created. Complete verification in ElevenLabs before generating narration.'
      : 'Voice created. The new ID is ready to use.',
  )
})
async function alignRecording(syncReveals) {
  const s = slide(),
    blob = tracks[index],
    script = s.narration
  if (!blob || aligning.has(s) || cleaning.has(s)) return
  const mode = syncReveals ? 'script' : $('alignMode').value
  const forced = mode === 'forced',
    language = $('speechLanguage').value
  const button = $(syncReveals ? 'syncSpeech' : 'align'),
    label = button.innerHTML
  function feedback(message, error = false) {
    if (s !== slide() || syncReveals) return status(message)
    $('alignStatus').hidden = false
    $('alignStatus').textContent = message
    $('alignStatus').classList.toggle('danger', error)
  }
  function checkSource() {
    if (tracks[target(s)] !== blob || s.narration !== script)
      throw Error('Audio or script changed. Align again.')
  }
  aligning.add(s)
  audioControls()
  button.textContent = 'Aligning…'
  try {
    if (forced && !script.trim())
      throw Error('Write or import the spoken script first, or use OpenAI to transcribe.')
    const files = await speechFiles(blob)
    if (forced && files.length > 1)
      throw Error('Use an MP3 under 3.9 MB or shorten the recording for forced alignment.')
    const transcript = [],
      spoken = []
    for (const [i, { file, offset }] of files.entries()) {
      checkSource()
      button.textContent =
        files.length > 1 ? 'Aligning ' + (i + 1) + ' / ' + files.length + '…' : 'Aligning…'
      const form = uploadAudio(file, 'audio')
      if (forced) form.append('text', script)
      else if (language) form.append('language', language)
      const result = await (await api(forced ? 'align?provider=elevenlabs' : 'align', form)).json()
      const words = cleanWords(result.words, (files[i + 1]?.offset ?? s.audioDuration) - offset)
      if (!words.length) throw Error('No speech timings returned. Check the recording and language.')
      transcript.push(result.text)
      for (const w of words) spoken.push({ ...w, start: w.start + offset, end: w.end + offset })
    }
    checkSource()
    const preserve = mode !== 'spoken' && !!script.trim()
    const narration = preserve ? script : transcript.join(' ').trim()
    let words = spoken,
      coverage = 1
    if (preserve) ({ words, coverage } = matchScript(script, spoken, s.audioDuration))
    else {
      // Include the transcript's punctuation when its tokenization matches.
      try {
        words = matchScript(narration, spoken, s.audioDuration).words
      } catch {}
    }
    change(() => {
      s.narration = narration
      s.words = words
      delete s.timingOffset
      if (syncReveals) {
        delete s.marks
        delete s.fixedMarks
      }
      if (!preserve) delete s.anchors
      if (slide() === s) time = 0
    })
    feedback(
      preserve
        ? 'Script kept. ' +
            Math.round(coverage * 100) +
            '% of script words matched.' +
            (coverage < 1 ? ' Review estimated timings for unmatched words.' : '')
        : 'Transcript and word timings saved.',
    )
  } catch (error) {
    feedback(error.message, true)
  } finally {
    aligning.delete(s)
    button.innerHTML = label
    audioControls()
  }
}
$('align').onclick = () => alignRecording(false)
$('syncSpeech').onclick = () => alignRecording(true)
const animationProvider = $('animationProvider')
const preference = 'ledmi.animationProvider'
function updateProvider() {
  $('animationResult').hidden = true
  const name = animationProvider.value === 'nvidia' ? 'NVIDIA' : 'OpenAI'
  $('aiAnimate').innerHTML = icon('spark') + 'Generate with ' + name
  $('aiAnimate').title =
    'Send this slide’s title, narration, code, example input and continued objects to ' + name
}
try {
  if (localStorage.getItem(preference) === 'nvidia') animationProvider.value = 'nvidia'
} catch {
  // Private browsing can restrict local preferences.
}
updateProvider()
animationProvider.onchange = () => {
  updateProvider()
  try {
    localStorage.setItem(preference, animationProvider.value)
  } catch {
    status('Provider selected for this session.')
  }
}
provider('aiAnimate', async (s, originalAudio) => {
  if (tracks[index] && !s.narration.trim())
    throw Error('Transcribe & align the recording in Voice before generating.')
  animationProvider.disabled = true
  try {
    const payload = () => ({
      provider: animationProvider.value,
      title: s.title,
      narration: s.narration,
      code: s.code || '',
      example: s.example || undefined,
      initial: s.animation?.continued ? s.animation.objects : undefined,
    })
    const before = JSON.stringify(payload())
    const previous = s.animation
    const result = await (await api('animate', payload())).json()
    const scene = cleanScene({
      ...result,
      startLine: previous?.startLine,
      startEndLine: previous?.startEndLine,
    })
    const i = target(s)
    if (before !== JSON.stringify(payload()) || previous !== s.animation || tracks[i] !== originalAudio)
      throw Error('The slide changed during generation. Generate again to use your edits.')
    change(() => {
      if (scene.kind === 'story') {
        if (!s.narration.trim() && result.narration && !tracks[i]) {
          s.narration = result.narration
          if (!s.manualDuration)
            s.duration = Math.max(
              6,
              Math.ceil(s.narration.split(/\s+/).length / 2.3),
              scene.steps.length * 2,
            )
          delete s.words
        }
        delete s.cues
        if (slide() === s) time = 0
      }
      s.animation = scene
    })
    status('AI scene generated. Review the example and cues before presenting.')
  } finally {
    animationProvider.disabled = false
  }
})
await document.fonts.ready
try {
  const data = await draft()
  if (data) {
    restore(data)
    saved()
  } else {
    select(0)
    persist()
  }
} catch {
  select(0)
  saved('Unsaved')
  status('Could not open the browser draft. Export to keep your changes.')
}
