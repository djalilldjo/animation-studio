import { guard } from './_auth.js'
import { providerError } from './_elevenlabs.js'

const models = ['eleven_multilingual_v2', 'eleven_flash_v2_5', 'eleven_v3']
export default async function (req, res) {
  if (!guard(req, res, 'ELEVENLABS_API_KEY')) return
  try {
    const { voiceId, text, consent, model = models[0] } = req.body || {}
    if (consent !== true) return res.status(400).send('Confirm voice permission first.')
    if (typeof voiceId !== 'string' || !/^[a-zA-Z0-9_-]{1,100}$/.test(voiceId))
      return res.status(400).send('Choose a voice or paste just its ID from My Voices.')
    if (typeof text !== 'string' || !text.trim() || text.length > 5000)
      return res.status(400).send('Enter 1 to 5,000 characters of narration per slide.')
    if (!models.includes(model)) return res.status(400).send('Select a supported narration model.')
    let r = await fetch('https://api.elevenlabs.io/v1/text-to-speech/' + voiceId, {
      method: 'POST',
      headers: {
        'xi-api-key': process.env.ELEVENLABS_API_KEY.trim(),
        'Content-Type': 'application/json',
        Accept: 'audio/mpeg',
      },
      body: JSON.stringify({ text, model_id: model }),
    })
    if (!r.ok) return providerError(r, res, 'voice')
    res.setHeader('Content-Type', 'audio/mpeg')
    res.send(Buffer.from(await r.arrayBuffer()))
  } catch (e) {
    res.status(500).send('Voice generation failed')
  }
}
