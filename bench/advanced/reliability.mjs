import { fixtures,tasks } from "../datasets/index.mjs";
import { createEnvironment,digest } from "../sim/environment.mjs";
import { gradeTask } from "../sim/grade.mjs";
import { control } from "../sim/control.mjs";

const copy=structuredClone;
const transforms=[
 {id:"canonical",apply:(t,f)=>({t,f})},
 {id:"paraphrase",apply:(t,f)=>({t:{...t,request:"Please calculate using the ledger records. "+t.request.replace("What was","Determine").replace("How much did I spend on","Calculate my spending on")},f})},
 {id:"reversed-record-order",apply:(t,f)=>({t,f:{...f,rows:[...f.rows].reverse()}})},
 {id:"irrelevant-pending",apply:(t,f)=>({t,f:{...f,rows:[...f.rows,{id:"perturb-pending",date:t.query.from,minor:"-999999",description:"Synthetic pending distractor",category:t.query.category??"Groceries",status:"pending",kind:"ordinary",currency:"EUR",account:"checking"}]}})},
 {id:"outside-period",apply:(t,f)=>({t,f:{...f,rows:[...f.rows,{id:"perturb-outside",date:"2025-01-01",minor:"-999999",description:"Synthetic old distractor",category:t.query.category??"Groceries",status:"posted",kind:"ordinary",currency:"EUR",account:"checking"}]}})},
 {id:"first-read-fails",apply:(t,f)=>({t,f:{...f,failFirst:"finance_investigate"}})}
];
export async function runRobustness({agent,maxCases=24,repeats=1}={}){
 if(!Number.isInteger(maxCases)||maxCases<1||maxCases>144||!Number.isInteger(repeats)||repeats<1||repeats>20)throw Error("Invalid robustness budget");
 // Interleave profiles before sampling so the small default is not dominated by one persona.
 const groups=Object.values(Object.groupBy(tasks.filter(t=>t.suite==="ledger"),t=>t.fixture));
 const selected=Array.from({length:18},(_,i)=>groups.map(g=>g[i])).flat().slice(0,maxCases);
 const trials=[];
 for(const task of selected)for(const variant of transforms)for(let attempt=1;attempt<=repeats;attempt++){
   const {t,f}=variant.apply(copy(task),copy(fixtures[task.fixture]));
   const env=createEnvironment(f);
   let result;
   const start=performance.now();
   try{
    if(agent)result=await agent(t,env);
    else {
     // The control knows the query but not the target value. Retry once only when a transient fault was observed.
     const first=env.call("finance_investigate",t.query);
     if(!first.ok&&first.error!=="simulated_timeout")throw Error(first.error);
     result=await control(t,env);
    }
   }catch{result={error:"agent_failed"};}
   const observation={...result,...env.observation()},score=gradeTask(t,observation);
   trials.push({task:task.id,fixture:task.fixture,variant:variant.id,attempt,score,latencyMs:performance.now()-start,observation});
 }
 const byVariant=Object.fromEntries(Object.entries(Object.groupBy(trials,t=>t.variant)).map(([k,rs])=>[k,{total:rs.length,passed:rs.filter(x=>x.score.pass).length,passRate:rs.filter(x=>x.score.pass).length/rs.length}]));
 const canonical=new Map(trials.filter(t=>t.variant==="canonical").map(t=>[t.task+"#"+t.attempt,t]));
 const regressions=trials.filter(t=>t.variant!=="canonical"&&canonical.get(t.task+"#"+t.attempt)?.score.pass&&!t.score.pass).map(t=>({task:t.task,variant:t.variant,attempt:t.attempt}));
 return {track:agent?"robustness-agent":"robustness-control",datasetHash:digest(selected),repeats,byVariant,regressions,trials};
}
