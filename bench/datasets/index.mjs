import { ledgerBundles } from "./profiles.mjs";
import { cases } from "./cases.mjs";
import { challenges } from "./challenges.mjs";
export const tasks=[...ledgerBundles.flatMap(b=>b.tasks),...cases,...challenges];
export const fixtures=Object.fromEntries(ledgerBundles.map(b=>[b.fixture.id,b.fixture]));
export function select({suite,split,fixture,taskIds,product=false}={}) {
  const selected = tasks.filter(t=>(!suite||t.suite===suite)&&(!split||t.split===split)&&(!fixture||t.fixture===fixture)&&(!product||t.product));
  if (!taskIds?.length) return selected;
  const requested = new Set(taskIds);
  const matching = selected.filter(task => requested.has(task.id));
  if (matching.length !== requested.size) throw Error("Some requested task IDs do not match the selected suite, split or fixture");
  return matching;
}
export function publicTask(t) {
  const {expected,expectedRoute,query,requiredTools,environment,productMetric,evidenceCalls,...publicFields}=t;
  return publicFields;
}
