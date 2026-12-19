// Only return a machine-readable reason and our own advice. Provider messages
// can include submitted text, account details or fragments of a rejected key.
function advice(code, status, action) {
  if (/invalid_api_key|missing_api_key|invalid_authorization_header/.test(code))
    return 'Check ELEVENLABS_API_KEY in Vercel Production and redeploy after changing it.'
  if (/quota|credits|balance/.test(code))
    return 'Check your ElevenLabs credit balance and the spending limit on this API key.'
  if (/permission|forbidden|workspace_access/.test(code)) {
    if (action === 'align') return 'Check Forced Alignment permissions on the ElevenLabs key.'
    if (action === 'voices')
      return 'Voice listing needs Voices Read permission. You can still enter a Voice ID manually.'
    return action === 'voice'
      ? 'Check Text to Speech permission on the ElevenLabs key.'
      : 'Check Voices Write permission on the ElevenLabs key.'
  }
  if (/subscription|paid_plan|payment_required|feature_not_available|free_tier/.test(code))
    return action === 'voice'
      ? 'Check your plan’s API access. Try a Default voice from Load voices.'
      : 'Check whether your ElevenLabs plan includes this feature.'
  if (/model/.test(code)) return 'Choose another narration model supported by your voice and plan.'
  if (/verification|not_verified/.test(code))
    return 'Complete verification for this voice in ElevenLabs.'
  if (/voice|invalid_uid/.test(code) && action === 'voice')
    return 'Choose an available voice with Load voices or check the ID in ElevenLabs My Voices.'
  if (/text_too_long|character_limit/.test(code))
    return 'Shorten the narration or split it across slides.'
  if (/invalid_text|empty_text|text_too_short/.test(code))
    return 'Check the narration text for this slide.'
  if (/audio_too_short/.test(code)) return 'Upload a longer recording of clear speech.'
  if (/invalid_audio|invalid_file_type/.test(code)) return 'Try a clear MP3 or WAV recording under 4 MB.'
  if (status === 429 || status >= 500) return 'Wait a moment before trying again.'
  if (status === 401 || status === 403) return 'Check the ElevenLabs key, its permissions and your plan.'
  if (action === 'voice')
    return 'Try a Default voice from Load voices. Check ElevenLabs Monitoring for details.'
  return 'Check the request in ElevenLabs Monitoring.'
}

export async function providerError(response, res, action) {
  const body = await response.json().catch(() => null)
  const detail = body?.detail ?? body?.error ?? body
  const reason = detail?.code || detail?.status || detail?.type
  const code =
    typeof reason === 'string' && /^[a-z][a-z_0-9]{1,63}$/.test(reason) && !reason.startsWith('sk_')
      ? reason
      : ''
  const label = code ? code + ', HTTP ' + response.status : 'HTTP ' + response.status
  // 401 and 404 from our own API are reserved for studio auth and missing routes.
  return res.status(502).send('ElevenLabs (' + label + '). ' + advice(code, response.status, action))
}
