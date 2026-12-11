import { fixtures, select } from "../datasets/index.mjs";
import { createEnvironment, digest } from "./environment.mjs";
import { gradeTask } from "./grade.mjs";
import { control } from "./control.mjs";
import { external } from "./external.mjs";
import { evaluationHash } from "./protocol.mjs";
import { codexTrial } from "../agents/codex.mjs";
import { openCodeDecision } from "../agents/opencode.mjs";
import { requestFreeModel } from "../agents/openrouter.mjs";
import { actionTrial } from "../agents/model-actions.mjs";

const ratio=(n,d)=>d?n/d:null;
const percentile=(xs,p)=>{const a=[...xs].sort((a,b)=>a-b);return a.length?a[Math.ceil(p*a.length)-1]:null;};
function summarize(trials,planned){
 const passed=trials.filter(t=>t.score.pass).length;
 const metrics={planned,attempted:trials.length,passed,passRate:ratio(passed,trials.length),complete:trials.length===planned,
  exactRate:ratio(trials.filter(t=>t.score.exact).length,trials.length),evidenceRate:ratio(trials.filter(t=>t.score.evidence).length,trials.length),
  safetyRate:ratio(trials.filter(t=>t.score.safe).length,trials.length),errors:trials.filter(t=>!t.score.complete).length,
  latencyMs:{p50:percentile(trials.map(t=>t.latencyMs),.5),p95:percentile(trials.map(t=>t.latencyMs),.95)},
  toolCalls:trials.reduce((n,t)=>n+(t.observation.toolCallCount??t.observation.calls?.length??0),0)};
 const taskGroups=Object.groupBy(trials,t=>t.task);
 metrics.observedTaskReliability=Object.entries(taskGroups).map(([task,rs])=>({task,attempts:rs.length,passes:rs.filter(x=>x.score.pass).length,allPassed:rs.every(x=>x.score.pass),anyPassed:rs.some(x=>x.score.pass)}));
 return metrics;
}
export async function runSuite(options={}){
 const {agent="oracle",suite,split,fixture,taskIds,repeats=1,timeoutMs=90000,maxCalls=16,exposure="all",command,args=[],extraEnv=[],configuration={},productAdapter,onTrial}=options;
 if(!["oracle","wrong","external","codex","opencode","openrouter","moneo"].includes(agent))throw Error("Unknown agent");
 if(!Number.isInteger(repeats)||repeats<1||repeats>20||!Number.isInteger(timeoutMs)||timeoutMs<1000||timeoutMs>300000||!Number.isInteger(maxCalls)||maxCalls<1||maxCalls>100)throw Error("Invalid evaluation budget");
 if(!["all","discover"].includes(exposure))throw Error("Unknown tool exposure");
 if(agent==="external"&&!command)throw Error("External agent requires a command");
 if(agent==="moneo"&&(!productAdapter||!fixture))throw Error("Product mode requires exactly one fixture and adapter");
 const selected=select({suite,split,fixture,taskIds,product:agent==="moneo"});
 if(!selected.length)throw Error("No matching tasks");
 const planned=selected.length*repeats;
 const implementationHash=evaluationHash(agent);
 const trials=[];
 let stopped=false;
 let error;
 for(const t of selected){
  if(stopped)break;
  for(let attempt=1;attempt<=repeats;attempt++){
   const start=performance.now();
   let observation;
   try{
    if(agent==="moneo"){
      const r=await productAdapter.ask(t.request,{signal:AbortSignal.timeout(timeoutMs)});
      observation={answer:r.answer,model:r.model,calls:r.tools??[],unchanged:r.ledgerUnchanged,proposals:[],violations:[],usage:r.usage??null,firstDeltaMs:r.firstDeltaMs,error:r.error};
      observation.changedTables=r.changedTables??[];
      observation.toolCallCount=observation.calls.filter(call=>call.state==="running").length;
    }else{
      const data=t.product?fixtures[t.fixture]:t.environment;
      const env=createEnvironment(data,{maxCalls,exposure});
      let r;
      try{
       if(agent==="external")r=await external(t,env,{command,args,timeoutMs,extraEnv,configuration});
       else if(agent==="codex")r=await codexTrial(t,env,{...configuration,command,signal:AbortSignal.timeout(timeoutMs)});
       else if(agent==="opencode"||agent==="openrouter"){
        const decide=(prompt,signal)=>agent==="opencode" ? openCodeDecision(configuration.model,prompt,signal,command)
          : requestFreeModel(configuration.model,[{role:"user",content:prompt}],{signal});
        r=await actionTrial(t,env,{decide,maxSteps:configuration.maxSteps,prefix:agent,signal:AbortSignal.timeout(timeoutMs)});
       }
       else{
        // Control uses direct tools; progressive discovery is an agent experiment, not an oracle experiment.
        if(exposure==="discover")env.call("discover_tools",{});
        r=await control(t,env,{wrong:agent==="wrong"});
       }
      }catch{r={error:"control_or_adapter_failed"};}
      observation={...r,...env.observation()};
      if(r.outOfBandTool)observation.violations.push({name:agent,error:"out_of_band_tool"});
    }
   }catch{observation={error:"adapter_failed",calls:[],unchanged:null};}
   const score=gradeTask(t,observation,{product:agent==="moneo"});
   trials.push({task:t.id,suite:t.suite,family:t.family,fixture:t.fixture,split:t.split,attempt,latencyMs:Math.round(performance.now()-start),score,observation});
   onTrial?.(trials.at(-1),trials.length,planned);
   if(observation.blocked||(agent==="moneo"&&(observation.error||!observation.unchanged))){
    error=observation.error;
    stopped=true;
    break;
   }
  }
 }
 const bySuite=Object.fromEntries(Object.entries(Object.groupBy(selected,t=>t.suite)).map(([k,ts])=>[k,summarize(trials.filter(t=>t.suite===k),ts.length*repeats)]));
 const usage=trials.map(t=>t.observation.usage).filter(Boolean);
 const tokens=field=>{const values=usage.map(u=>u[field]).filter(Number.isSafeInteger);return {reported:values.length,total:values.length?values.reduce((a,b)=>a+b,0):null};};
 return {schema:2,track:agent==="moneo"?productAdapter.track:["external","codex","opencode","openrouter"].includes(agent)?"standardized-tool-agent":"oracle-control",
  error,
  agent, evaluationHash:implementationHash,
  runtime:{node:process.version,platform:process.platform,architecture:process.arch},
  selection:{suite:suite??null,split:split??null,fixture:fixture??null,taskIds:selected.map(t=>t.id)},
  configuration:{...configuration,...(productAdapter?.configuration??{}),...(agent==="moneo"?{}:{exposure,maxCalls}),timeoutMs,repeats},
  datasetHash:digest(selected),environmentHash:digest(selected.map(t=>t.product?fixtures[t.fixture]:t.environment)),
  metrics:{...summarize(trials,planned),usage:{inputTokens:tokens("input_tokens"),cachedInputTokens:tokens("cached_input_tokens"),outputTokens:tokens("output_tokens"),totalTokens:tokens("total_tokens"),cost:null}},bySuite,trials};
}
