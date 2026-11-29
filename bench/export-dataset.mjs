import { mkdirSync, writeFileSync } from "node:fs";
import { resolve } from "node:path";
import { fixtures,tasks,publicTask } from "./datasets/index.mjs";
import { digest } from "./sim/environment.mjs";
const output=resolve(process.argv[2]??"results/dataset");
mkdirSync(output,{recursive:true});
const write=(name,value)=>writeFileSync(resolve(output,name),JSON.stringify(value,null,2)+"\n");
const publicRows=tasks.map(publicTask);
write("tasks.json",publicRows);
write("ledger-fixtures.json",fixtures);
write("scenario-environments.json",Object.fromEntries(tasks.filter(t=>!t.product).map(t=>[t.id,t.environment])));
write("grader-expectations.json",tasks.map(({id,expected,query,requiredTools,expectedRoute})=>({id,expected,query,requiredTools,expectedRoute})));
const suites=Object.fromEntries(Object.entries(Object.groupBy(tasks,t=>t.suite)).map(([k,v])=>[k,v.length]));
write("manifest.json",{version:1,synthetic:true,publicValidationNotHeldOut:true,tasks:tasks.length,ledgerRows:Object.values(fixtures).reduce((n,f)=>n+f.rows.length,0),suites,datasetHash:digest(tasks),fixtureHash:digest(fixtures)});
for(const f of Object.values(fixtures)){
 const csv=["id,date,description,amount_minor,currency,category,status,kind,account",...f.rows.map(r=>[r.id,r.date,r.description,r.minor,r.currency,r.category,r.status,r.kind,r.account].map(v=>'"'+String(v).replaceAll('"','""')+'"').join(","))].join("\n")+"\n";
 writeFileSync(resolve(output,f.id+".csv"),csv);
}
console.log("Exported "+tasks.length+" synthetic tasks to "+output);
