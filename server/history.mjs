import { contextCompatibility, testIdentities } from "./compare.mjs";
export const HISTORY_NOTICE =
  "Retained history only, in this captured command/configuration scope. Environment values are not recorded. Missing retained failures do not prove long-term reliability. Unknown/dirty or changed revisions are not evidence of cross-run flakiness.";
export function revisionCohort(context) {
  if (
    context?.verified &&
    context.commit &&
    context.dirty === false &&
    context.endCommit === context.commit &&
    context.endDirty === false &&
    context.endFingerprint === context.fingerprint
  )
    return {
      key: context.commit,
      label: `Revision ${context.commit.slice(0, 8)}`,
      known: true,
    };
  return {
    key: "unknown",
    label: "Unknown, dirty, changed or unverified revisions",
    known: false,
  };
}
export function testHistory(current, testId, runs) {
  const target = current.tests.find((t) => t.id === testId),
    empty = {
      reason: null,
      notice: HISTORY_NOTICE,
      cohorts: [],
      executions: [],
      excluded: [],
      currentStatus: target?.status ?? "unavailable",
    };
  if (!target)
    return { ...empty, reason: "The selected test is no longer retained." };
  const identity = [...testIdentities(current.tests).result].find(
    ([, t]) => t.id === testId,
  )?.[0];
  if (!identity)
    return {
      ...empty,
      reason:
        "Ambiguous duplicate test identity; history cannot safely merge these tests.",
    };
  if (!current.context?.fingerprint)
    return {
      ...empty,
      reason: "Command/configuration context was not captured for this run.",
    };
  if (
    current.context.verified &&
    current.context.endFingerprint !== current.context.fingerprint
  )
    return {
      ...empty,
      reason:
        "Configuration changed during the selected execution; history is unavailable.",
    };
  const cohorts = new Map(),
    executions = [],
    excluded = [];
  for (const run of [...new Map(runs.map((r) => [r.id, r])).values()].filter(
    (r) => r.id === current.id || r.startedAt <= current.startedAt,
  )) {
    let reason =
        run.context?.verified &&
        run.context.endFingerprint !== run.context.fingerprint
          ? "Configuration changed during execution."
          : contextCompatibility(current, run),
      match;
    if (!reason) {
      const ids = testIdentities(run.tests);
      match = ids.result.get(identity);
      if (!match)
        reason = ids.ambiguous.some(
          (t) =>
            t.file === target.file &&
            t.project === target.project &&
            JSON.stringify(t.titlePath) === JSON.stringify(target.titlePath),
        )
          ? "Ambiguous duplicate identity."
          : "Test not present in this selection.";
    }
    if (
      !reason &&
      (!run.endedAt ||
        !run.totalComplete ||
        run.signal ||
        ["interrupted", "cancelled"].includes(run.status))
    )
      reason = "Incomplete, active or interrupted execution.";
    if (!reason && !["passed", "failed"].includes(match.status))
      reason = "Skipped, todo, cancelled or unexecuted test.";
    if (reason) {
      excluded.push({ runId: run.id, reason });
      continue;
    }
    const revision = revisionCohort(run.context),
      kind =
        match.status === "failed"
          ? "failed"
          : match.retry > 0
            ? "retryPass"
            : "cleanPass";
    if (!cohorts.has(revision.key))
      cohorts.set(revision.key, {
        ...revision,
        total: 0,
        cleanPass: 0,
        retryPass: 0,
        failed: 0,
        intermittent: false,
      });
    const c = cohorts.get(revision.key);
    c.total++;
    c[kind]++;
    c.intermittent = c.known && c.failed > 0 && c.cleanPass + c.retryPass > 0;
    executions.push({
      runId: run.id,
      testId: match.id,
      startedAt: run.startedAt,
      cohort: revision.key,
      kind,
      retry: match.retry || 0,
      diagnostic: match.errors?.[0]?.message?.slice(0, 500) ?? null,
    });
  }
  executions.sort(
    (a, b) =>
      b.startedAt.localeCompare(a.startedAt) || b.runId.localeCompare(a.runId),
  );
  return {
    ...empty,
    reason:
      executions.length < 2
        ? "Insufficient comparable history: fewer than two complete executions are retained."
        : null,
    cohorts: [...cohorts.values()],
    executions,
    excluded,
  };
}
