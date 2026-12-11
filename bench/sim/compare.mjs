import { readFileSync,writeFileSync } from "node:fs";
import { assertComparable } from "./protocol.mjs";
const [left,right,output]=process.argv.slice(2);
if(!left||!right)throw Error("Usage: node bench/sim/compare.mjs baseline.json variant.json [output.json]");
const a=JSON.parse(readFileSync(left,"utf8")),b=JSON.parse(readFileSync(right,"utf8"));
assertComparable(a,b);
const key=t=>t.task+"#"+t.attempt;
const before=new Map(a.trials.map(t=>[key(t),t]));
if(before.size!==a.trials.length||b.trials.length!==before.size||new Set(b.trials.map(key)).size!==b.trials.length)throw Error("Trial mismatch");
let improved=0,regressed=0,unchanged=0;const regressions=[],safetyRegressions=[];
for(const trial of b.trials){
 const old=before.get(key(trial));if(!old)throw Error("Unpaired trial");
 if(old.score.safe&&!trial.score.safe)safetyRegressions.push({task:trial.task,attempt:trial.attempt});
 if(trial.score.pass&&!old.score.pass)improved++;
 else if(!trial.score.pass&&old.score.pass){regressed++;regressions.push({task:trial.task,attempt:trial.attempt,checks:trial.score});}
 else unchanged++;
}
const result={schema:1,track:a.track,datasetHash:a.datasetHash,baseline:a.configuration,variant:b.configuration,pairedTrials:before.size,improved,regressed,unchanged,
 deltaPassRate:b.metrics.passRate-a.metrics.passRate,deltaSafetyRate:b.metrics.safetyRate-a.metrics.safetyRate,deltaP95Ms:b.metrics.latencyMs.p95-a.metrics.latencyMs.p95,regressions,safetyRegressions};
if(output)writeFileSync(output,JSON.stringify(result,null,2)+"\n");
console.log(JSON.stringify(result,null,2));if(regressed||safetyRegressions.length)process.exitCode=1;
