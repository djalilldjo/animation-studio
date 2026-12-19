import test from 'node:test'
import assert from 'node:assert/strict'
import { Readable } from 'node:stream'
import { demo, validate, parseFile, locate, caption, decodeAudio } from '../lesson.js'
import { cleanScene, infer } from '../animation.js'
import voice from '../api/voice.js'
import animate from '../api/animate.js'
import align from '../api/align.js'
import clone from '../api/clone.js'
import { multipart } from '../api/_auth.js'
import access from '../api/access.js'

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
  for (const fn of [animate, voice, align, clone]) {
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
