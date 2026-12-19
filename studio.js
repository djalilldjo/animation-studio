import { icon, templates } from './icons.js'
import { paint, infer, cleanScene } from './animation.js'
import { demo, validate, parseFile, locate, caption, draft, encodeAudio, decodeAudio } from './lesson.js'

const $ = (id) => document.getElementById(id)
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
function status(message) {
  $('status').textContent = message
  $('status').hidden = false
  clearTimeout(statusTimer)
  statusTimer = setTimeout(() => ($('status').hidden = true), 4800)
}
function saved(message) {
  $('saved').innerHTML = message ? '' : icon('saved')
  $('saved').append(message || 'Saved locally')
}
function snapshot() {
  return { lesson, tracks, index }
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
    undo.push(structuredClone(snapshot()))
    if (undo.length > 40) undo.shift()
    redo.length = 0
  }
  editing = field
}
document.addEventListener('focusout', () => (editing = null))
function restore(data) {
  lesson = validate(data.lesson)
  tracks = data.tracks
  select(data.index)
}
function historyStep(from, to) {
  if (!from.length) return
  to.push(structuredClone(snapshot()))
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
    return 0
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
function chapter(s, i) {
  const b = el('button', null, 'chapter')
  b.setAttribute('aria-current', i === index)
  b.setAttribute('aria-label', 'Slide ' + (i + 1) + ', ' + (s.title || 'Untitled slide'))
  const thumb = el('div', null, 'thumb'),
    image = el('canvas')
  image.width = 480
  image.height = 270
  paint(image, s, i)
  thumb.append(image, el('time', format(s.duration)))
  const text = el('div', null, 'chapterText')
  text.append(el('span', pad(i + 1)), el('span', s.title || 'Untitled slide'))
  b.append(thumb, text)
  b.onclick = () => select(i)
  return b
}
function sync(field) {
  const s = slide(),
    hasAudio = !!tracks[index]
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
  $('audioInfo').textContent = hasAudio
    ? 'Audio attached · ' +
      format(s.duration) +
      (s.words?.length ? ' · Aligned' : ' · Estimated captions')
    : 'Use Upload audio or Record in Narration, or generate a voice below.'
  for (const id of ['minus', 'plus', 'duration']) $(id).disabled = hasAudio
  for (const id of ['align', 'detach', 'clone', 'exportAudio']) $(id).disabled = !hasAudio
  $('locked').hidden = !hasAudio
  $('undo').disabled = !undo.length
  $('redo').disabled = !redo.length
  $('delete').disabled = lesson.slides.length === 1
  $('prev').disabled = $('moveUp').disabled = index === 0
  $('next').disabled = $('moveDown').disabled = index === lesson.slides.length - 1
  for (const button of $('templates').children)
    button.setAttribute('aria-pressed', button.dataset.kind === (s.animation?.kind || 'none'))
  if (!field) sceneEditor(s.animation)
  if (!jsonDirty) $('editor').value = JSON.stringify(lesson, null, 2)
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
function render(rebuild = false) {
  const s = slide()
  if (rebuild || s.animation || s.code || s.text) paint(canvas, s, index, time)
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
  run++
  audio.pause()
  cancelAnimationFrame(frame)
  $('play').innerHTML = icon('play')
  $('play').setAttribute('aria-label', 'Play')
}
async function play() {
  if (recording) return status('Stop recording before playing the lesson.')
  if (time >= duration()) select(index === lesson.slides.length - 1 ? 0 : index)
  const id = ++run
  playing = true
  $('play').innerHTML = icon('pause')
  $('play').setAttribute('aria-label', 'Pause')
  if (tracks[index]) {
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
  time = tracks[index] ? audio.currentTime : time + ((now - last) / 1000) * +$('speed').value
  last = now
  if (time >= duration() || (tracks[index] && audio.ended)) {
    if (index < lesson.slides.length - 1) {
      select(index + 1)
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
  const pos = locate(lesson.slides, (+$('seek').value / 10000) * total())
  const resume = playing
  if (pos.index !== index) {
    select(pos.index, pos.time)
    if (resume && time < duration()) play()
  } else {
    time = pos.time
    if (tracks[index]) audio.currentTime = time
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
field('narration', (s, v) => {
  s.narration = v
  delete s.words
})
field('code', (s, v) => {
  if (s.text != null && s.code == null) s.text = v
  else s.code = v
  delete s.cues
})
$('duration').oninput = () => {
  const n = $('duration').valueAsNumber
  if (Number.isFinite(n) && n >= 0.1) change(() => (slide().duration = n), 'duration')
}
$('duration').onchange = () => ($('duration').value = duration())
$('minus').onclick = () => change(() => (slide().duration = Math.max(0.1, duration() - 1)))
$('plus').onclick = () => change(() => (slide().duration = duration() + 1))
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
function sceneEditor(a) {
  $('sceneEditor').hidden = !a
  if (!a) return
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
  change(() => lesson.slides.forEach((s) => (s.animation = infer(s))))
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
  $('editor').value = JSON.stringify(lesson, null, 2)
}
$('apply').onclick = () => {
  try {
    const data = validate(JSON.parse($('editor').value))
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
  if ($('dialog').open || ev.target.matches('input,textarea,select,summary')) return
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
$('importBtn').onclick = () => $('import').click()
$('import').onchange = async (e) => {
  const file = e.target.files[0]
  e.target.value = ''
  if (!file) return
  try {
    const data = JSON.parse(await file.text()),
      parsed = parseFile(data, file.name)
    const media = parsed.slides.map((_, i) => decodeAudio(data.audio?.[i]))
    jsonDirty = false
    load(parsed, media)
    status('Lesson imported.')
  } catch (err) {
    status(err.message)
  }
}
// Capture the original slide object. A pending recording or request can outlive a selection.
function target(s) {
  const i = lesson.slides.indexOf(s)
  if (i < 0) throw Error('The original slide was replaced. Try again.')
  return i
}
async function attach(s, blob) {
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
      s.duration = probe.duration
      delete s.words
      return index
    })
    status('Audio attached to slide ' + (i + 1) + '. Use Voice to align captions.')
  } finally {
    URL.revokeObjectURL(src)
  }
}
$('detach').onclick = () =>
  structure(() => {
    tracks[index] = null
    delete slide().words
    return index
  })
$('upload').onclick = () => $('audioFile').click()
$('audioFile').onchange = async (e) => {
  const file = e.target.files[0]
  e.target.value = ''
  if (file)
    try {
      await attach(slide(), file)
    } catch (e) {
      status(e.message)
    }
}
let recorder
function stopRecording() {
  recording = false
  $('record').classList.remove('recording')
  $('record').innerHTML = icon('mic') + 'Record'
}
$('record').onclick = async () => {
  if (recording) {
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
    stream = await navigator.mediaDevices.getUserMedia({ audio: true })
    const rec = new MediaRecorder(stream),
      parts = []
    recorder = rec
    rec.ondataavailable = (e) => parts.push(e.data)
    rec.onstop = async () => {
      stream.getTracks().forEach((t) => t.stop())
      stopRecording()
      try {
        await attach(s, new Blob(parts, { type: rec.mimeType }))
      } catch (e) {
        status(e.message)
      }
    }
    rec.start()
    recording = true
    $('record').classList.add('recording')
    $('record').innerHTML = icon('mic') + 'Stop'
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
function voiceResult(message = '', error = false) {
  $('voiceResult').textContent = message
  $('voiceResult').hidden = !message
  $('voiceResult').classList.toggle('danger', error)
}
function provider(button, fn) {
  let busy = false
  const isVoice = ['generate', 'clone', 'loadVoices', 'moreVoices', 'align'].includes(button)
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
      b.disabled = (button === 'align' || button === 'clone') && !tracks[index]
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
provider('align', async (s, blob) => {
  const result = await (await api('align', uploadAudio(blob, 'audio'))).json()
  if (tracks[target(s)] !== blob) throw Error('The audio changed. Align again.')
  const next = validate({ slides: [{ ...s, narration: result.text, words: result.words }] }).slides[0]
  change(() => Object.assign(s, next))
  status('Transcript saved.')
})
const animationProvider = $('animationProvider')
const preference = 'ledmi.animationProvider'
function updateProvider() {
  $('animationResult').hidden = true
  const name = animationProvider.value === 'nvidia' ? 'NVIDIA' : 'OpenAI'
  $('aiAnimate').innerHTML = icon('spark') + 'Generate with ' + name
  $('aiAnimate').title = 'Send this slide’s title, narration and code to ' + name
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
provider('aiAnimate', async (s) => {
  animationProvider.disabled = true
  try {
    const res = await api('animate', {
      provider: animationProvider.value,
      title: s.title,
      narration: s.narration,
      code: s.code || '',
    })
    const scene = cleanScene(await res.json())
    target(s)
    setAnimation(s, scene)
    status('AI scene generated. Review labels and values before presenting.')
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
