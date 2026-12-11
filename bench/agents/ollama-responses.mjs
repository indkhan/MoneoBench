import { createServer } from "node:http";
import { parseArgs } from "node:util";
import { Readable } from "node:stream";
import { pipeline } from "node:stream/promises";

const { values } = parseArgs({
  options: {
    port: { type: "string", default: "11440" },
    "ollama-port": { type: "string", default: "11434" },
    "max-output-tokens": { type: "string", default: "384" },
  },
});
const port = Number(values.port);
const ollamaPort = Number(values["ollama-port"]);
const maxOutputTokens = Number(values["max-output-tokens"]);
if (![port, ollamaPort].every(n => Number.isInteger(n) && n > 1023 && n <= 65535) ||
    port === ollamaPort || !Number.isSafeInteger(maxOutputTokens) || maxOutputTokens < 1) {
  throw Error("Use different loopback ports and a positive output-token cap");
}

// Keep Moneo's Responses stream and tools intact. Only the local inference
// settings change. The relay never sends credentials to Ollama.
createServer(async (request, response) => {
  if (request.method !== "POST" || request.url !== "/v1/responses") {
    response.writeHead(404).end();
    return;
  }
  const controller = new AbortController();
  response.once("close", () => controller.abort());
  try {
    const chunks = [];
    let bytes = 0;
    for await (const chunk of request) {
      bytes += chunk.length;
      if (bytes > 4_000_000) {
        response.writeHead(413).end();
        return;
      }
      chunks.push(chunk);
    }

    const body = JSON.parse(Buffer.concat(chunks).toString("utf8"));
    const upstream = await fetch(`http://127.0.0.1:${ollamaPort}/v1/responses`, {
      method: "POST",
      redirect: "error",
      headers: { "content-type": "application/json" },
      body: JSON.stringify({
        ...body,
        think: false,
        reasoning: { effort: "none" },
        max_output_tokens: Math.min(body.max_output_tokens ?? maxOutputTokens, maxOutputTokens),
        temperature: 0,
      }),
      signal: controller.signal,
    });
    response.writeHead(upstream.status, {
      "content-type": upstream.headers.get("content-type") ?? "application/json",
    });
    if (upstream.body) await pipeline(Readable.fromWeb(upstream.body), response);
    else response.end();
  } catch {
    if (!response.headersSent) response.writeHead(502);
    response.end();
  }
}).listen(port, "127.0.0.1", () => console.log(`Ollama Responses relay on http://127.0.0.1:${port}/v1`));
