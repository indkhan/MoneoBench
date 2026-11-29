import { readFileSync,writeFileSync,mkdirSync } from "node:fs";
import { dirname } from "node:path";
import { parseArgs } from "node:util";
import { workflows,runWorkflow,workflowControl } from "./workflows.mjs";
import { runRobustness } from "./reliability.mjs";
import { analyzeReport,pairedInterval } from "./statistics.mjs";
import { opportunities,opportunityInput,opportunityControl,gradeOpportunity } from "./opportunities.mjs";
import { voiceScenarios,voiceInputs,voiceControl,gradeVoice } from "./voice-events.mjs";
import { external } from "../sim/external.mjs";
const {values:v,positionals:[mode]}=parseArgs({allowPositionals:true,options:{
 output:{type:"string",default:"results/advanced.json"},agent:{type:"string",default:"control"},command:{type:"string"},arg:{type:"string",multiple:true},"env-name":{type:"string",multiple:true},
 input:{type:"string"},baseline:{type:"string"},cases:{type:"string",default:"24"},repeats:{type:"string",default:"1"}
},strict:true});
const read=path=>JSON.parse(readFileSync(path,"utf8"));
const write=(path,data)=>{mkdirSync(dirname(path),{recursive:true});writeFileSync(path,JSON.stringify(data,null,2)+"\n");};
if(v.agent==="external"&&!["workflows","robustness"].includes(mode))throw Error("External mode is supported for workflows and robustness only; other tracks accept prediction files");
const agent=v.agent==="external"?(t,env)=>external(t,env,{command:v.command,args:v.arg??[],extraEnv:v["env-name"]??[]}):undefined;
if(!["control","external"].includes(v.agent)||(v.agent==="external"&&!v.command))throw Error("External mode requires --command");
let report;
if(mode==="workflows"){
 const rows=[];for(const w of workflows)rows.push(await runWorkflow(w,agent??workflowControl));
 report={track:agent?"workflow-agent":"workflow-control",total:rows.length,passed:rows.filter(r=>r.pass).length,rows};
}else if(mode==="robustness"){
 report=await runRobustness({agent,maxCases:Number(v.cases),repeats:Number(v.repeats)});
 report.total=report.trials.length;report.passed=report.trials.filter(t=>t.score.pass).length;
}else if(mode==="stats"){
 report=v.baseline?pairedInterval(read(v.baseline),read(v.input)):analyzeReport(read(v.input));
}else if(mode==="opportunity-export"){
 report=opportunities.map(opportunityInput);
}else if(mode==="opportunities"){
 const predictions=v.input?read(v.input):null;
 const rows=opportunities.map(t=>({id:t.id,...gradeOpportunity(t,predictions?predictions[t.id]:opportunityControl(t))}));
 report={track:predictions?"opportunity-predictions":"opportunity-control",total:rows.length,passed:rows.filter(r=>r.pass).length,rows};
}else if(mode==="voice"){
 const predictions=v.input?read(v.input):null;
 const rows=voiceScenarios.map(t=>({id:t.id,...gradeVoice(t,predictions?predictions[t.id]:voiceControl(t))}));
 report={track:predictions?"voice-trace-predictions":"voice-trace-control",total:rows.length,passed:rows.filter(r=>r.pass).length,rows};
}else if(mode==="voice-export"){
 report=voiceInputs();
}else throw Error("Use workflows, robustness, stats, opportunity-export, opportunities, voice-export or voice");
write(v.output,report);console.log(JSON.stringify({mode,track:report.track,total:report.total,passed:report.passed,output:v.output},null,2));
if(report.total!==undefined&&report.passed!==report.total)process.exitCode=1;
