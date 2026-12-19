// OpenAI error messages can include a partial key or submitted text.
// Only use recognized codes and our own guidance in logs and responses.
const guidance = {
  invalid_api_key: 'Check OPENAI_API_KEY in Vercel Production and redeploy after replacing it.',
  insufficient_quota: 'Check the OpenAI API project’s billing, credit balance and usage limits.',
  credit_balance_exhausted: 'The OpenAI API credit balance is exhausted. Check API billing.',
  billing_hard_limit_reached: 'Check the billing limit for your OpenAI API organization.',
  organization_spend_limit_exceeded: 'Check the spending limit for your OpenAI API organization.',
  organization_usage_limit_exceeded: 'Check your OpenAI API organization’s usage limit.',
  project_spend_limit_exceeded: 'Check the spending limit for the OpenAI API project.',
  api_key_spend_limit_exceeded: 'Check the spending limit for the OpenAI API key.',
  rate_limit_exceeded: 'Wait before retrying. Check the project’s request and token rate limits.',
  rate_limit_error: 'Wait before retrying. Check the project’s request and token rate limits.',
  model_not_found:
    'Check whether the API project can use this model and verify ANIMATION_MODEL in Vercel.',
  insufficient_permissions: 'Check your OpenAI API key permissions and project access.',
  context_length_exceeded: 'Shorten the slide narration or code before generating the scene.',
  unsupported_country_region_territory: 'OpenAI does not support the request location.',
  content_policy_violation: 'OpenAI declined this input. Review the slide before trying again.',
}

export async function openAIError(response, res, operation) {
  const { status } = response
  const data = await response.json().catch(() => null)
  const error = data?.error
  const reason = [error?.code, error?.type].find(
    (key) => typeof key === 'string' && Object.hasOwn(guidance, key),
  )
  const fallback = {
    400: 'Check the request format and model compatibility.',
    401: 'OpenAI rejected authentication. Check the API key and project restrictions.',
    403: 'Check OpenAI API project permissions and model access.',
    404: 'Check the model name and access for this API project.',
    429: 'Check the API project’s rate limits and available credits.',
  }
  const advice =
    guidance[reason] || fallback[status] || 'Check OpenAI service status before trying again.'
  const label = reason ? reason + ', HTTP ' + status : 'HTTP ' + status
  console.warn('OpenAI', operation, label)
  // Keep upstream 401s distinct from the studio's own access-token check.
  return res.status(502).send('OpenAI (' + label + '). ' + advice)
}
