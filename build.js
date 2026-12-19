import { build } from 'esbuild'
import { copyFile, cp, mkdir, readFile, writeFile } from 'node:fs/promises'

await mkdir('public', { recursive: true })
for (const name of [
  'index.html',
  'studio.css',
  'studio.js',
  'animation.js',
  'story.js',
  'reveals.js',
  'alignment.js',
  'audio-tools.js',
  'examples.js',
  'lesson.js',
  'mark.svg',
  'icons.js',
])
  await copyFile(name, 'public/' + name)
await cp('fonts', 'public/fonts', { recursive: true })
await build({
  entryPoints: ['pptx.js'],
  bundle: true,
  format: 'esm',
  platform: 'browser',
  minify: true,
  outfile: 'public/pptx-bundle.js',
  legalComments: 'eof',
})
const renderer = 'node_modules/@aiden0z/pptx-renderer/'
await build({
  entryPoints: ['noise-worker.js'],
  bundle: true,
  format: 'esm',
  platform: 'browser',
  minify: true,
  outfile: 'public/noise-bundle.js',
  legalComments: 'eof',
})
await writeFile(
  'public/noise-licenses.txt',
  (await readFile('RNNOISE-LICENSE.txt', 'utf8')) +
    '\n\n@shiguredo/rnnoise-wasm\n' +
    (await readFile('node_modules/@shiguredo/rnnoise-wasm/LICENSE', 'utf8')),
)
const notices = [
  renderer + 'LICENSE',
  renderer + 'THIRD_PARTY_NOTICES.md',
  renderer + 'licenses/ECMA-text-copyright-notice.txt',
  renderer + 'licenses/mtx-decompressor-MPL-2.0.txt',
  'node_modules/html-to-image/LICENSE',
  'node_modules/jszip/LICENSE.markdown',
]
await writeFile(
  'public/pptx-licenses.txt',
  (await Promise.all(notices.map((path) => readFile(path, 'utf8')))).join('\n\n'),
)
