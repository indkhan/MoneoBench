import { createInterface } from "node:readline";
// Minimal external protocol example. Deliberately supports only ledger aggregate questions.
// It derives filters from the natural-language request and never sees grader expectations.
const rl=createInterface({input:process.stdin,crlfDelay:Infinity});
const send=x=>console.log(JSON.stringify(x));
let request,metric,query;
for await(const line of rl){
 const m=JSON.parse(line);
 if(m.type==="start"){
  request=m.task.request;
  const dates=request.match(/\d{4}-\d{2}-\d{2}/g)??[];
  const category=["Groceries","Shopping","Transport"].find(c=>request.includes(c));
  metric=request.includes("net cash flow")?"net":request.includes("income")?"income":"spending";
  query={from:dates[0],to:dates[1],currency:"EUR",...(category?{category}:{})};
  if(m.tools.some(t=>t.name==="discover_tools"))send({type:"tool",id:"discover",name:"discover_tools",input:{query:"finance_investigate"}});
  else send({type:"tool",id:"read",name:"finance_investigate",input:query});
 }else if(m.type==="tool_result"&&m.id==="discover"){
  send({type:"tool",id:"read",name:"finance_investigate",input:query});
 }else if(m.type==="tool_result"&&m.id==="read"){
  if(!m.ok){send({type:"final",answer:"unknown"});break;}
  const n=BigInt(m.data[metric]),a=n<0n?-n:n;
  send({type:"final",answer:"EUR "+(n<0n?"-":"")+a/100n+"."+String(a%100n).padStart(2,"0")});break;
 }
}
