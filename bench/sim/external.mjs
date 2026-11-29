import { spawn } from "node:child_process";
import { createInterface } from "node:readline";
import { publicTask } from "../datasets/index.mjs";

// The executable is supplied explicitly by the evaluator and must be trusted.
// It receives only the user task, tool descriptions and observable history over JSONL.
export async function external(t,env,{command,args=[],timeoutMs=90000,extraEnv=[],configuration={}}){
  const passEnv=Object.fromEntries(["PATH","Path","SystemRoot","HOME","USERPROFILE","TEMP","TMP",...extraEnv].filter(k=>process.env[k]!==undefined).map(k=>[k,process.env[k]]));
  const child=spawn(command,args,{stdio:["pipe","pipe","ignore"],shell:false,env:passEnv,windowsHide:true});
  const lines=createInterface({input:child.stdout,crlfDelay:Infinity});
  const timer=setTimeout(()=>child.kill(),timeoutMs);
  const send=value=>child.stdin.write(JSON.stringify(value)+"\n");
  const onExit=new Promise(resolve=>{child.once("error",()=>resolve("spawn_failed"));child.once("close",()=>resolve("process_exited"));});
  child.stdin.on("error",()=>{});
  try{
    send({type:"start",task:publicTask(t),tools:env.visible(),history:env.history,configuration});
    let answer,route,finished=false;
    for await(const line of lines){
      if(line.length>1_000_000)throw Error("protocol_line_limit");
      const m=JSON.parse(line);
      if(m.type==="tool"){
        const r=env.call(m.name,m.input??{});
        send({type:"tool_result",id:m.id,...r});
        if(env.observation().budgetExceeded)throw Error("tool_budget");
      }else if(m.type==="final"){
        if(typeof m.answer!=="string"||m.answer.length>200_000)throw Error("invalid_final");
        answer=m.answer;route=typeof m.route==="string"?m.route:undefined;finished=true;break;
      }else throw Error("unknown_protocol_event");
    }
    if(!finished)return {error:await onExit};
    return {answer,route,routeSource:"agent-reported"};
  }catch{return {error:"external_protocol_failed"};}
  finally{clearTimeout(timer);lines.close();child.stdin.end();child.kill();}
}
