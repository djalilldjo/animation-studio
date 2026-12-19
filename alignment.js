// Match the author's script to spoken words in order. Differences in case,
// accents, Arabic vowel marks, punctuation and digit shapes are not edits.
function key(word) {
  return word
    .normalize('NFKD')
    .toLowerCase()
    .replace(/[٠-٩۰-۹]/g, (d) => String(d.charCodeAt(0) & 15))
    .replace(/[^\p{L}\p{N}]/gu, '')
    .replace(/ـ/g, '')
}

export function cleanWords(words, limit = Infinity) {
  if (!Array.isArray(words)) return []
  const result = []
  for (const w of words) {
    const text = w?.word ?? w?.text
    if (
      typeof text !== 'string' ||
      !text.trim() ||
      !Number.isFinite(w.start) ||
      !Number.isFinite(w.end) ||
      w.start < 0 ||
      w.start >= limit ||
      w.end < w.start ||
      w.start < (result.at(-1)?.start ?? 0)
    )
      continue
    const last = result.at(-1)
    if (last && last.end > w.start) last.end = w.start
    result.push({ word: text.trim(), start: w.start, end: Math.min(limit, w.end) })
  }
  return result
}

export function matchScript(script, spoken, duration) {
  const text = script.trim().split(/\s+/).filter(Boolean)
  const words = cleanWords(spoken, duration)
  if (!words.length)
    throw Error('No usable word timings. Check that speech is audible and select its language.')
  const a = text.map(key),
    b = words.map((w) => key(w.word))
  const m = a.length,
    n = b.length
  if (!m || m * n > 8000000) throw Error('Use a shorter script for this slide.')
  // Edit distance with a small penalty for substitutions. Only exact matches
  // become anchors. Backtracking keeps repeated words tied to their context.
  const directions = new Uint8Array(m * n)
  let prev = Uint32Array.from({ length: n + 1 }, (_, i) => i * 2),
    row = new Uint32Array(n + 1)
  for (let i = 1; i <= m; i++) {
    row[0] = i * 2
    for (let j = 1; j <= n; j++) {
      const same = a[i - 1] && a[i - 1] === b[j - 1]
      const diagonal = prev[j - 1] + (same ? 0 : 3)
      const cost = Math.min(diagonal, prev[j] + 2, row[j - 1] + 2)
      row[j] = cost
      directions[(i - 1) * n + j - 1] = diagonal === cost ? (same ? 1 : 2) : cost === prev[j] + 2 ? 3 : 4
    }
    const tmp = prev
    prev = row
    row = tmp
  }
  const result = new Array(m)
  let hits = 0
  for (let i = m, j = n; i && j;) {
    const dir = directions[(i - 1) * n + j - 1]
    if (dir === 1 || dir === 2) {
      result[i - 1] = { ...words[j - 1], word: text[i - 1] }
      if (dir === 1) hits++
    }
    if (dir !== 4) i--
    if (dir !== 3) j--
  }
  const coverage = hits / Math.max(1, a.filter(Boolean).length)
  if (coverage < 0.45 || hits / Math.max(1, b.filter(Boolean).length) < 0.3)
    throw Error(
      'Too few words matched your script. Check the language and slide, or choose “Use spoken transcript” to replace the text. Your timings were kept.',
    )
  for (let i = 0; i < m;) {
    if (result[i]) {
      i++
      continue
    }
    const start = i
    while (i < m && !result[i]) i++
    const left = result[start - 1]?.end ?? words[0].start
    const right = result[i]?.start ?? words.at(-1).end
    const step = Math.max(0, right - left) / (i - start)
    for (let k = start; k < i; k++)
      result[k] = { word: text[k], start: left + step * (k - start), end: left + step * (k - start + 1) }
  }
  return { words: result, coverage }
}
