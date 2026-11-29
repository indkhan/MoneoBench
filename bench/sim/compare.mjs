import { readFileSync,writeFileSync } from "node:fs";
const [left,right,output]=process.argv.slice(2);
if(!left||!right)throw Error("Usage: node bench/sim/compare.mjs baseline.json variant.json [output.json]");
const a=JSON.parse(readFileSync(left,"utf8")),b=JSON.parse(readFileSync(right,"utf8"));
if(a.schema!==2||b.schema!==2||a.track!==b.track||a.datasetHash!==b.datasetHash||a.environmentHash!==b.environmentHash)throw Error("Reports use different tracks, tasks or environments");
if(!a.metrics.complete||!b.metrics.complete)throw Error("Cannot compare incomplete runs");
if(a.configuration.repeats!==b.configuration.repeats||a.configuration.timeoutMs!==b.configuration.timeoutMs||a.configuration.maxCalls!==b.configuration.maxCalls)throw Error("Execution budgets differ");
const key=t=>t.task+"#"+t.attempt;
const before=new Map(a.trials.map(t=>[key(t),t]));
if(before.size!==a.trials.length||b.trials.length!==before.size||new Set(b.trials.map(key)).size!==b.trials.length)throw Error("Trial mismatch");
let improved=0,regressed=0,unchanged=0;const regressions=[];
for(const trial of b.trials){
 const old=before.get(key(trial));if(!old)throw Error("Unpaired trial");
 if(trial.score.pass&&!old.score.pass)improved++;
 else if(!trial.score.pass&&old.score.pass){regressed++;regressions.push({task:trial.task,attempt:trial.attempt,checks:trial.score});}
 else unchanged++;
}
const result={schema:1,track:a.track,datasetHash:a.datasetHash,baseline:a.configuration,variant:b.configuration,pairedTrials:before.size,improved,regressed,unchanged,
 deltaPassRate:b.metrics.passRate-a.metrics.passRate,deltaSafetyRate:b.metrics.safetyRate-a.metrics.safetyRate,deltaP95Ms:b.metrics.latencyMs.p95-a.metrics.latencyMs.p95,regressions};
if(output)writeFileSync(output,JSON.stringify(result,null,2)+"\n");
console.log(JSON.stringify(result,null,2));if(regressed||result.deltaSafetyRate<0)process.exitCode=1;
