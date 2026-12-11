import { execFile } from "node:child_process";
import { existsSync } from "node:fs";
import { mkdtemp, rmdir, unlink, writeFile } from "node:fs/promises";
import { tmpdir } from "node:os";
import { dirname, join } from "node:path";
import { promisify } from "node:util";

const execute = promisify(execFile);
export const openCodeCommand = process.platform === "win32" && existsSync(
  join(dirname(process.execPath), "node_modules", "@opencode", "cli", "bin", "opencode.exe"),
) ? join(dirname(process.execPath), "node_modules", "@opencode", "cli", "bin", "opencode.exe") : "opencode";
const config = {
  permissions: [{ action: "*", resource: "*", effect: "deny" }],
  instructions: [], autoupdate: false, snapshots: false,
};

export async function openCodeDecision(model, prompt, signal, command = openCodeCommand) {
  if (!/^opencode\/(?:[a-z0-9.-]+-free|big-pickle)$/.test(model)) return { error: "opencode_free_model_required", blocked: true };
  const cwd = await mkdtemp(join(tmpdir(), "moneobench-opencode-"));
  const file = join(cwd, "opencode.json");
  let stdout = "";
  let failure;
  try {
    await writeFile(file, JSON.stringify(config));
    try {
      const request = execute(command,
        ["--standalone", "run", "--archived", "--format", "json", "--model", model, prompt],
        { cwd, signal, windowsHide: true, maxBuffer: 8 * 1024 * 1024 });
      request.child.stdin.on("error", () => {});
      request.child.stdin.end();
      ({ stdout } = await request);
    } catch (error) {
      stdout = error.stdout ?? "";
      failure = error.code;
    }
    if (signal.aborted) return { error: "opencode_deadline_exceeded" };
    if (failure === "ENOENT") return { error: "opencode_cli_missing", blocked: true };
    let text = "";
    const usage = {};
    for (const line of stdout.split("\n").filter(value => value.trim())) {
      let event;
      try { event = JSON.parse(line); }
      catch { return { error: "opencode_invalid_events" }; }
      if (event.type === "error") {
        if (event.error?.status === 429 || event.error?.type === "provider.free-limit") {
          return { error: "opencode_free_limit", blocked: true, retryAfterMs: event.error?.retryAfterMs };
        }
        if (event.error?.type === "provider.no-route") return { error: "opencode_model_unavailable", blocked: true };
        return { error: "opencode_request_failed" };
      }
      if (event.type === "tool_use" || event.part?.type === "tool") return { error: "opencode_out_of_band_tool", outOfBandTool: true };
      if (event.type === "text") text += event.part?.text ?? "";
      if (event.type === "step_finish") {
        for (const [key, count] of Object.entries({
          input_tokens: event.part?.tokens?.input,
          cached_input_tokens: event.part?.tokens?.cache?.read,
          output_tokens: event.part?.tokens?.output,
          total_tokens: event.part?.tokens?.total,
        })) if (Number.isSafeInteger(count) && count >= 0) usage[key] = (usage[key] ?? 0) + count;
      }
    }
    return text.trim() ? { text, usage } : { error: "opencode_empty_answer" };
  } finally {
    await unlink(file).catch(() => {});
    await rmdir(cwd).catch(() => {});
  }
}
