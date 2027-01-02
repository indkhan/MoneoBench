import { execFile } from "node:child_process";
import { mkdtemp, rm } from "node:fs/promises";
import { tmpdir } from "node:os";
import { join } from "node:path";

const MODEL_PATTERN = /^gemini-[a-z0-9.-]+$/;

export async function antigravityDecision(model, prompt, signal, { command = "agy", effort = "low" } = {}) {
  if (!MODEL_PATTERN.test(model)) return { error: "antigravity_invalid_model", blocked: true };
  if (effort && !["none", "low", "medium", "high", "xhigh", "max"].includes(effort)) {
    return { error: "antigravity_invalid_effort", blocked: true };
  }
  const cwd = await mkdtemp(join(tmpdir(), "moneobench-agy-"));
  try {
    const args = [
      "-p",
      "--output-format", "json",
      "--model", model,
      "--effort", effort,
      "--sandbox",
      "--disable-slash-commands",
    ];
    return await new Promise(resolve => {
      const child = execFile(command, args, { cwd, signal, windowsHide: true, maxBuffer: 8 * 1024 * 1024 }, (error, stdout, stderr) => {
        if (signal?.aborted) return resolve({ error: "antigravity_deadline_exceeded" });
        if (error?.code === "ENOENT") return resolve({ error: "antigravity_cli_missing", blocked: true });
        const raw = String(stdout || "").trim();
        const errMsg = String(stderr || error?.message || "").toLowerCase();
        if (!raw) {
          if (errMsg.includes("sign in") || errMsg.includes("auth") || errMsg.includes("login")) {
            return resolve({ error: "antigravity_access_denied", blocked: true });
          }
          if (errMsg.includes("rate limit") || errMsg.includes("quota") || errMsg.includes("429")) {
            return resolve({ error: "antigravity_rate_limited", blocked: true });
          }
          return resolve({ error: "antigravity_request_failed" });
        }
        try {
          const parsed = JSON.parse(raw);
          const text = String(parsed.result ?? parsed.text ?? parsed.output ?? "").trim();
          const u = parsed.usage ?? {};
          const usage = {
            input_tokens: u.input_tokens ?? u.prompt_tokens,
            cached_input_tokens: u.cached_input_tokens ?? u.cache_read_tokens ?? 0,
            output_tokens: u.output_tokens ?? u.completion_tokens,
            total_tokens: u.total_tokens,
          };
          return text ? resolve({ text, usage, model: parsed.model ?? model }) : resolve({ error: "antigravity_empty_answer", usage });
        } catch {
          return resolve({ text: raw, model });
        }
      });
      child.stdin?.on("error", () => {});
      child.stdin?.end(prompt);
    });
  } finally {
    await rm(cwd, { recursive: true, force: true }).catch(() => {});
  }
}
