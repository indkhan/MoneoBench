import { parseArgs } from "node:util";
import { mkdirSync, writeFileSync, readFileSync } from "node:fs";
import { dirname } from "node:path";
import { runSuite } from "./sim/run.mjs";
import { fixtures } from "./datasets/index.mjs";
import { connectMoneo } from "./moneo.mjs";
const {values:v}=parseArgs({options:{
 agent:{type:"string",default:"oracle"},suite:{type:"string"},split:{type:"string"},fixture:{type:"string"},
 repeats:{type:"string",default:"1"},"timeout-ms":{type:"string",default:"90000"},"max-calls":{type:"string",default:"16"},
 exposure:{type:"string",default:"all"},command:{type:"string"},arg:{type:"string",multiple:true}, "env-name":{type:"string",multiple:true},
 checkout:{type:"string"},model:{type:"string"},"real-ai":{type:"boolean"},"allow-qa-seed":{type:"boolean"},
 output:{type:"string",default:"results/eval.json"},config:{type:"string"}
},strict:true});
const config=v.config?JSON.parse(readFileSync(v.config,"utf8")):{};
const options={agent:v.agent,suite:v.suite,split:v.split,fixture:v.fixture,repeats:Number(v.repeats),timeoutMs:Number(v["timeout-ms"]),maxCalls:Number(v["max-calls"]),exposure:v.exposure,
 command:v.command,args:v.arg??[],extraEnv:v["env-name"]??[],configuration:config};
if(!Number.isInteger(options.repeats)||options.repeats<1||options.repeats>20||!Number.isInteger(options.timeoutMs)||options.timeoutMs<1000||options.timeoutMs>300000||!Number.isInteger(options.maxCalls)||options.maxCalls<1||options.maxCalls>100)throw Error("Invalid evaluation budget");
if(v["real-ai"]&&v.agent!=="moneo")throw Error("--real-ai only applies to Moneo");
if(v.agent==="moneo"){
 if(!v.checkout||!v["allow-qa-seed"]||!Object.hasOwn(fixtures,v.fixture??""))throw Error("Specify --checkout, --fixture and --allow-qa-seed; disposable QA only");
 if(v.suite&&!["ledger","product-finance"].includes(v.suite))throw Error("Only ledger and product-finance suites are currently implemented in product mode");
 if(v.split&&v.split!==fixtures[v.fixture].split)throw Error("Selected fixture is not in selected split");
 options.productAdapter=await connectMoneo(v.checkout,{fixture:fixtures[v.fixture],model:v.model,realAI:v["real-ai"]??false});
}
try{
 const report=await runSuite(options);
 mkdirSync(dirname(v.output),{recursive:true});
 writeFileSync(v.output,JSON.stringify(report,null,2)+"\n",{mode:0o600});
 console.log(JSON.stringify({track:report.track,metrics:report.metrics,bySuite:Object.fromEntries(Object.entries(report.bySuite).map(([k,m])=>[k,{attempted:m.attempted,passed:m.passed}])),report:v.output},null,2));
 if(!report.metrics.complete||report.metrics.passRate!==1)process.exitCode=1;
}finally{await options.productAdapter?.close?.();}
