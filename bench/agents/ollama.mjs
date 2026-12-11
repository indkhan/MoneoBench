import { createInterface } from "node:readline";

function chatEndpoint(origin = "http://127.0.0.1:11434") {
  const url = new URL(origin);
  if (url.protocol !== "http:" || !["127.0.0.1", "[::1]", "localhost"].includes(url.hostname) ||
      url.username || url.password || url.pathname !== "/" || url.search || url.hash) {
    throw Error("ollamaOrigin must be a loopback HTTP origin");
  }
  if (url.hostname === "localhost") url.hostname = "127.0.0.1";
  return new URL("/api/chat", url);
}

function toolSchema({ name, description, arguments: args = {} }) {
  const fields = Object.entries(args);
  return {
    type: "function",
    function: {
      name,
      description,
      parameters: {
        type: "object",
        properties: Object.fromEntries(fields.map(([key, hint]) => [
          key, {
            type: hint.endsWith("nonnegative integer") ? "integer" : "string",
            description: hint,
          },
        ])),
        required: fields.filter(([, hint]) => !hint.startsWith("optional ")).map(([key]) => key),
      },
    },
  };
}

const lines = createInterface({ input: process.stdin, crlfDelay: Infinity });
const incoming = lines[Symbol.asyncIterator]();
const receive = async () => {
  const { value, done } = await incoming.next();
  if (done) throw Error("Evaluator closed the input");
  return JSON.parse(value);
};
const send = message => process.stdout.write(JSON.stringify(message) + "\n");

try {
  const { type, task, tools, history, configuration = {} } = await receive();
  if (type !== "start" || typeof task?.request !== "string") throw Error("Expected an evaluation task");
  const { model, ollamaOrigin, maxOutputTokens = 512, contextLength, think = /(^|\/)qwen/i.test(model ?? "") ? false : undefined } = configuration;
  if (typeof model !== "string" || !model.trim() || /[-:]cloud$/i.test(model)) {
    throw Error("Set configuration.model to an installed local Ollama model");
  }
  if (!Number.isInteger(maxOutputTokens) || maxOutputTokens < 1 || maxOutputTokens > 8192) {
    throw Error("maxOutputTokens must be an integer from 1 to 8192");
  }
  if (contextLength !== undefined && (!Number.isInteger(contextLength) || contextLength < 2048 || contextLength > 262144)) {
    throw Error("contextLength must be an integer from 2048 to 262144");
  }
  const endpoint = chatEndpoint(ollamaOrigin);
  const catalog = new Map(tools.map(tool => [tool.name, toolSchema(tool)]));
  const messages = history.map(({ role, text }) => ({ role, content: text }));
  messages.push({ role: "user", content: task.request });

  let callId = 0;
  let inputTokens = 0;
  let outputTokens = 0;
  let usageComplete = true;
  for (;;) {
    const response = await fetch(endpoint, {
      method: "POST",
      redirect: "error",
      headers: { "content-type": "application/json" },
      body: JSON.stringify({
        model, messages, tools: [...catalog.values()], stream: false, think,
        options: { temperature: 0, num_predict: maxOutputTokens, ...(contextLength ? { num_ctx: contextLength } : {}) },
      }),
    });
    if (!response.ok) throw Error("Ollama chat failed with HTTP " + response.status);
    const { message, model: observedModel, prompt_eval_count, eval_count } = await response.json();
    if (Number.isSafeInteger(prompt_eval_count) && Number.isSafeInteger(eval_count)) {
      inputTokens += prompt_eval_count;
      outputTokens += eval_count;
    } else {
      usageComplete = false;
    }
    if (message?.role !== "assistant") throw Error("Ollama returned an invalid chat message");
    const { content, tool_calls: calls = [] } = message;
    if (!calls.length) {
      if (typeof content !== "string") throw Error("Ollama returned no answer");
      send({
        type: "final", answer: content, model: observedModel,
        usage: usageComplete ? {
          input_tokens: inputTokens, output_tokens: outputTokens, total_tokens: inputTokens + outputTokens,
        } : undefined,
      });
      break;
    }

    messages.push(message);
    for (const { function: call } of calls) {
      if (typeof call?.name !== "string") throw Error("Ollama returned an invalid tool call");
      const id = String(++callId);
      send({ type: "tool", id, name: call.name, input: call.arguments });
      const { type: resultType, id: resultId, ...result } = await receive();
      if (resultType !== "tool_result" || resultId !== id) throw Error("Unexpected tool response");
      messages.push({ role: "tool", tool_name: call.name, content: JSON.stringify(result) });
      if (call.name === "discover_tools" && result.ok) {
        for (const tool of result.data) catalog.set(tool.name, toolSchema(tool));
      }
    }
  }
} finally {
  lines.close();
}
