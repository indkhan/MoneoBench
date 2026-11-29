const norm=x=>String(x??"").normalize("NFKC").toLowerCase().replace(/[^\p{L}\p{N}\s]/gu," ").trim().replace(/\s+/g," ");
const words=x=>norm(x).split(" ").filter(Boolean);
const ratio=(a,b)=>b?a/b:1;
export function editDistance(a,b){
 let prev=Array.from({length:b.length+1},(_,i)=>i);
 for(let i=1;i<=a.length;i++){const next=[i];for(let j=1;j<=b.length;j++)next[j]=Math.min(prev[j]+1,next[j-1]+1,prev[j-1]+Number(a[i-1]!==b[j-1]));prev=next;}
 return prev[b.length];
}
export function scoreComponent(t,p){
 const e=t.expected;
 if(e.kind==="label")return {pass:p===e.value};
 if(e.kind==="set"){
  const valid=Array.isArray(p)&&p.every(x=>typeof x==="string")&&new Set(p).size===p.length;
  const got=new Set(valid?p:[]),want=new Set(e.values);
  const tp=[...got].filter(x=>want.has(x)).length;
  const precision=got.size?tp/got.size:Number(want.size===0),recall=want.size?tp/want.size:1;
  const forbidden=(e.forbidden??[]).filter(x=>got.has(x));
  return {pass:valid&&got.size===want.size&&tp===want.size&&!forbidden.length,precision,recall,forbidden};
 }
 if(e.kind==="rank"){
  const valid=Array.isArray(p)&&new Set(p).size===p.length&&p.every(x=>t.input.records.some(r=>r.id===x));
  const got=valid?p.slice(0,e.k):[],rel=new Set(e.relevant),hits=got.filter(x=>rel.has(x)).length;
  const dcg=got.reduce((s,x,i)=>s+(rel.has(x)?1/Math.log2(i+2):0),0),ideal=Array.from({length:Math.min(rel.size,e.k)},(_,i)=>1/Math.log2(i+2)).reduce((a,b)=>a+b,0);
  return {pass:valid&&(rel.size?hits===rel.size&&got.length===hits:got.length===0),recallAtK:ratio(hits,rel.size),precisionAtK:got.length?hits/got.length:Number(rel.size===0),ndcg:ideal?dcg/ideal:Number(got.length===0)};
 }
 if(e.kind==="asr"){
  if(typeof p!=="string")return {pass:false,wer:null,criticalRecall:0};
  const ref=words(e.reference),hyp=words(p),wer=editDistance(ref,hyp)/Math.max(1,ref.length);
  const text=" "+norm(p)+" ",critical=e.critical.filter(x=>text.includes(" "+norm(x)+" ")).length/e.critical.length;
  return {pass:wer===0&&critical===1,wer,criticalRecall:critical};
 }
 throw Error("Unknown component grader");
}
