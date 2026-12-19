const paths = {
  new: 'M14 2H5v20h14V7l-5-5Zm0 0v6h5m-7 3v7m-3.5-3.5h7',
  pencil: 'm14 5 5 5M4 20l4-1L21 6l-4-4L4 15z',
  settings:
    'm10 3 .5-1h3l.9 2.5 2 .9 2.5-1.1 2.1 2.3-1.2 2.5.7 1.9 2 .6v2.8l-2.3.7-.9 2 1 2.1-2.1 2-2.4-1.2-1.8.7-.8 2.2h-3l-.8-2.3-2-.9-2.5 1.1-2-2.3L4 16l-.7-2L1 13.2v-3L3.4 9l.9-1.8-1-2 2-2L8 4.7 10 4Z M15.5 12a3.5 3.5 0 1 1-7 0 3.5 3.5 0 0 1 7 0',
  download: 'M12 3v12m-5-5 5 5 5-5M3 15v5h18v-5',
  upload: 'M12 16V3m-5 5 5-5 5 5M3 15v5h18v-5',
  down: 'm6 9 6 6 6-6',
  up: 'm6 15 6-6 6 6',
  package: 'm3 7 9-5 9 5v10l-9 5-9-5Zm0 0 9 5 9-5m-9 5v10M7.5 4.5l9 5',
  code: 'm6 6-5 6 5 6M18 6l5 6-5 6M14 3l-4 18',
  wave: 'M2 10v4m4-9v14m4-17v20m4-15v10m4-13v16m4-10v4',
  plus: 'M12 4v16M4 12h16',
  minus: 'M5 12h14',
  monitor: 'M4 3h16q2 0 2 2v10q0 2-2 2H4q-2 0-2-2V5q0-2 2-2M12 17v4m-4 0h8',
  undo: 'M4 11h10q6 0 6 6v2M10 5l-6 6 6 6',
  redo: 'M20 11H10q-6 0-6 6v2m10-14 6 6-6 6',
  present: 'M2 4h20M4 4v13h16V4m-8 13v5m-4 0h8M10 8l4 2.5-4 2.5Z',
  play: 'M6 4q0-2 2-1l13 8q1 1 0 2L8 21q-2 1-2-1Z',
  pause: 'M5 4h5v16H5zM14 4h5v16h-5z',
  prev: 'M5 4h2v16H5zM19 4 8 12l11 8z',
  next: 'M19 4h-2v16h2zM5 4l11 8-11 8z',
  cc: 'M4 4h16q2 0 2 2v12q0 2-2 2H4q-2 0-2-2V6q0-2 2-2M10 10a2.5 3 0 1 0 0 4M18 10a2.5 3 0 1 0 0 4',
  sound: 'M3 9h4l5-5v16l-5-5H3zM16 8q4 4 0 8m3-11q7 7 0 14',
  muted: 'M3 9h4l5-5v16l-5-5H3zM16 9l6 6m0-6-6 6',
  full: 'M3 9V3h6m6 0h6v6m0 6v6h-6m-6 0H3v-6',
  mic: 'M9 5a3 3 0 0 1 6 0v7a3 3 0 0 1-6 0zM5 11v1a7 7 0 0 0 14 0v-1m-7 8v3m-3 0h6',
  text: 'M3 5h18M3 10h18M3 15h18M3 20h10',
  more: 'M5 12h.1m6.9 0h.1m6.9 0h.1',
  copy: 'M9 9h12v12H9zM5 15H3V3h12v2',
  trash: 'M3 6h18M9 6V3h6v3M5 6l1 15h12l1-15M10 10v7m4-7v7',
  sliders:
    'M3 7h4m4 0h10M3 17h10m4 0h4M11 7a2 2 0 1 1-4 0 2 2 0 0 1 4 0m6 10a2 2 0 1 1-4 0 2 2 0 0 1 4 0',
  wand: 'M3 18 16 5l3 3L6 21Zm10-9 2.5 2.5M6 2v5M3.5 4.5h5M19 14v6m-3-3h6',
  spark: 'M10 3q1 9 9 10-8 1-9 9-1-8-9-9 8-1 9-10ZM19 1v7m-3.5-3.5h7M20 17v5m-2.5-2.5h5',
  layers: 'm12 2 10 5-10 5L2 7Zm-10 10 10 5 10-5M2 17l10 5 10-5',
  close: 'M5 5l14 14M5 19 19 5',
  check: 'm5 12 4 4L19 6',
  saved: 'M22 12a10 10 0 1 1-20 0 10 10 0 0 1 20 0M7 12l3 3 7-7',
}
export const icon = (name) =>
  '<svg aria-hidden="true" width="20" height="20" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-linecap="round" stroke-linejoin="round" stroke-width="' +
  (name === 'more' ? 4 : 1.85) +
  '"><path d="' +
  paths[name] +
  '"/></svg>'
document.querySelectorAll('[data-icon]').forEach((el) => (el.outerHTML = icon(el.dataset.icon)))
const art = {
  vectors:
    '<path d="M6 35 17 8m-6 3 6-3 2 6M6 35l27-16m-7-1 7 1-2 7M6 35h30" /><circle cx="6" cy="35" r="2"/>',
  flow: '<path d="M11 21h18M20 21v10h9M20 21V10h9"/><rect x="2" y="16" width="10" height="10" rx="3"/><rect x="28" y="5" width="11" height="10" rx="3"/><rect x="28" y="26" width="11" height="10" rx="3"/>',
  network:
    '<path d="m6 12 15-6 15 15-15 15-15-6 15-9-15-9 15 24M6 30 21 6m0 15h15"/>' +
    [
      [6, 12],
      [6, 30],
      [21, 6],
      [21, 21],
      [21, 36],
      [36, 21],
    ]
      .map(([x, y]) => '<circle cx="' + x + '" cy="' + y + '" r="3.2"/>')
      .join(''),
  bars: '<path d="M5 35h6V22H5zM18 35h6V8h-6zM31 35h6V15h-6z"/>',
  steps:
    '<rect x="3" y="26" width="10" height="9" rx="2"/><rect x="16" y="16" width="10" height="9" rx="2"/><rect x="29" y="6" width="10" height="9" rx="2"/>',
  none: '<circle cx="21" cy="21" r="15" fill="none"/><path d="m11 31 20-20"/>',
}
export function templates(host, choose) {
  for (const [key, body] of Object.entries(art)) {
    const b = document.createElement('button')
    b.dataset.kind = key
    b.innerHTML =
      '<svg aria-hidden="true" viewBox="0 0 42 42" stroke="currentColor" stroke-width="2.2" stroke-linecap="round" stroke-linejoin="round">' +
      body +
      '</svg>' +
      key[0].toUpperCase() +
      key.slice(1)
    b.onclick = () => choose(key)
    host.append(b)
  }
}
