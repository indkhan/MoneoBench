const avg=xs=>xs.reduce((a,b)=>a+b,0)/xs.length;
const key=t=>t.task+"#"+t.attempt;
export function rng(seed=20261129){let x=seed>>>0;return ()=>{x=(Math.imul(1664525,x)+1013904223)>>>0;return x/4294967296;};}
export function clusterInterval(rows,{samples=2000,seed=20261129}={}){
 if(!Number.isInteger(samples)||samples<100||samples>100000)throw Error("Invalid sample count");
 const groups=Object.values(Object.groupBy(rows,r=>r.cluster));
 if(!groups.length)return null;
 const means=groups.map(g=>avg(g.map(r=>r.value)));
 const estimate=avg(means);
 if(groups.length<2)return {estimate,lower:null,upper:null,clusters:groups.length,reason:"Only one cluster; no between-cluster interval"};
 const random=rng(seed),boot=[];
 for(let i=0;i<samples;i++)boot.push(avg(means.map(()=>means[Math.floor(random()*means.length)])));
 boot.sort((a,b)=>a-b);
 return {estimate,lower:boot[Math.floor(.025*(samples-1))],upper:boot[Math.ceil(.975*(samples-1))],clusters:groups.length,samples,seed,
  method:"Equal-weight cluster percentile bootstrap; descriptive, not a population guarantee"};
}
export function analyzeReport(report,options={}){
 if(report.schema!==2||!report.metrics?.complete||!report.trials?.length)throw Error("Complete schema-2 report required");
 const trials=report.trials,rows=trials.map(t=>({cluster:t.fixture??t.task,value:Number(t.score.pass)}));
 const groups=Object.values(Object.groupBy(trials,t=>t.task));
 const failureCounts={};for(const t of trials)for(const k of ["exact","evidence","safe","route","retry","complete"])if(t.score[k]===false)failureCounts[k]=(failureCounts[k]??0)+1;
 return {track:report.track,microPassRate:avg(rows.map(r=>r.value)),fixtureMacro:clusterInterval(rows,options),
  observedAllPass:avg(groups.map(g=>Number(g.every(t=>t.score.pass)))),observedAnyPass:avg(groups.map(g=>Number(g.some(t=>t.score.pass)))),
  repeats:report.configuration.repeats,failuresByCheck:failureCounts,notes:["Repeated attempts are dependent within tasks; generated tasks share fixtures.","All/any-pass is observed at configured repeats, not a fitted pass@k probability.","Control intervals describe controls only."]};
}
export function pairedInterval(a,b,options={}){
 if(a.schema!==2||b.schema!==2||a.track!==b.track||a.datasetHash!==b.datasetHash||a.environmentHash!==b.environmentHash||!a.metrics?.complete||!b.metrics?.complete)throw Error("Incompatible reports");
 if(["repeats","timeoutMs","maxCalls"].some(k=>a.configuration[k]!==b.configuration[k]))throw Error("Execution budget mismatch");
 const left=new Map(a.trials.map(t=>[key(t),t]));
 if(left.size!==a.trials.length||new Set(b.trials.map(key)).size!==left.size||b.trials.length!==left.size)throw Error("Duplicate or missing trials");
 const rows=b.trials.map(t=>{const p=left.get(key(t));if(!p||p.fixture!==t.fixture)throw Error("Unpaired trial");return {cluster:t.fixture??t.task,value:Number(t.score.pass)-Number(p.score.pass)};});
 return {track:a.track,pairedTrials:rows.length,microDelta:avg(rows.map(r=>r.value)),fixtureMacroDelta:clusterInterval(rows,options)};
}
