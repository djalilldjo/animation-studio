// A small declarative scene language shared by the API, editor and player.
// Geometry is in a 100 by 60 plane. Nothing from a lesson is evaluated.
const shapes = ['node', 'box', 'point', 'text', 'equation', 'line', 'arrow']
const actions = ['draw', 'hide', 'move', 'highlight', 'dim', 'relabel', 'show']
const edge = (o) => o.type === 'line' || o.type === 'arrow'
function check(ok, field) {
  if (!ok) throw Error('Check ' + field + ' in the animated scene.')
}
function label(value, max = 90) {
  check(typeof value === 'string' && value.length <= max, 'text length')
  return value
}
function position(o) {
  check(
    Number.isFinite(o.x) && o.x >= 0 && o.x <= 100 && Number.isFinite(o.y) && o.y >= 0 && o.y <= 60,
    'coordinates (x 0–100, y 0–60)',
  )
  return { x: o.x, y: o.y }
}
export function cleanObjects(objects) {
  check(Array.isArray(objects) && objects.length <= 40, 'object count')
  const nodes = new Map()
  const result = objects.map((o) => {
    check(
      typeof o?.id === 'string' && /^[\w-]{1,32}$/.test(o.id) && !nodes.has(o.id),
      'unique object IDs',
    )
    check(shapes.includes(o.type), 'object type')
    const obj = {
      id: o.id,
      type: o.type,
      color: Number.isInteger(o.color) && o.color >= 0 && o.color <= 5 ? o.color : 0,
    }
    if (edge(o)) Object.assign(obj, { from: o.from, to: o.to })
    else Object.assign(obj, position(o))
    obj.label = label(o.label ?? '')
    if (o.hidden === true) obj.hidden = true
    if (o.dim === true) obj.dim = true
    if (o.highlight === true) obj.highlight = true
    nodes.set(o.id, obj)
    return obj
  })
  for (const o of result)
    if (edge(o))
      check(
        o.from !== o.to && [o.from, o.to].every((id) => nodes.has(id) && !edge(nodes.get(id))),
        'connector endpoints',
      )
  return result
}
export function cleanStep(step) {
  const result = {}
  if (step?.phrase?.trim?.()) result.phrase = label(step.phrase.trim(), 240)
  else {
    check(Number.isFinite(step?.time) && step.time >= 0, 'a phrase or timestamp for each step')
    result.time = step.time
  }
  if (step.line != null) {
    check(Number.isInteger(step.line) && step.line >= 1, 'line number')
    result.line = step.line
    if (step.endLine != null) {
      check(Number.isInteger(step.endLine) && step.endLine >= step.line, 'line range')
      result.endLine = step.endLine
    }
  }
  return result
}
export function cleanStory(scene) {
  const objects = cleanObjects(scene.objects)
  const byId = new Map(objects.map((o) => [o.id, o]))
  check(Array.isArray(scene.steps) && scene.steps.length <= 40, 'step count')
  const steps = scene.steps.map((s) => {
    const step = cleanStep(s)
    check(Array.isArray(s.actions ?? []) && (s.actions?.length ?? 0) <= 40, 'action count')
    step.actions = (s.actions ?? []).map((a) => {
      check(actions.includes(a?.op) && byId.has(a.target), 'action or target')
      const action = { op: a.op, target: a.target }
      if (a.op === 'move') {
        check(!edge(byId.get(a.target)), 'move target')
        Object.assign(action, position(a))
      }
      if (a.op === 'relabel') action.label = label(a.label)
      return action
    })
    return step
  })
  const story = {
    kind: 'story',
    objects,
    steps,
    continued: scene.continued === true,
    illustrative: !!scene.illustrative,
  }
  if (scene.startLine != null) {
    const cue = cleanStep({ time: 0, line: scene.startLine, endLine: scene.startEndLine })
    story.startLine = cue.line
    if (cue.endLine) story.startEndLine = cue.endLine
  }
  return story
}

export function wordTrack(s) {
  if (s.words?.length) {
    if (!s.timingOffset) return s.words
    return s.words.map((w) => ({
      ...w,
      start: Math.max(0, w.start + s.timingOffset),
      end: Math.max(0, w.end + s.timingOffset),
    }))
  }
  return s.narration
    .trim()
    .split(/\s+/)
    .filter(Boolean)
    .map((word, i, a) => ({
      word,
      start: (i * (s.audioDuration ?? s.duration)) / a.length,
      end: ((i + 1) * (s.audioDuration ?? s.duration)) / a.length,
    }))
}
const tokens = (text) =>
  text
    .normalize('NFKC')
    .toLowerCase()
    .match(/[\p{L}\p{M}\p{N}]+/gu) || []
// Resolve anchors in spoken order so repeated phrases advance through a loop.
// Missing phrases stay visible in the editor but never trigger an unrelated action.
export function schedule(s, steps) {
  if (!steps?.length) return []
  const words = wordTrack(s).flatMap((w) => tokens(w.word).map((token) => ({ token, start: w.start })))
  let cursor = 0
  return steps.map((step, index) => {
    let time = step.time
    if (step.phrase) {
      const parts = tokens(step.phrase)
      time = null
      for (let i = cursor; parts.length && i <= words.length - parts.length; i++) {
        if (parts.every((v, j) => words[i + j].token === v)) {
          time = words[i].start
          cursor = i + parts.length
          break
        }
      }
    }
    return { ...step, time, index }
  })
}
export function timeline(s) {
  const story = s.animation?.kind === 'story' ? s.animation : null
  const steps = schedule(s, story?.steps)
  const cues = schedule(s, s.cues)
  const valid = (rows) =>
    rows.filter((r) => r.time != null && r.time <= s.duration).sort((a, b) => a.time - b.time)
  return { steps, cues, events: valid(steps), lines: valid([...steps, ...cues].filter((c) => c.line)) }
}

// Rebuild from the initial picture on each seek, including reverse scrubbing.
export function picture(story, events, time, finish = false) {
  const objects = story.objects.map((o) => ({ ...o, opacity: o.hidden ? 0 : o.dim ? 0.25 : 1, draw: 1 }))
  const byId = new Map(objects.map((o) => [o.id, o]))
  for (const [i, step] of events.entries()) {
    if (step.time > time) break
    const span = Math.min(0.55, (events[i + 1]?.time ?? Infinity) - step.time)
    const p = finish || !span ? 1 : 1 - Math.pow(1 - Math.min(1, (time - step.time) / span), 3)
    if (step.actions.some((a) => a.op === 'highlight')) for (const o of objects) o.highlight = false
    for (const a of step.actions) {
      const o = byId.get(a.target)
      if (a.op === 'move') {
        o.x += (a.x - o.x) * p
        o.y += (a.y - o.y) * p
      } else if (a.op === 'relabel') {
        o.label = a.label
        o.pulse = Math.sin(p * Math.PI)
      } else if (a.op === 'dim' || a.op === 'hide') {
        o.hidden = a.op === 'hide'
        o.dim = !o.hidden
        o.highlight = false
        o.opacity += ((o.hidden ? 0 : 0.25) - o.opacity) * p
      } else {
        o.hidden = false
        o.dim = false
        o.opacity = a.op === 'draw' && !edge(o) ? p : o.opacity + (1 - o.opacity) * p
        if (a.op === 'draw') o.draw = p
        if (a.op === 'highlight') {
          o.highlight = true
          o.pulse = Math.sin(p * Math.PI)
        }
      }
    }
  }
  return objects
}
export function continueSlide(s) {
  const track = timeline(s)
  const final = picture(s.animation, track.events, s.duration, true)
  const cue = track.lines.at(-1)
  const startLine = cue?.line ?? s.animation.startLine
  const startEndLine = cue ? cue.endLine : s.animation.startEndLine
  return {
    title: s.title,
    duration: 10,
    narration: '',
    type: s.type,
    ...(s.code != null ? { code: s.code } : s.text != null ? { text: s.text } : {}),
    animation: cleanStory({
      objects: final,
      steps: [],
      continued: true,
      startLine,
      startEndLine,
      illustrative: s.animation.illustrative,
    }),
  }
}
