// Give punctuation a longer beat, while keeping the average selected pace.
export function readingTrack(script) {
  const words = []
  let beats = 0
  for (const m of script.matchAll(/(\S+)(\s*)/gu)) {
    const [, word, space] = m
    words.push({ word, space, start: beats })
    beats +=
      /\n/.test(space) || /[.!?؟…。！？]["”’)]?$/u.test(word) ? 1.6 : /[,;:،؛]$/u.test(word) ? 1.25 : 1
  }
  for (const item of words) item.start *= words.length / beats
  return words
}

export function createPrompter() {
  const get = (id) => document.getElementById(id)
  const view = get('prompter'),
    text = get('readingText'),
    speed = get('readingSpeed'),
    button = get('pauseScroll')
  const reduced = matchMedia('(prefers-reduced-motion: reduce)')
  let active,
    words = [],
    nodes = [],
    frame,
    start,
    last,
    position,
    index,
    paused
  function rate() {
    get('readingRate').textContent = speed.value + ' wpm'
    speed.setAttribute('aria-valuetext', speed.value + ' words per minute')
  }
  speed.oninput = rate
  rate()
  function setPaused(value) {
    paused = value
    button.textContent =
      position >= words.length ? 'Restart scroll' : paused ? 'Resume scroll' : 'Pause scroll'
  }
  function show(i, instant = false) {
    if (index === i && !instant) return
    if (index >= 0) nodes[index].className = ''
    for (let j = Math.max(0, Math.min(i, index)); j < Math.max(i, index); j++)
      nodes[j].className = j < i ? 'read' : ''
    index = i
    const node = nodes[i]
    node.className = 'current'
    const top = node.offsetTop - text.clientHeight * 0.25
    if (Math.abs(text.scrollTop - top) > 3)
      text.scrollTo({ top, behavior: instant || reduced.matches ? 'instant' : 'smooth' })
  }
  function jump(i) {
    position = words[i].start
    last = performance.now()
    setPaused(false)
    show(i, true)
  }
  button.onclick = () => {
    if (position >= words.length) jump(0)
    else {
      last = performance.now()
      setPaused(!paused)
      if (!paused) show(index, true)
    }
  }
  text.onclick = (ev) => {
    const i = nodes.indexOf(ev.target)
    if (i >= 0) jump(i)
  }
  text.onwheel = text.ontouchmove = () => setPaused(true)
  function tick(now) {
    const elapsed = Math.floor((now - start) / 1000)
    const clock = get('recordClock')
    const value =
      String(Math.floor(elapsed / 60)).padStart(2, '0') + ':' + String(elapsed % 60).padStart(2, '0')
    if (clock.textContent !== value) clock.textContent = value
    if (!paused) {
      position += (Math.max(0, now - last) * speed.valueAsNumber) / 60000
      let i = index
      while (i + 1 < words.length && words[i + 1].start <= position) i++
      show(i)
      if (position >= words.length) setPaused(true)
    }
    last = now
    frame = requestAnimationFrame(tick)
  }
  function sync(s) {
    get('scrollChoice').hidden = !s.narration.trim()
    const wasHidden = view.hidden
    view.hidden = active !== s
    if (wasHidden && !view.hidden) show(index, true)
  }
  function begin(s) {
    if (!get('autoScroll').checked || !s.narration.trim()) return
    active = s
    words = readingTrack(s.narration)
    const content = document.createDocumentFragment()
    nodes = words.map(({ word, space }) => {
      const node = document.createElement('span')
      node.textContent = word
      content.append(node, space)
      return node
    })
    text.replaceChildren(content)
    index = -1
    view.hidden = false
    get('recordClock').textContent = '00:00'
    start = performance.now()
    jump(0)
    get('scriptPanel').scrollIntoView({ block: 'nearest' })
    frame = requestAnimationFrame(tick)
  }
  function stop() {
    cancelAnimationFrame(frame)
    active = null
    view.hidden = true
    text.replaceChildren()
    words = nodes = []
  }
  return { begin, stop, sync }
}
