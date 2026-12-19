import { guard } from './_auth.js'
export default async function (req, res) {
  if (!guard(req, res, 'ELEVENLABS_API_KEY')) return
  try {
    let { voiceId, text, consent } = req.body || {}
    if (
      consent !== true ||
      typeof voiceId !== 'string' ||
      !/^[a-zA-Z0-9_-]{1,100}$/.test(voiceId) ||
      typeof text !== 'string' ||
      !text.trim() ||
      text.length > 5000
    )
      return res.status(400).send('Invalid voice request')
    let r = await fetch('https://api.elevenlabs.io/v1/text-to-speech/' + voiceId, {
      method: 'POST',
      headers: { 'xi-api-key': process.env.ELEVENLABS_API_KEY, 'Content-Type': 'application/json' },
      body: JSON.stringify({ text, model_id: 'eleven_multilingual_v2' }),
    })
    if (!r.ok) return res.status(502).send('Voice provider error ' + r.status)
    res.setHeader('Content-Type', 'audio/mpeg')
    res.send(Buffer.from(await r.arrayBuffer()))
  } catch (e) {
    res.status(500).send('Voice generation failed')
  }
}
