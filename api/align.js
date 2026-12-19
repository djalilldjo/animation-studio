import { guard, multipart } from './_auth.js'
import { openAIError } from './_openai.js'
import { providerError } from './_elevenlabs.js'
import { cleanWords } from '../alignment.js'
export const config = { api: { bodyParser: false } }
export default async function (req, res) {
  const forced = req.query?.provider === 'elevenlabs'
  if (!guard(req, res, forced ? 'ELEVENLABS_API_KEY' : 'OPENAI_API_KEY')) return
  const body = new FormData()
  let text
  try {
    const form = await multipart(req)
    const audio = form.get('audio')
    if (!audio?.size) return res.status(400).send('Attach a recording first.')
    body.append('file', audio)
    if (forced) {
      text = form.get('text')
      if (typeof text !== 'string' || !text.trim() || text.length > 24000)
        return res.status(400).send('Forced alignment requires a script of up to 24,000 characters.')
      body.append('text', text)
    } else {
      const language = form.get('language')
      if (language) {
        if (typeof language !== 'string' || !/^[a-z]{2}$/.test(language))
          return res.status(400).send('Choose a spoken language.')
        body.append('language', language)
      }
      body.append('model', 'whisper-1')
      body.append('response_format', 'verbose_json')
      body.append('timestamp_granularities[]', 'word')
    }
  } catch {
    return res
      .status(400)
      .send('Could not read the audio upload. Use a recording under 4 MB per request.')
  }
  try {
    const r = await fetch(
      forced
        ? 'https://api.elevenlabs.io/v1/forced-alignment'
        : 'https://api.openai.com/v1/audio/transcriptions',
      {
        method: 'POST',
        headers: forced
          ? { 'xi-api-key': process.env.ELEVENLABS_API_KEY.trim() }
          : { Authorization: 'Bearer ' + process.env.OPENAI_API_KEY.trim() },
        redirect: 'error',
        signal: AbortSignal.timeout(50000),
        body,
      },
    )
    if (!r.ok) return forced ? providerError(r, res, 'align') : openAIError(r, res, 'transcription')
    const data = await r.json()
    const words = cleanWords(data.words)
    if (!words.length)
      return res.status(422).send('No timed speech detected. Check the recording and spoken language.')
    res.json({
      text:
        text ||
        (typeof data.text === 'string' && data.text.trim()) ||
        words.map((w) => w.word).join(' '),
      words,
    })
  } catch (e) {
    if (e.name === 'TimeoutError')
      return res.status(504).send('Alignment timed out. Try a shorter recording.')
    res.status(502).send('Could not read the alignment service response. Check the connection.')
  }
}
