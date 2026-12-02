/**
 * Turning provider failures into something a person can act on.
 *
 * Listing /models succeeding does not mean chat will work: /models checks the
 * key, chat checks quota, billing, workspace and endpoint. Classify by
 * status/type so the message names the fix instead of dumping a raw error.
 */

export function formatProviderError(raw: string, modelName?: string, prefixError = false): string {
  const model = modelName ? `"${modelName}"` : "The model";
  const base = prefixError && !/^error/i.test(raw.trim()) ? `Error: ${raw.slice(0, 2000)}` : raw.slice(0, 2000);
  const isChatGPT = modelName ? /^chatgpt:/i.test(modelName) : /chatgpt|login-with-chatgpt|responses_request_failed|usage_limit/i.test(raw);

  if (isChatGPT && /not_authenticated|refresh_token_invalid|token_refresh_failed|expired|signed out|no session/i.test(raw)) {
    return (
      `${base}\n\n${model} needs your ChatGPT sign-in, which is missing or expired.\n` +
      `Fix: in Settings → ChatGPT use “Connect OpenAI subscription” to reconnect, then pick a ChatGPT model again.`
    );
  }
  if (isChatGPT && /model_not_allowed/i.test(raw)) {
    return (
      `${base}\n\n${model} is not available on your ChatGPT plan.\n` +
      `Fix: in chat pick a model from Settings → ChatGPT → models (that list is your plan's actual access), or check your subscription.`
    );
  }
  if (isChatGPT && /model_not_found|does not exist or you do not have access/i.test(raw)) {
    return (
      `${base}\n\n${model} does not exist on your ChatGPT plan (renamed or plan-gated by OpenAI).\n` +
      `Fix: in chat pick a model from Settings → ChatGPT → models — that list is your plan's live access. ` +
      `Qube also auto-remaps stale defaults on the next message; resend to retry.`
    );
  }
  if (isChatGPT && /usage_limit_reached|usage_limit/i.test(raw)) {
    return (
      `${base}\n\n${model} hit your ChatGPT plan's usage limit (OpenAI enforces this on your account, not Qube).\n` +
      `Fix: wait for the reset window, pick a smaller ChatGPT model, or switch to another provider (Ollama works locally).`
    );
  }
  if (isChatGPT && /rate_limited/i.test(raw)) {
    return (
      `${base}\n\n${model} was throttled by Qube's local ChatGPT proxy (too many model calls in a minute).\n` +
      `Fix: retry in a minute. Long agent runs with many tool steps can trip this, but it is not an OpenAI quota error.`
    );
  }

  if (/only be used from within OpenCode|FreeTier/i.test(raw)) {
    return (
      `${base}\n\n${model} is an OpenCode Zen free-tier model, which OpenCode only serves to its own official client. ` +
      `This block comes from OpenCode, not Qube.\n` +
      `Fix: in Settings → Model use a paid Zen model (add billing at https://opencode.ai/zen), ` +
      `or switch to another provider (Ollama works locally with no key).`
    );
  }
  if (/rate limit|rate_limited|429|FreeUsageLimit/i.test(raw)) {
    return (
      `${base}\n\n${model} is rate-limited / out of chat quota (429). ` +
      `Note: Settings checks the key by listing models — that passes even when chat quota is gone.\n` +
      `Fix: check billing/credits on the provider dashboard, wait 1-2 min, try a smaller/cheaper model, ` +
      `or use Ollama locally. For Mistral free keys the chat quota is often 0.`
    );
  }
  if (/401|invalid.*api.*key|unauthorized|authentication_failed|AuthError.*[Ii]nvalid/i.test(raw)) {
    return (
      `${base}\n\n${model} rejected the API key (401).\n` +
      `Fix: open Settings → Model, re-enter the key for this provider, then pick the model again.`
    );
  }
  if (/blocked by upstream|workspace.*blocked|403/i.test(raw)) {
    return (
      `${base}\n\n${model} was blocked upstream (403) — account/workspace flagged or model disabled.\n` +
      `Fix: check the provider dashboard (billing, workspace status, enabled models).`
    );
  }
  if (/404|not found|no such model/i.test(raw)) {
    return (
      `${base}\n\n${model} was not found on this endpoint (404).\n` +
      `Fix: refresh models in Settings (the model may be deprecated/renamed), ` +
      `or check the base URL. Zen GPT models need /responses, others /chat/completions — Qube routes this automatically for the built-in Zen provider.`
    );
  }
  if (/Anthropic Messages API|Google Generative API|SystemOne/i.test(raw)) {
    return base;
  }
  if (/an error occurred/i.test(raw)) {
    return (
      `${base}\n\n${model} failed. Open Settings → Model and try another model, or wait 1-2 min. ` +
      `If it persists, check billing/quota on the provider dashboard.`
    );
  }
  return base;
}
