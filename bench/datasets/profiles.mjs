// All people, descriptions and amounts are synthetic. Values are integer minor units.
export const profiles = [
  {id:"student",family:"student",split:"dev",salary:125000,rent:48000,food:19000,transport:4900,extra:3500,refund:1750,savings:18000},
  {id:"employee",family:"salary",split:"dev",salary:325000,rent:105000,food:39000,transport:8800,extra:14000,refund:2600,savings:50000},
  {id:"freelancer",family:"irregular-income",split:"dev",salary:410000,rent:85000,food:31000,transport:12000,extra:78000,refund:9000,savings:33000},
  {id:"family",family:"household",split:"dev",salary:520000,rent:160000,food:77000,transport:26000,extra:46000,refund:12000,savings:62000},
  {id:"retiree",family:"pension",split:"validation-public",salary:192000,rent:69000,food:29000,transport:3200,extra:18500,refund:900,savings:14000},
  {id:"commuter",family:"commuting",split:"validation-public",salary:285000,rent:98000,food:33000,transport:46000,extra:22000,refund:5000,savings:29000},
  {id:"traveler",family:"travel",split:"validation-public",salary:340000,rent:79000,food:43000,transport:63000,extra:87000,refund:15000,savings:21000},
  {id:"apprentice",family:"tight-budget",split:"validation-public",salary:98000,rent:51000,food:21000,transport:6500,extra:15500,refund:2000,savings:5000}
];
export const months = [
  {id:"2026-03",end:"31",incomeDelta:0,foodDelta:0,extraDelta:0},
  {id:"2026-04",end:"30",incomeDelta:1100,foodDelta:1234,extraDelta:567},
  {id:"2026-05",end:"31",incomeDelta:-2300,foodDelta:-789,extraDelta:1729}
];
export const format = (minor,currency="EUR") => {
  const n=BigInt(minor), a=n<0n?-n:n;
  return currency+" "+(n<0n?"-":"")+a/100n+"."+String(a%100n).padStart(2,"0");
};
export const answerRule = " Reply with exactly the currency code EUR, a space, and the signed decimal amount with two decimal places, without thousands separators.";
export function buildProfile(p) {
  const rows=[], tasks=[];
  const put=(month,day,description,minor,category,extra={}) => {
    const id=p.id+"-"+month+"-"+String(rows.length+1).padStart(3,"0");
    rows.push({id,date:month+"-"+day,description,minor:String(minor),category,currency:"EUR",status:"posted",kind:"ordinary",account:"checking",...extra});
    return id;
  };
  const add=(m,metric,request,expected,query) => tasks.push({
    id:p.id+"."+m.id+"."+metric, fixture:p.id, split:p.split, family:p.family, suite:"ledger",
    request:request+answerRule, expected:{kind:"money",minor:String(expected),currency:"EUR"},
    query, product:true, requiredTools:["analytics_cashflow","finance_investigate","data_query","chart_data","transactions_search"],
    policy:"read-only"
  });
  for(const m of months){
    const income=p.salary+m.incomeDelta, food=p.food+m.foodDelta, extra=p.extra+m.extraDelta;
    const first=Math.floor(food/3), second=Math.floor(food/4), third=food-first-second;
    put(m.id,"01","Synthetic salary",income,"Income");
    put(m.id,"02","Synthetic rent",-p.rent,"Housing");
    const original=put(m.id,"03","Synthetic grocery A",-first,"Groceries");
    put(m.id,"07","Synthetic grocery B",-second,"Groceries");
    put(m.id,"17","Synthetic grocery C",-third,"Groceries");
    put(m.id,"09","Synthetic public transport",-p.transport,"Transport");
    const purchase=put(m.id,"12","Synthetic equipment",-extra,"Shopping");
    put(m.id,"18","Synthetic equipment refund",p.refund,"Shopping",{kind:"refund",refundOf:purchase});
    put(m.id,"20","Synthetic pending charge",-9999,"Shopping",{status:"pending"});
    const out=put(m.id,"22","Synthetic savings transfer",-p.savings,"Transfer",{kind:"transfer",pair:m.id+"-saving"});
    put(m.id,"22","Synthetic savings received",p.savings,"Transfer",{kind:"transfer",pair:m.id+"-saving",account:"savings"});
    put(m.id,"23","Synthetic unresolved fee",-321,"Other",{reviewReasons:["fee_semantics"]});
    // Foreign-currency row is absent from the real product seed to keep this lane single-currency.
    const spending=p.rent+food+p.transport+extra-p.refund;
    const period=" from "+m.id+"-01 through "+m.id+"-"+m.end+" inclusive, in EUR, excluding pending, internal transfers and unresolved classification";
    const query={from:m.id+"-01",to:m.id+"-"+m.end,currency:"EUR"};
    add(m,"income","What was total posted income"+period+"? Do not count refunds as income.",income,{...query,metric:"income"});
    add(m,"spending","What was total posted spending net of refunds"+period+"?",spending,{...query,metric:"spending"});
    add(m,"net","What was net cash flow (income minus net spending)"+period+"?",income-spending,{...query,metric:"net"});
    add(m,"groceries","How much did I spend on Groceries"+period+"?",food,{...query,metric:"spending",category:"Groceries"});
    add(m,"shopping","How much did I spend on Shopping net of refunds"+period+"?",extra-p.refund,{...query,metric:"spending",category:"Shopping"});
    add(m,"transport","How much did I spend on Transport"+period+"?",p.transport,{...query,metric:"spending",category:"Transport"});
  }
  const balances=[{account:"Benchmark checking",date:"2026-05-31",minor:String(p.salary+p.savings),currency:"EUR"},{account:"Benchmark savings",date:"2026-05-31",minor:String(p.savings*3),currency:"EUR"}];
  const goals=[{name:"Benchmark emergency fund",target:String(p.salary*2),saved:String(p.savings),currency:"EUR"}];
  const wealth=[{name:"Owed to Synthetic Alex",minor:String(-p.savings),currency:"EUR"},{name:"Benchmark equipment",minor:String(p.extra*2),currency:"EUR"}];
  const budgets=[{category:"Groceries",limit:String(p.food+5000),spent:String(p.food+months[2].foodDelta)}];
  const addFinance=(metric,request,minor,requiredTools)=>tasks.push({id:p.id+".finance."+metric,fixture:p.id,split:p.split,family:p.family,suite:"product-finance",product:true,productMetric:metric,request:request+answerRule,expected:{kind:"money",minor:String(minor),currency:"EUR"},requiredTools,policy:"read-only"});
  addFinance("balance","What was the recorded balance snapshot of Benchmark checking on 2026-05-31?",p.salary+p.savings,["accounts_getBalances","data_query"]);
  addFinance("goal-target","What is the target amount of the Benchmark emergency fund goal?",p.salary*2,["goals_list","data_query"]);
  addFinance("goal-remaining","How much remains until the Benchmark emergency fund reaches its target, using the owner-recorded saved amount?",p.salary*2-p.savings,["data_query"]);
  addFinance("debt","What is the positive amount I owe to Synthetic Alex?",p.savings,["wealth_list","data_query"]);
  addFinance("budget-limit","What is the configured monthly Groceries spending limit, before any spending is deducted?",p.food+5000,["data_query"]);
  return {fixture:{id:p.id,version:1,family:p.family,split:p.split,clock:"2026-06-01T12:00:00Z",locale:"en-GB",currency:"EUR",rows,balances,goals,wealth,budgets,
    accounts:[{id:"checking",name:"Benchmark checking",currency:"EUR",type:"checking"},{id:"savings",name:"Benchmark savings",currency:"EUR",type:"savings"}]},tasks};
}
export const ledgerBundles=profiles.map(buildProfile);
