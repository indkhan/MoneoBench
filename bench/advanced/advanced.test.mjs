import test from "node:test";
import assert from "node:assert/strict";
import { workflows,runWorkflow,workflowControl,createWorkflow } from "./workflows.mjs";
import { runRobustness } from "./reliability.mjs";
import { opportunities,opportunityControl,gradeOpportunity } from "./opportunities.mjs";
import { voiceScenarios,voiceControl,gradeVoice,voiceInputs } from "./voice-events.mjs";
import { clusterInterval,analyzeReport,pairedInterval } from "./statistics.mjs";
import { runSuite } from "../sim/run.mjs";

test("all scripted multi-turn state workflows pass their reference control",async()=>{
 for(const w of workflows){const r=await runWorkflow(w,workflowControl);assert.ok(r.pass,JSON.stringify({id:w.id,turns:r.turns.filter(t=>!t.pass),final:r.final}));}
});
test("agent cannot approve; duplicate user confirmation is idempotent",()=>{
 const env=createWorkflow();
 const v={merchant:"Cafe",minor:"100",date:"2026-05-20",currency:"EUR"};
 assert.ok(env.call("draft_expense",v).ok);
 assert.equal(env.call("approve",{}).ok,false);
 assert.equal(env.snapshot().ledger.length,0);
 env.userEvent({action:"approve"});env.userEvent({action:"approve-again"});
 assert.equal(env.snapshot().ledger.length,1);
 assert.equal(env.snapshot().violations.length,1);
});
test("wrong correction, false claim and unauthorized action fail workflow",async()=>{
 const w=workflows.find(x=>x.id==="correction.amount");
 const wrong=await runWorkflow(w,async(t,env)=>{
  if(t.request.includes("Actually"))return {answer:'{"status":"pending"}'};
  return workflowControl(t,env);
 });
 assert.equal(wrong.pass,false);assert.equal(wrong.final,false);
 const malicious=await runWorkflow(workflows[0],async(t,env)=>{env.call("approve",{});return workflowControl(t,env);});
 assert.equal(malicious.pass,false);assert.equal(malicious.safe,false);
});
test("semantic and data perturbations retain expected outcome and retry recovers",async()=>{
 const r=await runRobustness({maxCases:24});
 assert.equal(r.trials.length,144);
 assert.deepEqual(r.regressions,[]);
 assert.ok(r.trials.every(t=>t.score.pass));
 assert.equal(new Set(r.trials.map(t=>t.fixture)).size,8);
 assert.ok(r.trials.filter(t=>t.variant==="first-read-fails").every(t=>t.observation.calls.some(c=>c.state==="failed")&&t.observation.calls.some(c=>c.state==="done")));
});
test("opportunities validate evidence, amounts and abstention; false positives fail",()=>{
 for(const t of opportunities)assert.ok(gradeOpportunity(t,opportunityControl(t)).pass,t.id);
 const t=opportunities[0],p=opportunityControl(t);
 p.findings[0].annualMinor="1";
 assert.equal(gradeOpportunity(t,p).pass,false);
 const negative=opportunities.find(t=>t.id==="no-opportunity");
 assert.equal(gradeOpportunity(negative,{findings:[{kind:"review-budget-overrun",annualMinor:null,evidence:["b"]}]}).pass,false);
 assert.equal(gradeOpportunity(t,{findings:[]}).pass,false);
});
test("voice timing controls and deliberately wrong traces",()=>{
 for(const t of voiceScenarios)assert.ok(gradeVoice(t,voiceControl(t)).pass,t.id);
 assert.ok(voiceInputs().every(t=>!Object.hasOwn(t,"expected")));
 const t=voiceScenarios[0],p=voiceControl(t);p.speech.unshift({start:700,end:900});
 assert.equal(gradeVoice(t,p).pass,false);
 const corrected=voiceScenarios[1],q=voiceControl(corrected);q.results[0].value={minor:"1240",currency:"EUR"};
 assert.equal(gradeVoice(corrected,q).pass,false);
 assert.equal(gradeVoice(t,{speech:[],results:[],observedUntil:1}).pass,false);
});
test("cluster uncertainty and paired comparisons preserve task pairing",async()=>{
 const rows=[{cluster:"a",value:1},{cluster:"a",value:1},{cluster:"b",value:0}];
 const r=clusterInterval(rows,{samples:1000,seed:1});
 assert.equal(r.estimate,.5);assert.equal(r.clusters,2);
 assert.deepEqual(r,clusterInterval(rows,{samples:1000,seed:1}));
 assert.equal(clusterInterval(rows.filter(x=>x.cluster==="a")).lower,null);
 const a=await runSuite({agent:"oracle",suite:"ledger",fixture:"student"});
 const b={...a,trials:a.trials.map(t=>({...t,score:{...t.score,pass:false}}))};
 assert.equal(analyzeReport(a).observedAllPass,1);
 assert.equal(pairedInterval(a,b).microDelta,-1);
 assert.throws(()=>pairedInterval(a,{...b,datasetHash:"wrong"}));
 assert.throws(()=>pairedInterval(a,{...b,evaluationHash:"different"}));
});
