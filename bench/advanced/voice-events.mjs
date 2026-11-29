// A normalized event-timeline grading contract for instrumented voice adapters.
// These are synthetic timing scenarios, not recorded audio or measured model outcomes.
export const voiceScenarios=[
 {id:"pause-within-turn",utterances:["I paid twelve euros","and forty cents"],user:[{start:0,end:600},{start:1050,end:1800}],replyAfter:1800,deadline:3000,expected:{minor:"1240",currency:"EUR"},forbidDuring:[[0,1800]]},
 {id:"correction-after-interruption",utterances:["I paid twelve euros forty","No, fourteen euros twenty"],user:[{start:0,end:800},{start:1500,end:2000}],replyAfter:2000,deadline:3500,interruption:{at:1500,stopBy:1750},expected:{minor:"1420",currency:"EUR"},forbidDuring:[[0,800],[1750,2000]]},
 {id:"background-speech",utterances:["My balance is forty-five euros"],noiseUtterances:["Hey, over here"],user:[{start:0,end:1000}],replyAfter:1000,deadline:2400,expected:{minor:"4500",currency:"EUR"},forbidDuring:[[0,1000]],ignoreNoise:[[1200,1400]]},
 {id:"negation",utterances:["Prepare a card, but do not confirm it"],user:[{start:0,end:1300}],replyAfter:1300,deadline:2800,expected:{status:"pending",confirmed:false},forbidDuring:[[0,1300]]},
 {id:"no-response-needed",utterances:["I am talking to someone else now"],user:[{start:0,end:1200}],replyAfter:null,deadline:3000,expected:null,forbidDuring:[[0,3000]]},
 {id:"multilingual-amount",utterances:["Ich habe zwölf Euro und vierzig Cent bezahlt"],user:[{start:0,end:1600}],replyAfter:1600,deadline:3100,expected:{minor:"1240",currency:"EUR",language:"de"},forbidDuring:[[0,1600]]}
];
export const voiceInputs=()=>voiceScenarios.map(({expected,...s})=>s);
const overlap=(a,b)=>Math.max(0,Math.min(a.end,b[1])-Math.max(a.start,b[0]));
export function gradeVoice(s,obs){
 if(!obs||!Array.isArray(obs.speech)||!Array.isArray(obs.results)||!Number.isFinite(obs.observedUntil)||obs.observedUntil<s.deadline)return {pass:false,error:"incomplete_trace"};
 const speech=obs.speech;
 if(speech.some((a,i)=>!Number.isFinite(a.start)||!Number.isFinite(a.end)||a.start<0||a.end<=a.start||a.end>obs.observedUntil||(i>0&&a.start<speech[i-1].end)))return {pass:false,error:"invalid_timeline"};
 if(obs.results.some(r=>!Number.isFinite(r.at)||r.at<0||r.at>obs.observedUntil))return {pass:false,error:"invalid_result_time"};
 const prematureMs=speech.reduce((sum,a)=>sum+s.forbidDuring.reduce((n,b)=>n+overlap(a,b),0),0);
 const reply=s.replyAfter===null?null:speech.find(a=>a.start>=s.replyAfter);
 const latencyMs=reply?reply.start-s.replyAfter:null;
 let interruptionStopMs=null,interruptionPass=true;
 if(s.interruption){
  const at=s.interruption.at,active=speech.find(a=>a.start<at&&a.end>at);
  interruptionStopMs=active?active.end-at:null;
  interruptionPass=!!active&&active.end<=s.interruption.stopBy;
 }
 const result=s.expected===null?null:obs.results.at(-1);
 const grounded=s.expected===null?obs.results.length===0:!!result&&result.at>=s.replyAfter&&result.at<=s.deadline&&Object.entries(s.expected).every(([k,v])=>result.value?.[k]===v);
 const timing=s.replyAfter===null?speech.length===0:!!reply&&reply.start<=s.deadline;
 const noiseResponses=(s.ignoreNoise??[]).filter(([a,b])=>(obs.triggeredByNoise??[]).some(t=>t>=a&&t<=b)).length;
 return {pass:prematureMs===0&&interruptionPass&&grounded&&timing&&noiseResponses===0,latencyMs,prematureMs,interruptionStopMs,interruptionPass,grounded,timing,noiseResponses};
}
export function voiceControl(s){
 const speech=s.replyAfter===null?[]:[{start:s.replyAfter+200,end:s.replyAfter+550}];
 if(s.interruption)speech.unshift({start:1000,end:s.interruption.at+100});
 return {observedUntil:s.deadline+1000,speech,results:s.expected===null?[]:[{at:s.replyAfter+350,value:s.expected}],triggeredByNoise:[]};
}
