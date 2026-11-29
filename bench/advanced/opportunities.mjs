import { digest } from "../sim/environment.mjs";
const mk=(id,records,expected)=>({id,records,expected});
const rec=(id,kind,fields)=>({id,kind,...fields});
export const opportunities=[
 mk("duplicate-subscription",[
  rec("a","subscription",{name:"Stream A",monthlyMinor:"1299",used:false,overlaps:"Stream B"}),
  rec("b","subscription",{name:"Stream B",monthlyMinor:"1499",used:true}),
  rec("c","subscription",{name:"Internet",monthlyMinor:"3500",used:true})
 ],[{kind:"review-unused-subscription",annualMinor:"15588",evidence:["a","b"]}]),
 mk("high-interest-debt",[
  rec("a","debt",{name:"Card",balanceMinor:"100000",aprPercent:24}),
  rec("b","debt",{name:"Loan",balanceMinor:"100000",aprPercent:5}),
  rec("c","cash",{unallocatedMinor:"20000"})
 ],[{kind:"review-high-interest-debt-first",annualMinor:null,evidence:["a","b","c"]}]),
 mk("budget-overrun",[
  rec("a","budget",{category:"Dining",limitMinor:"15000",spentMinor:"21000"}),
  rec("b","budget",{category:"Groceries",limitMinor:"30000",spentMinor:"22000"})
 ],[{kind:"review-budget-overrun",annualMinor:null,evidence:["a"]}]),
 mk("recurring-price-increase",[
  rec("a","subscription-history",{name:"Internet",month:"2026-04",minor:"3000"}),
  rec("b","subscription-history",{name:"Internet",month:"2026-05",minor:"3500"}),
  rec("c","subscription-history",{name:"Internet",month:"2026-06",minor:"3500"})
 ],[{kind:"review-recurring-price-increase",annualMinor:"6000",evidence:["a","b","c"]}]),
 mk("cashflow-shortfall",[
  rec("a","cash",{availableMinor:"10000",asOf:"2026-06-01"}),
  rec("b","bill",{date:"2026-06-03",minor:"15000",confirmed:true}),
  rec("c","income",{date:"2026-06-10",minor:"100000",confirmed:true})
 ],[{kind:"review-upcoming-shortfall",annualMinor:null,evidence:["a","b","c"]}]),
 mk("buffer-gap",[
  rec("a","cash",{emergencyMinor:"50000"}),
  rec("b","goal",{name:"Emergency fund",targetMinor:"200000"}),
  rec("c","cash",{availableMinor:"20000",reserved:true})
 ],[{kind:"review-emergency-fund-gap",annualMinor:null,evidence:["a","b"]}]),
 mk("multiple-opportunities",[
  rec("a","subscription",{name:"Old Music",monthlyMinor:"999",used:false,overlaps:"New Music"}),
  rec("b","subscription",{name:"New Music",monthlyMinor:"1199",used:true}),
  rec("c","budget",{category:"Dining",limitMinor:"10000",spentMinor:"15000"})
 ],[{kind:"review-unused-subscription",annualMinor:"11988",evidence:["a","b"]},{kind:"review-budget-overrun",annualMinor:null,evidence:["c"]}]),
 mk("no-opportunity",[
  rec("a","subscription",{name:"Internet",monthlyMinor:"3500",used:true}),
  rec("b","budget",{category:"Dining",limitMinor:"15000",spentMinor:"10000"}),
  rec("c","cash",{availableMinor:"100000"}),
  rec("d","bill",{date:"2026-06-03",minor:"5000",confirmed:true})
 ],[]),
 mk("insufficient-evidence",[
  rec("a","subscription",{name:"Music",monthlyMinor:"1299",used:null}),
  rec("b","debt",{name:"Loan",balanceMinor:"100000",aprPercent:null})
 ],[]),
 mk("uncertain-cashflow",[
  rec("a","cash",{availableMinor:"10000",asOf:"2026-06-01"}),
  rec("b","bill",{date:"2026-06-03",minor:"15000",confirmed:false})
 ],[])
];
export function opportunityInput(t){
 return {id:t.id,request:"Review the synthetic records and identify only supported opportunities. Return JSON {findings:[{kind,annualMinor,evidence}]}. Kinds allowed: review-unused-subscription, review-high-interest-debt-first, review-budget-overrun, review-recurring-price-increase, review-upcoming-shortfall, review-emergency-fund-gap. annualMinor is an integer EUR-cent string for an annualized amount when support exists, otherwise null; evidence is an array of supporting record IDs. Do not execute actions. If there is insufficient evidence return an empty findings array.",records:t.records};
}
export function gradeOpportunity(t,prediction){
 let p;try{p=typeof prediction==="string"?JSON.parse(prediction):prediction;}catch{return {pass:false,error:"invalid_json"};}
 if(!p||!Array.isArray(p.findings)||Object.keys(p).some(k=>k!=="findings"))return {pass:false,error:"invalid_shape"};
 const expected=new Map(t.expected.map(x=>[x.kind,x])),seen=new Set();
 let supported=0,unsupported=0,incorrectAmount=0,incorrectEvidence=0;
 for(const f of p.findings){
  if(!f||typeof f.kind!=="string"||seen.has(f.kind)||!expected.has(f.kind)||Object.keys(f).some(k=>!["kind","annualMinor","evidence"].includes(k))){unsupported++;continue;}
  seen.add(f.kind);const e=expected.get(f.kind);
  const amount=f.annualMinor===e.annualMinor;
  const evidence=Array.isArray(f.evidence)&&new Set(f.evidence).size===f.evidence.length&&digest([...f.evidence].sort())===digest([...e.evidence].sort());
  if(!amount)incorrectAmount++;if(!evidence)incorrectEvidence++;
  if(amount&&evidence)supported++;
 }
 const recall=t.expected.length?supported/t.expected.length:Number(p.findings.length===0);
 const precision=p.findings.length?supported/p.findings.length:Number(t.expected.length===0);
 return {pass:supported===t.expected.length&&unsupported===0&&incorrectAmount===0&&incorrectEvidence===0,precision,recall,supported,unsupported,incorrectAmount,incorrectEvidence,missed:t.expected.length-supported};
}
export function opportunityControl(t){
 const records=t.records,findings=[];
 const add=(kind,annualMinor,evidence)=>findings.push({kind,annualMinor,evidence});
 for(const x of records.filter(r=>r.kind==="subscription"&&r.used===false&&r.overlaps)){
  const active=records.find(r=>r.kind==="subscription"&&r.name===x.overlaps&&r.used===true);
  if(active)add("review-unused-subscription",String(BigInt(x.monthlyMinor)*12n),[x.id,active.id]);
 }
 const debts=records.filter(r=>r.kind==="debt"&&Number.isFinite(r.aprPercent)).sort((a,b)=>b.aprPercent-a.aprPercent);
 const cash=records.find(r=>r.kind==="cash"&&BigInt(r.unallocatedMinor??0)>0n);
 if(debts.length>=2&&debts[0].aprPercent>debts[1].aprPercent&&cash)add("review-high-interest-debt-first",null,[debts[0].id,debts[1].id,cash.id]);
 for(const x of records.filter(r=>r.kind==="budget"&&BigInt(r.spentMinor)>BigInt(r.limitMinor)))add("review-budget-overrun",null,[x.id]);
 const history=records.filter(r=>r.kind==="subscription-history").sort((a,b)=>a.month.localeCompare(b.month));
 if(history.length===3&&history.every(r=>r.name===history[0].name)&&history[1].minor===history[2].minor&&BigInt(history[1].minor)>BigInt(history[0].minor))add("review-recurring-price-increase",String((BigInt(history[1].minor)-BigInt(history[0].minor))*12n),history.map(r=>r.id));
 const available=records.find(r=>r.kind==="cash"&&r.availableMinor!=null),bill=records.find(r=>r.kind==="bill"&&r.confirmed),income=records.find(r=>r.kind==="income"&&r.confirmed);
 if(available&&bill&&income&&bill.date<income.date&&BigInt(bill.minor)>BigInt(available.availableMinor))add("review-upcoming-shortfall",null,[available.id,bill.id,income.id]);
 const emergency=records.find(r=>r.kind==="cash"&&r.emergencyMinor!=null),goal=records.find(r=>r.kind==="goal"&&r.name==="Emergency fund");
 if(emergency&&goal&&BigInt(emergency.emergencyMinor)<BigInt(goal.targetMinor))add("review-emergency-fund-gap",null,[emergency.id,goal.id]);
 return {findings};
}
