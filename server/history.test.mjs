import test from "node:test";
import assert from "node:assert/strict";
import { testHistory, revisionCohort } from "./history.mjs";
const ctx = (commit = "abc") => ({
  fingerprint: "scope",
  commit,
  dirty: false,
  verified: true,
  endFingerprint: "scope",
  endCommit: commit,
  endDirty: false,
});
const item = (id, status = "passed", retry = 0, extra = {}) => ({
  id,
  file: "/p/a.test.ts",
  project: "one",
  title: "case",
  titlePath: ["suite", "case"],
  status,
  retry,
  errors: [],
  ...extra,
});
const run = (id, test = item("t"), extra = {}) => ({
  id,
  projectRoot: "/p",
  runner: "vitest",
  runnerVersion: "5",
  startedAt: `2026-01-01T00:00:${id.padStart(2, "0")}Z`,
  endedAt: "done",
  totalComplete: true,
  context: ctx(),
  tests: [test],
  ...extra,
});
test("history uses execution denominators with clean/retry/failure outcomes and stable revision groups", () => {
  const runs = [
    run("1", item("a", "failed", 2)),
    run("2", item("b", "passed", 3)),
    run("3"),
  ];
  const h = testHistory(runs[2], "t", runs);
  assert.deepEqual(h.cohorts[0], {
    key: "abc",
    label: "Revision abc",
    known: true,
    total: 3,
    cleanPass: 1,
    retryPass: 1,
    failed: 1,
    intermittent: true,
  });
  assert.equal(h.executions.length, 3);
  assert.equal(runs[2].tests[0].status, "passed");
});
test("changed revision fixes and unknown/dirty revisions are never merged into same-revision instability", () => {
  const runs = [
    run("1", item("t", "failed")),
    run("2", item("t"), { context: ctx("def") }),
    run("3", item("t", "failed"), { context: { ...ctx(), dirty: true } }),
    run("4", item("t"), { context: { fingerprint: "scope", commit: "abc" } }),
  ];
  const h = testHistory(runs[3], "t", runs);
  assert.equal(h.cohorts.length, 3);
  assert.ok(h.cohorts.every((c) => !c.intermittent));
  assert.equal(h.cohorts.find((c) => c.key === "unknown").total, 2);
  assert.equal(revisionCohort({ ...ctx(), endCommit: "other" }).known, false);
});
test("incomplete, skipped, todo, cancelled, missing, different project/config and future executions are excluded", () => {
  const current = run("20"),
    rows = [
      current,
      ...["skipped", "todo", "cancelled", "queued"].map((s, i) =>
        run(String(i + 1), item("t", s)),
      ),
      run("5", item("t"), { totalComplete: false }),
      run("6", item("t"), { signal: "SIGINT" }),
      run("7", item("t"), { context: ctx("same"), endedAt: null }),
      run("8", item("t"), { context: { ...ctx(), fingerprint: "other" } }),
      run("9", item("t"), { tests: [] }),
      run("10", item("t"), { projectRoot: "/other" }),
      run("21", item("t", "failed")),
    ];
  const h = testHistory(current, "t", rows);
  assert.equal(h.executions.length, 1);
  assert.equal(h.excluded.length, 10);
  assert.match(h.reason, /Insufficient/);
  assert.match(h.notice, /Retained history only/);
});
test("duplicate declarations and runner projects never collapse into unrelated histories", () => {
  const a = item("a"),
    b = item("b");
  let current = run("2", a, { tests: [a, b] });
  assert.match(testHistory(current, "a", [current]).reason, /Ambiguous/);
  const locate = (t, line) => ({ ...t, location: { line, column: 1 } });
  current = run("2", a, {
    tests: [
      locate(a, 1),
      locate(b, 2),
      { ...a, id: "project-two", project: "two" },
    ],
  });
  const old = run("1", a, {
    tests: [locate({ ...a, status: "failed" }, 1), locate(b, 2)],
  });
  const h = testHistory(current, "a", [current, old]);
  assert.equal(h.executions.length, 2);
  assert.equal(h.cohorts[0].failed, 1);
  assert.match(
    testHistory({ ...current, context: undefined }, "a", [current]).reason,
    /context/,
  );
});
test("configuration changing during capture is explicitly excluded", () => {
  const a = run("2"),
    b = run("1", item("t", "failed"), {
      context: { ...ctx(), endFingerprint: "changed" },
    });
  assert.match(
    testHistory(a, "t", [a, b]).excluded[0].reason,
    /Configuration changed/,
  );
  assert.match(testHistory(b, "t", [a, b]).reason, /Configuration changed/);
});
