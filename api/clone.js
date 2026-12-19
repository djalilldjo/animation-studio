import { guard, multipart } from './_auth.js'
import { providerError } from './_elevenlabs.js'
export const config = { api: { bodyParser: false } }
export default async function (req, res) {
  if (!guard(req, res, 'ELEVENLABS_API_KEY')) return
  try {
    let f = await multipart(req)
    if (f.get('consent') !== 'true' || !f.get('sample')?.size)
      return res.status(400).send('Consent and sample required')
    let body = new FormData()
    body.append('name', 'Ledmi authorized voice')
    body.append('files', f.get('sample'))
    let r = await fetch('https://api.elevenlabs.io/v1/voices/add', {
      method: 'POST',
      headers: { 'xi-api-key': process.env.ELEVENLABS_API_KEY.trim() },
      body,
    })
    if (!r.ok) return providerError(r, res, 'clone')
    const { voice_id, requires_verification } = await r.json()
    res.json({ voice_id, requires_verification })
  } catch (e) {
    res.status(400).send('Check your sample and use a recording under 4 MB.')
  }
}
