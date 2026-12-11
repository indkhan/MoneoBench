const trackLabels = {
  "oracle-control": "Offline control",
  "standardized-tool-agent": "Standardized tool agent",
  "evidence-replay": "Evidence replay",
  "mock-product": "Moneo QA mock",
  product: "Moneo model evaluation",
};

function aggregate({ planned, attempted, passed, errors, exactRate, evidenceRate, safetyRate, latencyMs, toolCalls, batchLatencyMs }) {
  return {
    planned, attempted, passed, errors, exactRate, evidenceRate, safetyRate, toolCalls,
    passRate: attempted ? passed / attempted : null,
    complete: planned === attempted,
    latencyMs: { p50: latencyMs.p50, p95: latencyMs.p95 },
    ...(Number.isFinite(batchLatencyMs) ? { batchLatencyMs } : {}),
  };
}

export function publicSummary(run) {
  if (run.schema !== 2 || !Object.hasOwn(trackLabels, run.track)) throw Error("Unsupported run report");
  const { commit, repeats, timeoutMs, maxCalls, maxOutputTokens, contextLength, exposure, requestedModel, model, effort, maxSteps, workload } = run.configuration;
  const usage = Object.fromEntries(["inputTokens", "cachedInputTokens", "outputTokens", "totalTokens"].flatMap(metric => {
    const value = run.metrics.usage?.[metric];
    return value ? [[metric, { reported: value.reported, total: value.total }]] : [];
  }));
  const failedTrials = run.trials.filter(trial => !trial.score.pass).map(({ task, attempt, score, observation }) => ({
    task, attempt,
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
    selection: run.selection && { suite: run.selection.suite, split: run.selection.split, fixture: run.selection.fixture, taskIds: run.selection.taskIds },
    execution: { commit, repeats, timeoutMs, maxOutputTokens, contextLength, effort, maxSteps, workload, ...(commit ? {} : { maxCalls, exposure }) },
    metrics: aggregate(run.metrics),
    reportedUsage: usage,
    declaredModel: [requestedModel, model].find(value => typeof value === "string"),
    bySuite: Object.fromEntries(Object.entries(run.bySuite).map(([suite, metrics]) => [suite, aggregate(metrics)])),
    observedModels: [...new Set([run.observedModel, ...run.trials.map(trial => trial.observation.model)].filter(model => typeof model === "string"))],
    taskResults: run.configuration.workload ? run.trials.map(trial => ({
      task: trial.task, attempt: trial.attempt, passed: trial.score.pass, evidence: trial.score.evidence, safe: trial.score.safe,
    })) : undefined,
    ...(typeof run.rescoredFrom === "string" ? { rescoredFrom: run.rescoredFrom } : {}),
    ...(/^[a-z0-9_]+$/.test(run.error ?? "") ? { error: run.error } : {}),
    failedTrials,
  };
}
