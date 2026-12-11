import { mkdir, readFile, writeFile } from "node:fs/promises";
import { join } from "node:path";
import { parseArgs } from "node:util";
import { listFreeModels } from "./agents/openrouter.mjs";
import { replayFreeModel } from "./evidence-replay.mjs";
import { evaluationHash } from "./sim/protocol.mjs";

const { values } = parseArgs({
  options: { "all-free": { type: "boolean" }, resume: { type: "boolean" },
    model: { type: "string" }, output: { type: "string", default: "results/free-models" } },
});
if (Boolean(values.model) === Boolean(values["all-free"])) throw Error("Use --model ID or --all-free");
const models = (await listFreeModels()).filter(model => values["all-free"] || model.id === values.model);
if (!models.length) throw Error("No matching zero-priced text models in the OpenRouter catalog");
models.sort((a, b) => Number(b.id.startsWith("meta/muse")) - Number(a.id.startsWith("meta/muse")));
await mkdir(values.output, { recursive: true });

const index = new Map();
const currentEvaluation = evaluationHash("evidence-replay");
let next = 0;
let blocked = false;
async function worker() {
  while (next < models.length && !blocked) {
    const model = models[next++];
    const file = model.id.replace(/[^a-z0-9.-]+/ig, "-") + ".json";
    const path = join(values.output, file);
    const saved = values.resume ? await readFile(path, "utf8").then(JSON.parse).catch(() => null) : null;
    const report = saved?.metrics.complete && saved.evaluationHash === currentEvaluation
      ? saved : await replayFreeModel(model.id);
    await writeFile(path, JSON.stringify(report, null, 2) + "\n");
    index.set(model.id, { ...model, file });
    console.log(model.id, report.metrics.passed + "/" + report.metrics.attempted, report.error ?? "scored");
    if (report.error === "openrouter_rate_limited") blocked = true;
  }
}
await Promise.all(Array.from({ length: Math.min(models.length, 4) }, worker));
await writeFile(join(values.output, "index.json"), JSON.stringify(models.map(model => index.get(model.id)).filter(Boolean), null, 2) + "\n");
