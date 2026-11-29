import { readFileSync,writeFileSync,mkdirSync } from "node:fs";
import { dirname } from "node:path";
import { components,componentInputs } from "./dataset.mjs";
import { scoreComponent } from "./metrics.mjs";
const [mode,file,output]=process.argv.slice(2);
function write(path,value){mkdirSync(dirname(path),{recursive:true});writeFileSync(path,JSON.stringify(value,null,2)+"\n");}
if(mode==="export"){write(file??"results/component-inputs.json",componentInputs());}
else if(mode==="score"){
 const p=JSON.parse(readFileSync(file,"utf8"));
 const ids=new Set(components.map(t=>t.id));
 if(!p||typeof p!=="object"||Array.isArray(p)||Object.keys(p).some(id=>!ids.has(id)))throw Error("Predictions must be an object keyed by known component IDs");
 const rows=components.map(t=>({id:t.id,suite:t.suite,...(Object.hasOwn(p,t.id)?scoreComponent(t,p[t.id]):{pass:false,missing:true})}));
 const summary=Object.fromEntries(Object.entries(Object.groupBy(rows,r=>r.suite)).map(([k,v])=>[k,{total:v.length,passed:v.filter(r=>r.pass).length,missing:v.filter(r=>r.missing).length}]));
 const report={track:"component",summary,rows,notes:["Public labels; not held-out","Routing labels are proposed policy, not evidence that this router is optimal","ASR requires audio produced or recorded separately"]};
 write(output??"results/components.json",report);console.log(JSON.stringify(summary,null,2));if(rows.some(r=>!r.pass))process.exitCode=1;
}else throw Error("Use export [path] or score predictions.json [report.json]");
