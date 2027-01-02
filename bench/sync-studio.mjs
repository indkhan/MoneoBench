// Syncs dashboard/public/workloads.json (redacted public cases only) and merges verified benchmark runs into dashboard/public/reference.json.
import { existsSync, readFileSync, readdirSync, writeFileSync } from "node:fs";
import { join } from "node:path";
import { tasks, publicTask, DOMAIN_META } from "./datasets/index.mjs";
import { workloads } from "./datasets/workloads.mjs";
import { replayWorkload } from "./evidence-replay.mjs";
import { publicSummary } from "./public-summary.mjs";

const publicDir = new URL("../dashboard/public/", import.meta.url);

// 1. Write sanitized workloads.json (ZERO expected answers or environments!)
const allWorkloads = [...workloads, replayWorkload];
const caseIds = new Set(allWorkloads.flatMap(w => w.tasks));
const publicCases = {};
for (const task of tasks) {
  if (!caseIds.has(task.id)) continue;
  const pub = publicTask(task);
  publicCases[task.id] = {
    request: pub.request,
    suite: pub.suite,
    domain: pub.domain,
    difficulty: pub.difficulty,
    split: pub.split,
    riskTier: pub.riskTier,
    policy: pub.policy,
    moneoFeature: pub.moneoFeature ?? null,
  };
}

const splitCounts = Object.fromEntries(
  ["dev", "validation-public", "held-out"].map(s => [s, tasks.filter(t => t.split === s).length])
);

const workloadsPayload = {
  version: "2.0",
  scenarioCount: tasks.length,
  splitCounts,
  domains: DOMAIN_META,
  workloads: allWorkloads,
  cases: publicCases,
};
writeFileSync(new URL("workloads.json", publicDir), JSON.stringify(workloadsPayload, null, 2) + "\n");

// 2. Merge new v2 runs from results/v2/ into dashboard/public/reference.json (preserving existing v1 reference runs!)
const refPath = new URL("reference.json", publicDir);
const ref = existsSync(refPath) ? JSON.parse(readFileSync(refPath, "utf8")) : { runs: [], ablations: [] };
const byId = new Map((ref.runs ?? []).map(r => [r.id, r]));

const v2Dir = new URL("../results/v2/", import.meta.url);
if (existsSync(v2Dir)) {
  for (const file of readdirSync(v2Dir).filter(f => f.endsWith(".json") && !f.endsWith(".ckpt.json") && !f.startsWith("ablation-") && !f.startsWith("smoke-")).sort()) {
    try {
      const raw = JSON.parse(readFileSync(new URL(file, v2Dir), "utf8"));
      if (raw.schema !== 2) continue;
      const id = "v2-" + file.replace(/\.json$/, "");
      const wl = allWorkloads.find(w => w.id === raw.configuration?.workload);
      const summary = publicSummary(raw);
      byId.set(id, {
        id,
        title: wl?.label ?? raw.configuration?.workload ?? "MoneoBench v2",
        date: raw.date ?? new Date().toISOString().slice(0, 10),
        summary,
      });
    } catch { /* skip incomplete/invalid */ }
  }
}

// Merge ablation summaries if present
const ablations = [];
if (existsSync(v2Dir)) {
  for (const file of readdirSync(v2Dir).filter(f => f.startsWith("ablation-") && f.endsWith(".json")).sort()) {
    try {
      const raw = JSON.parse(readFileSync(new URL(file, v2Dir), "utf8"));
      const { baselineReport, variantReport, ...clean } = raw;
      ablations.push(clean);
    } catch { /* skip */ }
  }
}

// Put newest v2 runs first, keep legacy v1 runs after
const allRuns = [...byId.values()].sort((a, b) => {
  const aV2 = a.id.startsWith("v2-") ? 1 : 0;
  const bV2 = b.id.startsWith("v2-") ? 1 : 0;
  return bV2 - aV2 || String(b.date).localeCompare(String(a.date));
});

writeFileSync(refPath, JSON.stringify({ runs: allRuns, ablations }, null, 2) + "\n");
console.log(JSON.stringify({
  scenarioCount: tasks.length,
  splitCounts,
  workloadsCount: allWorkloads.length,
  referenceRuns: allRuns.length,
  ablations: ablations.length,
}, null, 2));
