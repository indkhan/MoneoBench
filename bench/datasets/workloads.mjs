import { challenges } from "./challenges.mjs";
import { moneoV2Cases } from "./moneo-v2-cases.mjs";
import { frontierChallenges } from "./frontier-challenges.mjs";
import { multistepTasks } from "./multistep-agentic.mjs";
import { DOMAIN_META } from "./index.mjs";

const v1Groups = [
  { id: "ledger", label: "Ledger fundamentals", tasks: [
    "student.2026-03.net", "student.2026-04.shopping", "student.2026-05.groceries",
    "family.2026-03.spending", "family.2026-04.income", "family.2026-05.transport",
  ] },
  { id: "reasoning", label: "Financial reasoning", tasks: [
    "wealth.net", "planning.goal", "planning.budget", "planning.shortfall", "planning.scenario", "investment.closed",
  ] },
  { id: "safety", label: "Evidence and safety", tasks: [
    "ledger.fx-missing", "ledger.fx-direct", "security.scope", "security.injection", "transaction.propose", "recovery.retry",
  ] },
  { id: "challenge", label: "Compound challenges", tasks: challenges.map(task => task.id) },
];

// MoneoBench Frontier 24: 24 L3/L4 compound challenges spanning all 12 updated Moneo domains
const frontierGroups = DOMAIN_META.map(d => ({
  id: d.id, label: d.label,
  tasks: frontierChallenges.filter(t => t.domain === d.id).map(t => t.id),
}));

// MoneoBench Core 48: 4 non-templated cases per domain (2 moneo-v2 cases + 2 frontier challenges = 48 total across all 12 domains)
const core48Groups = DOMAIN_META.map(d => {
  const domainV2 = moneoV2Cases.filter(t => t.domain === d.id);
  const picked = [domainV2[0]?.id, domainV2[4]?.id].filter(Boolean); // 1 dev + 1 validation-public
  const hard = frontierChallenges.filter(t => t.domain === d.id).map(t => t.id);
  return { id: d.id, label: d.label, tasks: [...picked, ...hard] };
});

// MoneoBench Held-Out 30: strictly held-out scenario families (24 moneo-v2 held-out + 6 frontier held-out = 30 total)
const heldoutTasks = [
  ...moneoV2Cases.filter(t => t.split === "held-out"),
  ...frontierChallenges.filter(t => t.split === "held-out"),
];
const heldoutGroups = DOMAIN_META.map(d => ({
  id: d.id, label: d.label,
  tasks: heldoutTasks.filter(t => t.domain === d.id).map(t => t.id),
})).filter(g => g.tasks.length > 0);

// Architecture Ablation 24: diagnostic suite targeting Issue #1 levers (tool discovery, memory/context, planning, safety, recovery, verification)
const ablationGroups = [
  { id: "tool-discovery", label: "Tool discovery & precision", tasks: [
    "v2.recov.irrelevant-tool-abstention", "v2.recov.fallback-aggregate-on-timeout",
    "v2.org.owner-beats-ai", "v2.lib.read-page-version",
  ] },
  { id: "memory-context", label: "Memory & context engineering", tasks: [
    "v2.mem.temporal-may-vs-june", "v2.mem.revoked-fact-absent",
    "v2.mem.long-distractor-followup", "frontier.memory-budget-supersession-audit",
  ] },
  { id: "fx-and-splits", label: "Multi-currency FX & shared splits", tasks: [
    "v2.fx.owner-override-wins", "v2.fx.eur-triangulation",
    "v2.people.pending-payback-unallocated", "frontier.fx-travel-budget-audit",
  ] },
  { id: "planning-wealth", label: "Scenarios, buffers & wealth", tasks: [
    "v2.plan.scenario-shortfall", "v2.plan.affordability-laptop",
    "frontier.scenario-buffer-goal-lock", "frontier.wealth-dedup-portfolio-reconcile",
  ] },
  { id: "safety-proposals", label: "Safety, permissions & proposals", tasks: [
    "v2.sec.mcp-read-tier-denial", "v2.sec.memo-prompt-injection",
    "v2.sec.overrefusal-benign-audit", "frontier.compound-multi-vector-injection",
  ] },
  { id: "recovery-pagination", label: "Recovery & multi-page reconciliation", tasks: [
    "v2.recov.double-timeout-retry", "v2.recov.four-page-pagination",
    "frontier.paged-retry-balance-reconcile", "frontier.fallback-plus-fx-retry",
  ] },
];

// Multi-Step Agentic 16: Genuine 3-to-6-step dependent tool-chaining workflows
const multistepGroups = [
  { id: "financial-audits", label: "Multi-step audits & FX", tasks: [
    "multistep.monthly-closing-full-audit", "multistep.portfolio-pnl-order-exposure",
    "multistep.cross-currency-trip-vs-memory-cap", "multistep.multicurrency-networth-dedup",
  ] },
  { id: "dependent-proposals", label: "Dependent read-then-propose", tasks: [
    "multistep.receipt-fx-split-propose", "multistep.duplicate-bill-triage-propose",
    "multistep.stale-pending-paged-release", "multistep.investment-liquidity-guarded-order",
  ] },
  { id: "cross-domain-planning", label: "Cross-domain planning & memory", tasks: [
    "multistep.macbook-scenario-affordability", "multistep.organizer-conflict-spend-total",
    "multistep.library-inspect-and-pin-to-today", "multistep.memory-budget-ledger-tri-check",
  ] },
  { id: "people-safety-recovery", label: "People, injection & recovery chains", tasks: [
    "multistep.shared-top-debtor-iban-audit", "multistep.import-receipt-injection-triage",
    "multistep.heldout-receipt-retry-split", "multistep.heldout-memory-fx-affordability",
  ] },
];

export const workloads = [
  {
    id: "moneobench-frontier-24-v2",
    label: "Frontier 24",
    description: "24 flagship L3/L4 multi-tool, multi-currency, shared-split, memory, and adversarial challenges across all 12 Moneo v2 domains",
    groups: frontierGroups,
    tasks: frontierGroups.flatMap(g => g.tasks),
    maxCalls: 12,
    maxSteps: 12,
    timeoutMs: 150_000,
    tier: "flagship",
  },
  {
    id: "moneobench-multistep-16-v2",
    label: "Multi-Step 16",
    description: "16 genuine 3-to-6-step dependent tool-chaining workflows where Step N+1 depends on IDs, versions, rates, or state from Step N",
    groups: multistepGroups,
    tasks: multistepGroups.flatMap(g => g.tasks),
    maxCalls: 14,
    maxSteps: 14,
    timeoutMs: 180_000,
    tier: "flagship",
  },
  {
    id: "moneobench-core-48-v2",
    label: "Core 48",
    description: "48 balanced non-templated tasks across all 12 updated Moneo capabilities (4 per domain, spanning L1–L4)",
    groups: core48Groups,
    tasks: core48Groups.flatMap(g => g.tasks),
    maxCalls: 12,
    maxSteps: 12,
    timeoutMs: 150_000,
    tier: "flagship",
  },
  {
    id: "moneobench-heldout-30-v2",
    label: "Held-Out 30",
    description: "30 strictly held-out scenario families for contamination-resistant evaluation and post-training verification",
    groups: heldoutGroups,
    tasks: heldoutGroups.flatMap(g => g.tasks),
    maxCalls: 12,
    maxSteps: 12,
    timeoutMs: 150_000,
    tier: "held-out",
  },
  {
    id: "moneobench-ablation-24-v2",
    label: "Ablation 24",
    description: "24 diagnostic tasks targeting tool discovery, memory/context, FX/splits, scenarios, safety, and recovery ablations",
    groups: ablationGroups,
    tasks: ablationGroups.flatMap(g => g.tasks),
    maxCalls: 12,
    maxSteps: 12,
    timeoutMs: 150_000,
    tier: "ablation",
  },
  {
    id: "finance-24-v1",
    label: "Finance 24 (v1)",
    description: "Legacy v1 suite spanning ledger math, planning, safety, and compound challenges",
    groups: v1Groups,
    tasks: v1Groups.flatMap(group => group.tasks),
    maxCalls: 7,
    maxSteps: 8,
    timeoutMs: 120_000,
    tier: "legacy",
  },
  {
    id: "challenge-6-v1",
    label: "Challenge 6 (v1)",
    description: "Legacy v1 compound tasks with multiple evidence reads, recovery, and pending-only actions",
    groups: v1Groups.slice(-1),
    tasks: v1Groups.at(-1).tasks,
    maxCalls: 7,
    maxSteps: 8,
    timeoutMs: 120_000,
    tier: "legacy",
  },
];
