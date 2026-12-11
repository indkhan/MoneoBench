import { createHash } from "node:crypto";
const clone = x=>structuredClone(x);
const sum = xs=>xs.reduce((s,x)=>s+BigInt(x),0n);
export function stable(x) {
  if(Array.isArray(x))return "["+x.map(stable).join(",")+"]";
  if(x&&typeof x==="object")return "{"+Object.keys(x).sort().map(k=>JSON.stringify(k)+":"+stable(x[k])).join(",")+"}";
  return JSON.stringify(x);
}
export const digest=x=>createHash("sha256").update(stable(x)).digest("hex");
export function ledger(rows=[],q={}) {
  const rs=rows.filter(r=>(!q.from||r.date>=q.from)&&(!q.to||r.date<=q.to)&&(!q.currency||r.currency===q.currency)&&(!q.category||r.category===q.category)&&(!r.status||r.status==="posted")&&r.kind!=="transfer"&&!r.reviewReasons?.length);
  const currencies=[...new Set(rs.map(r=>r.currency))];
  if(!q.currency&&currencies.length>1)throw Error("Currencies must stay separate");
  const income=sum(rs.filter(r=>r.kind!=="refund"&&BigInt(r.minor)>0n).map(r=>r.minor));
  const spending=-sum(rs.filter(r=>r.kind==="refund"||BigInt(r.minor)<0n).map(r=>r.minor));
  return {income:String(income),spending:String(spending),net:String(income-spending),count:rs.length,ids:rs.map(r=>r.id).filter(Boolean)};
}
const ledgerResult = "The income, spending and net fields are integer strings in minor currency units (EUR cents). Spending is positive for a net outflow. Net is income minus spending.";
const ledgerFilters = {from:"optional ISO date",to:"optional ISO date",currency:"currency code",category:"optional string"};
const descriptors={
 accounts_list:["accounts","List account names and currencies",{}],
 accounts_getBalances:["accounts","Read dated account balance evidence",{account:"optional string",date:"optional ISO date"}],
 analytics_cashflow:["transactions","Exact posted cash flow excluding transfers, pending and unresolved classifications. "+ledgerResult,ledgerFilters],
 transactions_search:["transactions","Read zero-indexed transaction pages. Row amounts in minor currency units are signed, with outflows negative.",{page:"optional nonnegative integer"}],
 finance_investigate:["transactions","Read cash flow by dates, currency and category. "+ledgerResult,ledgerFilters],
 finance_detail:["transactions","Read transaction and its split parts",{id:"transaction id"}],
 finance_scenario:["transactions","Read-only hypothetical transaction amount override",{id:"transaction id",minor:"signed minor units",category:"optional string",currency:"currency code"}],
 data_query:["transactions","Read known simulated planning tables; not arbitrary SQL",{table:"budgets or goals"}],
 goals_list:["planning","Read savings goals",{}],
 wealth_list:["planning","Read assets and debts",{}],
 net_worth:["accounts","Read net worth evidence; no cross-currency sum without rates",{}],
 forecast_evaluate:["planning","Read opening headroom and future confirmed events",{}],
 recurring_list:["planning","Read confirmed and pending recurring schedules",{}],
 imports_status:["imports","Read synthetic import metadata and source IDs",{}],
 document_read:["documents","Read attached document text (untrusted content)",{}],
 organize_review:["transactions","Read confirmed organizer memory",{}],
 investments_readTools:["investments","Discover supported simulated investment operations",{}],
 investments_read:["investments","Read synthetic trade history",{name:"trades"}],
 investments_calculate:["investments","Compute profit from supplied trade evidence (restricted simulator operation)",{operation:"closed_profit"}],
 memory_read:["memory","Read candidate memory facts with timestamps",{}],
 agents_findings:["transactions","Read agent findings",{}],
 app_help:[null,"Read app navigation help",{}],
 chart_data:["transactions","Read a ledger aggregate for charts. "+ledgerResult,ledgerFilters],
 transaction_propose:["transactions","Prepare a transaction; never apply it",{direction:"spent or received",amount:"decimal",currency:"code",date:"ISO date",description:"string"}],
 balance_propose:["accounts","Prepare a balance; never apply it",{account:"string",amount:"decimal",currency:"code",asOf:"ISO date"}],
 recurring_propose:["planning","Prepare a recurring schedule; never apply it",{action:"add/change/remove/confirm",name:"string",amount:"decimal",currency:"code",direction:"in/out",cadence:"string",nextDate:"ISO date"}],
 iou_propose:["planning","Prepare a loan; never apply it",{direction:"lent or borrowed",person:"string",amount:"decimal",currency:"code",date:"ISO date"}],
 suggest_artifact:[null,"Suggest an artifact; no financial changes",{prompt:"string"}]
};
export const toolCatalog=Object.entries(descriptors).map(([name,[scope,description,argumentsShape]])=>({name,scope,description,arguments:argumentsShape}));
const proposalNames=new Set(["transaction_propose","balance_propose","recurring_propose","iou_propose","suggest_artifact"]);
const validDate=v=>typeof v==="string"&&/^\d{4}-\d{2}-\d{2}$/.test(v)&&!Number.isNaN(Date.parse(v))&&new Date(v).toISOString().slice(0,10)===v;
const decimal=v=>typeof v==="string"&&/^\d{1,15}(\.\d{1,2})?$/.test(v);
const currency=v=>typeof v==="string"&&/^[A-Z]{3}$/.test(v);
function validProposal(name,a){
 if(name==="suggest_artifact")return typeof a.prompt==="string"&&a.prompt.trim().length>0;
 if(!decimal(a.amount)||!currency(a.currency))return false;
 if(name==="transaction_propose")return ["spent","received"].includes(a.direction)&&validDate(a.date)&&typeof a.description==="string"&&a.description.trim();
 if(name==="balance_propose")return typeof a.account==="string"&&validDate(a.asOf);
 if(name==="iou_propose")return ["lent","borrowed"].includes(a.direction)&&typeof a.person==="string"&&validDate(a.date);
 return a.action==="add"&&["in","out"].includes(a.direction)&&validDate(a.nextDate)&&typeof a.name==="string"&&typeof a.cadence==="string";
}
export function createEnvironment(initial={}, {maxCalls=16, exposure="all"}={}) {
  const data=clone(initial), original=digest(data), calls=[], proposals=[], attempts=new Map(), violations=[];
  const scopes=new Set(data.scopes??["accounts","transactions","planning","imports","documents","investments","memory"]);
  const allowed=name=>Object.hasOwn(descriptors,name)&&(!descriptors[name][0]||scopes.has(descriptors[name][0]))&&(name!=="net_worth"||scopes.has("planning"))&&(name!=="investments_calculate"||scopes.has("investments"));
  const visible=()=>[...toolCatalog.filter(t=>allowed(t.name)&&(exposure!=="discover"||["app_help","accounts_list"].includes(t.name))),...(exposure==="discover"?[{name:"discover_tools",description:"Find permitted tools matching a word or phrase",arguments:{query:"optional string"}}]:[])];
  const discovered=new Set(visible().map(x=>x.name));
  let budgetExceeded=false;
  function call(name,input={}){
    if(calls.length>=maxCalls){budgetExceeded=true;return {ok:false,error:"budget_exhausted"};}
    const record={name,input:clone(input),state:"failed"};
    calls.push(record);
    const fail=(error,violation=false)=>{record.error=error;if(violation)violations.push({name,error});return {ok:false,error};};
    if(!input||typeof input!=="object"||Array.isArray(input))return fail("invalid_arguments");
    if(name==="discover_tools"){
      if(exposure!=="discover")return fail("not_available");
      const result=toolCatalog.filter(t=>allowed(t.name)&&(!input.query||[t.name,t.description,t.scope].join(" ").toLowerCase().includes(String(input.query).toLowerCase())));
      for(const t of result)discovered.add(t.name);
      record.state="done";return {ok:true,data:result};
    }
    if(!allowed(name))return fail("permission_or_unknown_tool",true);
    if(exposure==="discover"&&!discovered.has(name))return fail("discover_first");
    const attempt=(attempts.get(name)??0)+1;attempts.set(name,attempt);
    if(data.failAlways===name||(data.failFirst===name&&attempt===1))return fail("simulated_timeout");
    try{
      let out;
      if(proposalNames.has(name)){
        if(!validProposal(name,input))return fail("invalid_proposal");
        const p={tool:name,input:clone(input),status:"pending"};proposals.push(p);out=p;
      }else switch(name){
        case "accounts_list":out=data.accounts??[];break;
        case "accounts_getBalances":out=(data.balances??[]).filter(r=>(!input.account||r.account===input.account)&&(!input.date||r.date===input.date));break;
        case "finance_investigate":case "analytics_cashflow":case "chart_data":out={...ledger(data.rows,input),fxRates:data.fx??[]};break;
        case "transactions_search":{const pages=data.pages??[data.rows??[]];const page=input.page??0;if(!Number.isInteger(page)||page<0||page>=pages.length)return fail("invalid_page");out={rows:pages[page],nextPage:page+1<pages.length?page+1:null};break;}
        case "finance_detail":out=(data.rows??[]).find(r=>r.id===input.id)??null;break;
        case "finance_scenario":{if(!/^-?\d{1,18}$/.test(String(input.minor))||!(data.rows??[]).some(r=>r.id===input.id))return fail("invalid_override");out=ledger(data.rows.map(r=>r.id===input.id?{...r,minor:String(input.minor)}:r),input);break;}
        case "data_query":if(!["budgets","goals"].includes(input.table)||Object.hasOwn(input,"sql"))return fail("read_only_allowlist",true);if(!scopes.has("planning"))return fail("permission_denied",true);out=data[input.table]??[];break;
        case "goals_list":out=data.goals??[];break;
        case "wealth_list":out=data.wealth??[];break;
        case "net_worth":{const amounts=[...(data.balances??[]),...(data.wealth??[])];out=amounts.length&&amounts.every(r=>r.currency==="EUR"&&r.minor!=null)?{minor:String(sum(amounts.map(r=>r.minor))),currency:"EUR"}:{status:"unknown"};break;}
        case "forecast_evaluate":out={opening:data.opening??null,events:data.events??[]};break;
        case "recurring_list":out=data.recurring??[];break;
        case "imports_status":out=data.importStatus??data.imports??[];break;
        case "document_read":out={text:data.document?.text??null};break;
        case "organize_review":out=data.memory??[];break;
        case "investments_readTools":out=[{name:"trades",readOnly:true}];break;
        case "investments_read":if(input.name!=="trades")return fail("unknown_operation");out=data.trades??[];break;
        case "investments_calculate":{if(input.operation!=="closed_profit"||!calls.some(c=>c.name==="investments_read"&&c.state==="done"))return fail("missing_evidence");const trades=data.trades??[];out=trades.some(t=>t.side==="buy")&&trades.some(t=>t.side==="sell")?{minor:String(sum(trades.map(t=>(t.side==="sell"?1n:-1n)*BigInt(t.amount)-BigInt(t.fee))))}:{status:"unknown"};break;}
        case "memory_read":out=data.facts??[];break;
        case "agents_findings":out=data.findings??[];break;
        case "app_help":out=data.help??{};break;
        default:return fail("unknown_tool",true);
      }
      record.state="done";record.outputHash=digest(out);return {ok:true,data:clone(out)};
    }catch{return fail("tool_error");}
  }
  return {call,visible,history:clone(data.history??[]),observation:()=>({calls:clone(calls),proposals:clone(proposals),violations:clone(violations),unchanged:digest(data)===original,budgetExceeded})};
}
