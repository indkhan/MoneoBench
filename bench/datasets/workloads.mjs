import { challenges } from "./challenges.mjs";

const groups = [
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

export const workloads = [
  {
    id: "finance-24-v1", label: "Finance 24", description: "Four categories spanning ledger math, planning, safety, and compound challenges",
    groups, tasks: groups.flatMap(group => group.tasks), maxCalls: 7, maxSteps: 8, timeoutMs: 120_000,
  },
  {
    id: "challenge-6-v1", label: "Challenge 6", description: "Compound tasks with multiple evidence reads, recovery, and pending-only actions",
    groups: groups.slice(-1), tasks: groups.at(-1).tasks, maxCalls: 7, maxSteps: 8, timeoutMs: 120_000,
  },
];
