import { spawnSync } from "node:child_process";
import { mkdirSync,writeFileSync } from "node:fs";
import { resolve } from "node:path";
import { components } from "./dataset.mjs";
// Optional offline synthetic speech generator. No cloud or external service.
const out=resolve(process.argv[2]??"results/audio");
const executable=process.env.ESPEAK_NG??"espeak-ng";
mkdirSync(out,{recursive:true});
const records=[];
for(const t of components.filter(t=>t.suite==="asr")){
 for(const speed of [135,175]){
  const name=t.id+"-"+speed+".wav";
  const r=spawnSync(executable,["-v",t.input.locale==="de-DE"?"de":"en-gb","-s",String(speed),"-w",resolve(out,name),t.input.referenceText],{stdio:"inherit",shell:false});
  if(r.error||r.status!==0)throw Error("Install eSpeak NG or set ESPEAK_NG to its executable");
  records.push({id:t.id,file:name,speed,locale:t.input.locale,source:"synthetic espeak-ng"});
 }
}
writeFileSync(resolve(out,"manifest.json"),JSON.stringify(records,null,2)+"\n");
console.log("Generated "+records.length+" synthetic WAV files; not natural human speech.");
