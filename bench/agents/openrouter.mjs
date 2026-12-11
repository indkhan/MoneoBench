import { setTimeout as wait } from "node:timers/promises";

const endpoint = "https://openrouter.ai/api/v1/";
let nextRequest = 0;
const freeId = /^[a-z0-9._~/-]+:free$/i;
const isZeroPrice = value => (typeof value === "number" || typeof value === "string" && value.trim() !== "") && Number(value) === 0;

export async function listFreeModels(signal = AbortSignal.timeout(15_000)) {
  const response = await fetch(endpoint + "models", { signal, redirect: "error" });
  if (!response.ok) throw Error("OpenRouter catalog unavailable");
  const { data } = await response.json();
  return data.filter(m => freeId.test(m.id) && m.architecture?.output_modalities?.includes("text") &&
    isZeroPrice(m.pricing?.prompt) && isZeroPrice(m.pricing?.completion)).map(m => ({ id: m.id, name: m.name }));
}

export async function freeRequestStatus(signal = AbortSignal.timeout(10_000)) {
  if (!process.env.OPENROUTER_API_KEY) return null;
  const response = await fetch(endpoint + "key", {
    headers: { authorization: "Bearer " + process.env.OPENROUTER_API_KEY }, signal, redirect: "error",
  });
  if (!response.ok) return null;
  const { data } = await response.json();
  return data?.free_model_daily_requests ?? null;
}

export async function requestFreeModel(model, messages, { signal, maxTokens = 3500 } = {}) {
  if (!freeId.test(model)) return { error: "openrouter_free_model_required", blocked: true };
  if (!process.env.OPENROUTER_API_KEY) return { error: "openrouter_key_missing", blocked: true };
  const timestamp = Math.max(Date.now(), nextRequest);
  nextRequest = timestamp + 3150;
  try {
    await wait(Math.max(0, timestamp - Date.now()), undefined, { signal });
    const response = await fetch(endpoint + "chat/completions", {
      method: "POST", redirect: "error", signal,
      headers: { authorization: "Bearer " + process.env.OPENROUTER_API_KEY, "content-type": "application/json" },
      body: JSON.stringify({
        model, messages, max_tokens: maxTokens,
        reasoning: { effort: "low", exclude: true },
        provider: { max_price: { prompt: 0, completion: 0 } },
      }),
    });
    const body = await response.json();
    const status = Number(body.error?.code) || response.status;
    if (status === 429) {
      const quota = await freeRequestStatus(signal).catch(() => null);
      return {
        error: quota?.remaining > 0 ? "openrouter_provider_busy" : "openrouter_rate_limited",
        blocked: true,
      };
    }
    if (status === 401 || status === 403) return { error: "openrouter_access_denied", blocked: true };
    if (status === 402) return { error: "openrouter_credit_required", blocked: true };
    if (status === 404) return { error: "openrouter_model_unavailable", blocked: true };
    if (!response.ok || body.error) return { error: "openrouter_request_failed" };
    const usage = body.usage && {
      input_tokens: body.usage.prompt_tokens,
      cached_input_tokens: body.usage.prompt_tokens_details?.cached_tokens,
      output_tokens: body.usage.completion_tokens,
      total_tokens: body.usage.total_tokens,
    };
    const choice = body.choices?.[0];
    if (choice?.error || typeof choice?.message?.content !== "string" || !choice.message.content.trim()) {
      return { usage, error: "openrouter_empty_answer" };
    }
    return { text: choice.message.content, model: body.model, usage };
  } catch {
    return { error: signal?.aborted ? "openrouter_deadline_exceeded" : "openrouter_connection_failed" };
  }
}
