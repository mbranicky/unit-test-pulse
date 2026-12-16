export function contextCompatibility(a, b) {
  if (
    a.projectRoot !== b.projectRoot ||
    a.runner !== b.runner ||
    a.runnerVersion !== b.runnerVersion
  )
    return "Different project or runner/version.";
  if (!a.context?.fingerprint || !b.context?.fingerprint)
    return "Command/configuration context was not captured for both runs.";
  if (a.context.fingerprint !== b.context.fingerprint)
    return "Different captured command, configuration or test selection.";
  return null;
}
export function testIdentities(tests) {
  const groups = new Map();
  for (const t of tests) {
    const key = JSON.stringify([t.file, t.project, t.titlePath]);
    const g = groups.get(key) || [];
    g.push(t);
    groups.set(key, g);
  }
  const result = new Map(),
    ambiguous = [];
  for (const [key, group] of groups) {
    if (group.length === 1) {
      result.set(key, group[0]);
      continue;
    }
    const locations = group.map((t) =>
      t.location ? JSON.stringify(t.location) : null,
    );
    if (locations.some((l) => !l) || new Set(locations).size !== group.length) {
      ambiguous.push(...group);
      continue;
    }
    for (let i = 0; i < group.length; i++)
      result.set(key + locations[i], group[i]);
  }
  return { result, ambiguous };
}
export function compareRuns(current, baseline) {
  const reason = contextCompatibility(current, baseline),
    notice =
      "Only retained, complete executions in the captured command/configuration scope are compared. Environment values are not recorded.";
  const empty = {
    reason,
    notice,
    counts: {
      newFailure: 0,
      persistentFailure: 0,
      fixed: 0,
      retryRecovery: 0,
      excluded: 0,
    },
    changes: [],
    excluded: [],
  };
  if (reason) return empty;
  if (
    [current, baseline].some(
      (r) =>
        !r.endedAt ||
        !r.totalComplete ||
        r.signal ||
        ["interrupted", "cancelled"].includes(r.status),
    )
  )
    return {
      ...empty,
      reason: "Both runs must have finished with complete captured results.",
    };
  const now = testIdentities(current.tests),
    before = testIdentities(baseline.tests),
    excluded = [...now.ambiguous, ...before.ambiguous].map((t) => ({
      file: t.file,
      title: t.title,
      reason: "Ambiguous duplicate identity.",
    })),
    changes = [];
  for (const key of new Set([...now.result.keys(), ...before.result.keys()])) {
    const a = now.result.get(key),
      b = before.result.get(key),
      t = a || b;
    if (
      !a ||
      !b ||
      ![a.status, b.status].every((s) => ["passed", "failed"].includes(s))
    ) {
      excluded.push({
        file: t.file,
        title: t.title,
        reason:
          !a || !b
            ? "Missing from one selection."
            : "Skipped, todo, cancelled or unexecuted.",
      });
      continue;
    }
    const kind =
      a.status === "failed"
        ? b.status === "failed"
          ? "persistentFailure"
          : "newFailure"
        : b.status === "failed"
          ? a.retry > 0
            ? "retryRecovery"
            : "fixed"
          : null;
    if (kind)
      changes.push({
        kind,
        testId: a.id,
        fileId: a.fileId,
        file: a.file,
        title: a.title,
        titlePath: a.titlePath,
        runId: current.id,
        baselineTestId: b.id,
        project: a.project || "",
        currentStatus: a.status,
        baselineStatus: b.status,
      });
  }
  const counts = {
    newFailure: 0,
    persistentFailure: 0,
    fixed: 0,
    retryRecovery: 0,
    excluded: excluded.length,
  };
  for (const c of changes) counts[c.kind]++;
  return { ...empty, counts, changes, excluded };
}
