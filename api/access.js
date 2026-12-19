import { guard } from './_auth.js'

// Validate access without sending lesson data or contacting a paid provider.
export default function handler(req, res) {
  if (!guard(req, res)) return
  res.status(204).end()
}
