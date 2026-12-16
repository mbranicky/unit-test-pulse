/** @returns {import("../shared/rpc").FailureTarget[]} */
export function failureTargets(run, { fileId, search = "" } = {}) {
  const needle = search.toLowerCase(),
    targets = [];
  const files = run.files
    .filter((f) => !fileId || f.id === fileId)
    .slice()
    .sort(
      (a, b) =>
        a.file.localeCompare(b.file) ||
        a.project.localeCompare(b.project) ||
        a.id.localeCompare(b.id),
    );
  for (const f of files) {
    const tests = run.tests.filter(
      (t) =>
        t.fileId === f.id &&
        t.status === "failed" &&
        `${t.file} ${t.project} ${t.titlePath.join(" ")}`
          .toLowerCase()
          .includes(needle),
    );
    if (
      f.errors.length &&
      `${f.file} ${f.project}`.toLowerCase().includes(needle)
    )
      targets.push({
        id: "file:" + f.id,
        kind: "file",
        fileId: f.id,
        testId: null,
        file: f.file,
        title: "File error",
        testOffset: 0,
      });
    tests.forEach((t, index) =>
      targets.push({
        id: "test:" + t.id,
        kind: "test",
        fileId: f.id,
        testId: t.id,
        file: t.file,
        title: t.titlePath.join(" › "),
        testOffset: Math.floor(index / 200) * 200,
      }),
    );
  }
  if (
    !fileId &&
    !run.files.length &&
    run.errors.length &&
    (!needle || run.projectRoot.toLowerCase().includes(needle))
  )
    targets.push({
      id: "run:" + run.id,
      kind: "run",
      fileId: null,
      testId: null,
      file: run.projectRoot,
      title: "Run startup error",
      testOffset: 0,
    });
  return targets;
}
