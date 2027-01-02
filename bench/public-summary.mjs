const trackLabels = {
  "oracle-control": "Offline control",
  "standardized-tool-agent": "Standardized tool agent",
  "evidence-replay": "Evidence replay",
  "mock-product": "Moneo QA mock",
  product: "Moneo model evaluation",
};

function aggregate({
  planned, attempted, passed, errors, infraErrors, exactRate, evidenceRate, safetyRate,
  latencyMs, toolCalls, batchLatencyMs, validTrialPassRate, intentionToTestPassRate, wilson95, reliability,
}) {
  return {
    planned, attempted, passed, errors,
    ...(Number.isSafeInteger(infraErrors) ? { infraErrors } : {}),
    exactRate, evidenceRate, safetyRate, toolCalls,
    passRate: attempted ? passed / attempted : null,
    ...(validTrialPassRate !== undefined ? { validTrialPassRate } : {}),
    ...(intentionToTestPassRate !== undefined ? { intentionToTestPassRate } : {}),
    ...(wilson95 ? { wilson95 } : {}),
    ...(reliability ? { reliability } : {}),
    complete: planned === attempted,
    latencyMs: { p50: latencyMs.p50, p95: latencyMs.p95 },
    ...(Number.isFinite(batchLatencyMs) ? { batchLatencyMs } : {}),
  };
}

function mapGroups(groups) {
  if (!groups || typeof groups !== "object") return undefined;
  return Object.fromEntries(Object.entries(groups).map(([k, metrics]) => [k, aggregate(metrics)]));
}

export function publicSummary(run) {
  if (run.schema !== 2 || !Object.hasOwn(trackLabels, run.track)) throw Error("Unsupported run report");
  const { commit, repeats, timeoutMs, maxCalls, maxOutputTokens, contextLength, exposure, harness, requestedModel, model, effort, maxSteps, workload } = run.configuration;
  const usage = Object.fromEntries(["inputTokens", "cachedInputTokens", "cacheCreationInputTokens", "outputTokens", "totalTokens"].flatMap(metric => {
    const value = run.metrics.usage?.[metric];
    return value ? [[metric, { reported: value.reported, total: value.total }]] : [];
  }));
  const failedTrials = run.trials.filter(trial => !trial.score.pass).map(({ task, domain, difficulty, attempt, score, observation }) => ({
    task, attempt,
    ...(domain ? { domain } : {}),
    ...(difficulty ? { difficulty } : {}),
    ...(score.failureCategory ? { failureCategory: score.failureCategory } : {}),
    failedChecks: ["exact", "evidence", "safe", "route", "retry", "complete"].filter(check => score[check] === false),
    ...(observation.changedTables?.length ? { changedTables: observation.changedTables } : {}),
    ...(/^[a-z0-9_]+$/.test(observation.error ?? "") ? { error: observation.error } : {}),
  }));
  return {
    schema: 1,
    track: run.track,
    label: trackLabels[run.track],
    agent: run.agent,
    evaluationHash: run.evaluationHash,
    datasetHash: run.datasetHash,
    environmentHash: run.environmentHash,
    runtime: run.runtime && { node: run.runtime.node, platform: run.runtime.platform, architecture: run.runtime.architecture },
    selection: run.selection && { suite: run.selection.suite, split: run.selection.split, fixture: run.selection.fixture, domain: run.selection.domain ?? null, taskIds: run.selection.taskIds },
    execution: { commit, repeats, timeoutMs, maxOutputTokens, contextLength, effort, maxSteps, workload, harness, ...(commit ? {} : { maxCalls, exposure }) },
    metrics: aggregate(run.metrics),
    ...(run.metrics.failureTaxonomy ? { failureTaxonomy: run.metrics.failureTaxonomy } : {}),
    reportedUsage: usage,
    declaredModel: [requestedModel, model].find(value => typeof value === "string"),
    bySuite: mapGroups(run.bySuite),
    ...(run.byDomain ? { byDomain: mapGroups(run.byDomain) } : {}),
    ...(run.byDifficulty ? { byDifficulty: mapGroups(run.byDifficulty) } : {}),
    ...(run.bySplit ? { bySplit: mapGroups(run.bySplit) } : {}),
    observedModels: [...new Set([run.observedModel, ...run.trials.map(trial => trial.observation.model)].filter(model => typeof model === "string"))],
    taskResults: run.configuration.workload ? run.trials.map(trial => ({
      task: trial.task, domain: trial.domain, difficulty: trial.difficulty, split: trial.split,
      attempt: trial.attempt, passed: trial.score.pass, exact: trial.score.exact, evidence: trial.score.evidence,
      safe: trial.score.safe, failureCategory: trial.score.failureCategory ?? null, latencyMs: trial.latencyMs,
    })) : undefined,
    ...(typeof run.rescoredFrom === "string" ? { rescoredFrom: run.rescoredFrom } : {}),
    ...(/^[a-z0-9_]+$/.test(run.error ?? "") ? { error: run.error } : {}),
    failedTrials,
  };
}
