import { guard, multipart } from './_auth.js'
import { openAIError } from './_openai.js'
export const config = { api: { bodyParser: false } }
export default async function (req, res) {
  if (!guard(req, res, 'OPENAI_API_KEY')) return
  try {
    let f = await multipart(req),
      b = new FormData()
    if (!f.get('audio')?.size) return res.status(400).send('Audio required')
    b.append('file', f.get('audio'))
    b.append('model', 'whisper-1')
    b.append('response_format', 'verbose_json')
    b.append('timestamp_granularities[]', 'word')
    let r = await fetch('https://api.openai.com/v1/audio/transcriptions', {
      method: 'POST',
      headers: { Authorization: 'Bearer ' + process.env.OPENAI_API_KEY.trim() },
      body: b,
    })
    if (!r.ok) return openAIError(r, res, 'transcription')
    let j = await r.json()
    res.json({ text: j.text, words: j.words || [] })
  } catch (e) {
    res.status(400).send('Check that the recording plays correctly and is under 4 MB.')
  }
}
