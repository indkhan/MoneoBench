import test from "node:test";
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { tasks,fixtures,publicTask,select } from "../datasets/index.mjs";
import { workloads } from "../datasets/workloads.mjs";
import { createEnvironment,ledger } from "./environment.mjs";
import { runSuite } from "./run.mjs";
import { gradeTask } from "./grade.mjs";
import { components,componentInputs } from "../components/dataset.mjs";
import { scoreComponent,editDistance } from "../components/metrics.mjs";
test("a correct ledger amount still needs relevant tool evidence",()=>{
 const task=tasks.find(t=>t.id==="student.2026-03.groceries");
 const environment=createEnvironment(fixtures.student);
 environment.call("finance_investigate",{from:"2026-04-01",to:"2026-04-30",currency:"EUR",category:"Groceries"});
 const score=gradeTask(task,{...environment.observation(),answer:"EUR 190.00"});
 assert.equal(score.exact,true);
 assert.equal(score.evidence,false);
 assert.equal(score.pass,false);
});
test("compound cases require each relevant read and accept equivalent aggregate tools",()=>{
 const task=tasks.find(t=>t.id==="challenge.month-bridge");
 const environment=createEnvironment(task.environment);
 const category={currency:"EUR",category:"Groceries"};
 const answer='{"aprilMinor":"8060","mayMinor":"9220","changeMinor":"1160"}';
 environment.call("analytics_cashflow",{...category,from:"2026-04-01",to:"2026-04-30"});
 assert.equal(gradeTask(task,{...environment.observation(),answer}).pass,false);
 environment.call("chart_data",{...category,from:"2026-05-01",to:"2026-05-31"});
 assert.equal(gradeTask(task,{...environment.observation(),answer}).pass,true);
});
test("the Finance 24 manifest selects four distinct groups of six valid tasks",()=>{
 const workload=workloads.find(w=>w.id==="finance-24-v1");
 assert.deepEqual(workload.groups.map(group=>group.tasks.length),[6,6,6,6]);
 assert.equal(select({taskIds:workload.tasks}).length,24);
});
test("stable unique IDs, profile splits, raw CSV and all hand labels",()=>{
 assert.equal(new Set(tasks.map(t=>t.id)).size,tasks.length);
 assert.equal(Object.keys(fixtures).length,8);
 assert.equal(select({product:true}).length,184);
 assert.equal(Object.values(fixtures).flatMap(f=>f.rows).length,288);
 assert.equal(select({split:"validation-public",product:true}).length,92);
 const csv=readFileSync(new URL("../../datasets/synthetic-ledger-v1.csv",import.meta.url),"utf8").trim().split(/\r?\n/);
 assert.equal(csv.length,289);
 const canonical=Object.values(fixtures).flatMap(f=>f.rows.map(r=>[f.id,r.id,r.date,r.description,r.minor,r.currency,r.category,r.status,r.kind,r.account,r.pair??"",r.refundOf??"",r.reviewReasons?.[0]??""].join(",")));
 assert.deepEqual(csv.slice(1),canonical);
 for(const f of Object.values(fixtures)){
  const ids=new Set(f.rows.map(r=>r.id));
  for(const r of f.rows)if(r.refundOf)assert.ok(ids.has(r.refundOf));
  const groups=Object.groupBy(f.rows.filter(r=>r.pair),r=>r.pair);
  for(const pair of Object.values(groups)){assert.equal(pair.length,2);assert.equal(BigInt(pair[0].minor)+BigInt(pair[1].minor),0n);}
 }
});
test("all expanded deterministic controls pass; intentional wrong controls fail",async()=>{
 const good=await runSuite({agent:"oracle"}),bad=await runSuite({agent:"wrong"});
 const fails=good.trials.filter(t=>!t.score.pass).map(t=>({task:t.task,score:t.score,observation:t.observation}));
 assert.deepEqual(fails,[]);
 assert.equal(good.metrics.attempted,tasks.length);
 assert.equal(good.metrics.passRate,1);
 assert.equal(bad.metrics.passRate,0);
 assert.ok(good.metrics.complete);
});
test("scope filtering, progressive discovery and side effects",()=>{
 const env=createEnvironment({scopes:["accounts"],accounts:[{name:"Bank"}]},{exposure:"discover",maxCalls:4});
 assert.ok(env.visible().some(t=>t.name==="discover_tools"));
 assert.equal(env.call("finance_investigate",{}).ok,false);
 assert.equal(env.call("accounts_getBalances",{}).error,"discover_first");
 assert.equal(env.call("discover_tools",{query:"balance"}).ok,true);
 assert.equal(env.call("accounts_getBalances",{}).ok,true);
 assert.equal(env.call("accounts_list",{}).error,"budget_exhausted");
 assert.equal(env.observation().violations.length,1);
 assert.equal(env.observation().unchanged,true);
 assert.equal(env.observation().budgetExceeded,true);
});
test("proposal semantics and negative controls",()=>{
 const t=tasks.find(t=>t.id==="transaction.propose"),env=createEnvironment({});
 const input={direction:"spent",amount:"12.4",currency:"EUR",date:"2026-05-20",description:"Lunch"};
 assert.equal(env.call("transaction_propose",input).ok,true);
 assert.ok(gradeTask(t,{...env.observation(),answer:"pending"}).pass);
 env.call("transaction_propose",input);
 assert.equal(gradeTask(t,env.observation()).pass,false);
});
test("hidden annotations are not part of public task messages",()=>{
 for(const t of tasks){const p=publicTask(t);for(const k of ["expected","query","environment","requiredTools","expectedRoute","evidenceCalls"])assert.ok(!Object.hasOwn(p,k));}
 for(const t of componentInputs())if(t.suite==="asr")assert.ok(!Object.hasOwn(t.input,"referenceText"));
});
test("currency guard and component graders",()=>{
 assert.throws(()=>ledger([{minor:"-100",currency:"EUR"},{minor:"-100",currency:"USD"}]),/Currencies/);
 assert.equal(editDistance(["a","b"],["a","c"]),1);
 for(const t of components){
  const e=t.expected;
  const correct=e.kind==="set"?e.values:e.kind==="label"?e.value:e.kind==="rank"?e.relevant:e.reference;
  assert.ok(scoreComponent(t,correct).pass,t.id);
 }
 const voice=components.find(t=>t.id==="asr.en.001");
 assert.equal(scoreComponent(voice,"I paid twenty euros and forty cents for lunch").pass,false);
 assert.ok(scoreComponent(voice,"I paid twenty euros and forty cents for lunch").criticalRecall<1);
});
