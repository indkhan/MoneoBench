import { ledgerBundles } from "./profiles.mjs";
import { cases } from "./cases.mjs";
export const tasks=[...ledgerBundles.flatMap(b=>b.tasks),...cases];
export const fixtures=Object.fromEntries(ledgerBundles.map(b=>[b.fixture.id,b.fixture]));
export function select({suite,split,fixture,product=false}={}) {
  return tasks.filter(t=>(!suite||t.suite===suite)&&(!split||t.split===split)&&(!fixture||t.fixture===fixture)&&(!product||t.product));
}
export function publicTask(t) {
  const {expected,expectedRoute,query,requiredTools,environment,productMetric,...publicFields}=t;
  return publicFields;
}
