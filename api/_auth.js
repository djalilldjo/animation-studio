export function guard(req, res, provider) {
  res.setHeader('Cache-Control', 'no-store')
  if (req.method !== 'POST') {
    res.status(405).end()
    return false
  }
  const token = process.env.STUDIO_TOKEN?.trim()
  if (!token) {
    res.status(503).send('STUDIO_TOKEN is missing. Set it for Production in Vercel and redeploy.')
    return false
  }
  if (req.headers.authorization !== `Bearer ${token}`) {
    res.status(401).send('Unauthorized')
    return false
  }
  return !provider || configured(res, provider)
}
export function configured(res, provider) {
  if (!process.env[provider]?.trim()) {
    res.status(503).send('Configure ' + provider + ' in Vercel and redeploy.')
    return false
  }
  return true
}
export async function multipart(req) {
  const chunks = []
  let size = 0
  for await (const c of req) {
    size += c.length
    if (size > 4_000_000) throw Error('Audio must be under 4 MB')
    chunks.push(c)
  }
  return new Response(Buffer.concat(chunks), {
    headers: { 'Content-Type': req.headers['content-type'] },
  }).formData()
}
