import { guard, multipart } from './_auth.js'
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
      headers: { 'xi-api-key': process.env.ELEVENLABS_API_KEY },
      body,
    })
    if (!r.ok) return res.status(502).send('Voice provider error ' + r.status)
    const { voice_id } = await r.json()
    res.json({ voice_id })
  } catch (e) {
    res.status(400).send(e.message)
  }
}
