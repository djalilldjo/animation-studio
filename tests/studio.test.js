import test from 'node:test'
import assert from 'node:assert/strict'
import { Readable } from 'node:stream'
import { demo, validate, parseFile, locate, caption, decodeAudio } from '../lesson.js'
import { cleanScene, infer } from '../animation.js'
import voice from '../api/voice.js'
import voices from '../api/voices.js'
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
const animationRequest = {
  ...request,
  body: { title: 'How search works', narration: 'Find matching documents.' },
}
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
