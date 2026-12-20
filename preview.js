// Static editor preview. Provider calls stay on the authenticated Vercel routes.
import { createServer } from 'node:http'
import { readFile } from 'node:fs/promises'
const files = {
  '/': 'text/html; charset=utf-8',
  '/index.html': 'text/html; charset=utf-8',
  '/studio.css': 'text/css',
  '/mark.svg': 'image/svg+xml',
  '/studio.js': 'text/javascript',
  '/lesson.js': 'text/javascript',
  '/story.js': 'text/javascript',
  '/reveals.js': 'text/javascript',
  '/audio-tools.js': 'text/javascript',
  '/video.js': 'text/javascript',
  '/transitions.js': 'text/javascript',
  '/prompter.js': 'text/javascript',
  '/mp4-bundle.js': 'text/javascript',
  '/mp4-licenses.txt': 'text/plain',
  '/alignment.js': 'text/javascript',
  '/noise-bundle.js': 'text/javascript',
  '/noise-licenses.txt': 'text/plain',
  '/examples.js': 'text/javascript',
  '/pptx-bundle.js': 'text/javascript',
  '/pptx-licenses.txt': 'text/plain',
  '/animation.js': 'text/javascript',
  '/icons.js': 'text/javascript',
  '/fonts/inter-latin-wght-normal.woff2': 'font/woff2',
}
const port = Number(process.env.PORT || 4173)
createServer(async (req, res) => {
  const path = req.url.split('?')[0]
  if (path.startsWith('/api/')) {
    res.writeHead(503, { 'Content-Type': 'text/plain' })
    res.end('Open the Vercel deployment for AI and voice services.')
    return
  }
  if (!Object.hasOwn(files, path) || !['GET', 'HEAD'].includes(req.method)) {
    res.writeHead(404).end()
    return
  }
  try {
    const file =
      path === '/' ? 'index.html' : /^\/(pptx|noise|mp4)-/.test(path) ? 'public' + path : path.slice(1)
    const data = await readFile(new URL(file, import.meta.url))
    res.writeHead(200, { 'Content-Type': files[path], 'Cache-Control': 'no-store' })
    res.end(data)
  } catch {
    res.writeHead(500).end()
  }
}).listen(port, '127.0.0.1', () => console.log('Ledmi Studio preview at http://127.0.0.1:' + port))
