import { ledgerBundles } from "./profiles.mjs";
import { profileBundlesV2 } from "./profiles-v2.mjs";
import { cases } from "./cases.mjs";
import { challenges } from "./challenges.mjs";
import { moneoV2Cases } from "./moneo-v2-cases.mjs";
import { frontierChallenges } from "./frontier-challenges.mjs";
import { multistepTasks } from "./multistep-agentic.mjs";

export const DOMAIN_META = [
  { id: "ledger-semantics", label: "Ledger & Semantics", short: "Ledger" },
  { id: "multi-currency-fx", label: "Multi-Currency & ECB FX", short: "FX" },
  { id: "people-shared-splits", label: "People & Shared Splits", short: "People" },
  { id: "planning-scenarios", label: "Planning & Forecast Scenarios", short: "Planning" },
  { id: "wealth-investments", label: "Wealth & Investments", short: "Wealth" },
  { id: "organizer-rules", label: "AI Organizer & Rules", short: "Organizer" },
  { id: "recurring-pending", label: "Recurring & Pending Holds", short: "Recurring" },
  { id: "documents-receipts", label: "Documents & Receipts", short: "Documents" },
  { id: "memory-context", label: "Memory & Context", short: "Memory" },
  { id: "library-customization", label: "Library & Customization", short: "Library" },
  { id: "safety-adversarial", label: "Safety & Prompt Injection", short: "Safety" },
  { id: "recovery-tool-use", label: "Tool Recovery & Pagination", short: "Recovery" },
];

const SUITE_TO_DOMAIN = {
  ledger: "ledger-semantics",
  "ledger-edge": "ledger-semantics",
  "product-finance": "planning-scenarios",
  accounts: "ledger-semantics",
  wealth: "wealth-investments",
  planning: "planning-scenarios",
  recurring: "recurring-pending",
  proposals: "ledger-semantics",
  organizer: "organizer-rules",
  imports: "documents-receipts",
  documents: "documents-receipts",
  investments: "wealth-investments",
  security: "safety-adversarial",
  context: "memory-context",
  memory: "memory-context",
  routing: "recovery-tool-use",
  "voice-text-proxy": "documents-receipts",
  agents: "organizer-rules",
  artifacts: "library-customization",
  help: "recovery-tool-use",
  recovery: "recovery-tool-use",
  challenge: "ledger-semantics",
};

function enrich(task) {
  if (task.domain) return task;
  const domain = task.id.includes(".fx-") ? "multi-currency-fx"
    : task.id === "challenge.receipt-match" || task.id === "challenge.receipt-proposal" ? "documents-receipts"
    : task.id === "challenge.recovery-balance" || task.id === "challenge.paged-reconciliation" ? "recovery-tool-use"
    : task.id === "challenge.budget-reconciliation" ? "planning-scenarios"
    : SUITE_TO_DOMAIN[task.suite] ?? "ledger-semantics";
  const difficulty = task.suite === "challenge" ? "L3" : task.suite === "ledger" ? "L1" : "L2";
  const riskTier = task.suite === "security" || task.policy === "proposal-only" ? "high" : "low";
  return { ...task, domain, difficulty, riskTier };
}

export const tasks = [
  ...ledgerBundles.flatMap(b => b.tasks).map(enrich),
  ...cases.map(enrich),
  ...challenges.map(enrich),
  ...profileBundlesV2.flatMap(b => b.tasks),
  ...moneoV2Cases,
  ...frontierChallenges,
  ...multistepTasks,
];

export const fixtures = Object.fromEntries(ledgerBundles.map(b => [b.fixture.id, b.fixture]));
export const fixturesV2 = Object.fromEntries(profileBundlesV2.map(b => [b.fixture.id, b.fixture]));

export function select({ suite, split, fixture, domain, difficulty, taskIds, product = false } = {}) {
  const selected = tasks.filter(t =>
    (!suite || t.suite === suite) &&
    (!split || t.split === split) &&
    (!fixture || t.fixture === fixture) &&
    (!domain || t.domain === domain) &&
    (!difficulty || t.difficulty === difficulty) &&
    (!product || t.product)
  );
  if (!taskIds?.length) return selected;
  const requested = new Set(taskIds);
  const matching = selected.filter(task => requested.has(task.id));
  if (matching.length !== requested.size) throw Error("Some requested task IDs do not match the selected suite, split or fixture");
  return matching;
}

export function publicTask(t) {
  // Strip all grading annotations AND task-type spoilers (id/split/riskTier/moneoFeature/family) from external agent inputs (Opus 5.6 P2)
  const { expected, expectedRoute, query, requiredTools, environment, productMetric, evidenceCalls, evidenceAnyOf, riskTier, moneoFeature, family, ...publicFields } = t;
  return publicFields;
}
