import { parseArgs } from "node:util";
import { mkdirSync, writeFileSync } from "node:fs";
import { dirname } from "node:path";
import { run, controlAdapter } from "./core.mjs";
import { connectMoneo } from "./moneo.mjs";
const { values } = parseArgs({ options: {
  agent: {type:"string", default:"oracle"}, checkout:{type:"string"},
  repeats:{type:"string", default:"3"}, output:{type:"string", default:"results/latest.json"},
  "real-ai":{type:"boolean"}, "allow-qa-seed":{type:"boolean"}, "timeout-ms":{type:"string",default:"90000"}
}, strict:true });
if (!["oracle","wrong","moneo"].includes(values.agent)) throw new Error("Unknown agent");
if (values.agent === "moneo" && (!values.checkout || !values["allow-qa-seed"])) throw new Error("Moneo requires --checkout and --allow-qa-seed (disposable QA backend only)");
if (values["real-ai"] && values.agent !== "moneo") throw new Error("--real-ai only applies to Moneo");
const repeats = Number(values.repeats), timeoutMs = Number(values["timeout-ms"]);
if (!Number.isInteger(repeats) || repeats < 1 || repeats > 20 || !Number.isInteger(timeoutMs) || timeoutMs < 1000 || timeoutMs > 300000) throw new Error("Invalid execution budget");
const adapter = values.agent === "moneo" ? await connectMoneo(values.checkout,{realAI:values["real-ai"]}) : controlAdapter({incorrect:values.agent==="wrong"});
try {
  const report = await run(adapter,{repeats,timeoutMs});
  mkdirSync(dirname(values.output),{recursive:true});
  writeFileSync(values.output,JSON.stringify(report,null,2)+"\n",{mode:0o600});
  console.log(JSON.stringify({track:report.track,attempted:report.attempted,planned:report.planned,passRate:report.passRate,p50Ms:report.p50Ms,p95Ms:report.p95Ms,report:values.output},null,2));
  if (!report.complete || report.passRate !== 1) process.exitCode = 1;
} finally { await adapter.close?.(); }
