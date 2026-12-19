import { guard } from './_auth.js'
import { providerError } from './_elevenlabs.js'

export default async function handler(req, res) {
  if (!guard(req, res, 'ELEVENLABS_API_KEY')) return
  const url = new URL('https://api.elevenlabs.io/v2/voices')
  url.searchParams.set('page_size', '100')
  const cursor = req.body?.cursor
  if (cursor != null) {
    if (typeof cursor !== 'string' || cursor.length > 2048)
      return res.status(400).send('Invalid voice page.')
    url.searchParams.set('next_page_token', cursor)
  }
  try {
    const response = await fetch(url, {
      headers: { 'xi-api-key': process.env.ELEVENLABS_API_KEY.trim() },
    })
    if (!response.ok) return providerError(response, res, 'voices')
    const data = await response.json()
    const voices = data.voices
      .filter((v) => typeof v.voice_id === 'string' && typeof v.name === 'string')
      .map((v) => ({ id: v.voice_id, name: v.name, isDefault: v.category === 'premade' }))
    res.json({ voices, cursor: data.has_more ? data.next_page_token : null })
  } catch {
    res.status(502).send('Cannot load ElevenLabs voices. Enter a Voice ID manually or try again later.')
  }
}
