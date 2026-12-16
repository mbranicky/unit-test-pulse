import test from "node:test";
import assert from "node:assert/strict";
import {
  mkdtempSync,
  realpathSync,
  mkdirSync,
  writeFileSync,
  readFileSync,
  rmSync,
  symlinkSync,
} from "node:fs";
import { join } from "node:path";
import { tmpdir } from "node:os";
import {
  buildReport,
  markdownReport,
  readReport,
  saveReport,
} from "./batch-report.mjs";
import {
  batchProgress,
  createBatch,
  recordBatchAttempt,
  batchView,
} from "./batch.mjs";
import { saveRun } from "./store.mjs";
const plan = {
  id: "a".repeat(32),
  name: "Checkout batch",
  projectRoot: "/p",
  createdAt: "2026-01-01T00:00:00Z",
  totalKnown: true,
  suites: [
    { id: "one", file: "/p/one.test.ts" },
    { id: "two", file: "/p/two.test.ts" },
  ],
};
function run(id, suite = "one", extra = {}) {
  const file = "/p/" + suite + ".test.ts";
  return {
    id,
    projectRoot: "/p",
    workspaceRoot: "/p",
    runner: "vitest",
    runnerVersion: "5",
    cycle: 1,
    startedAt: "2026-01-01T00:00:01Z",
    endedAt: "2026-01-01T00:00:03Z",
    status: "passed",
    totalComplete: true,
    exitCode: 0,
    signal: null,
    errors: [],
    notices: [],
    batch: { id: plan.id, suiteId: suite },
    files: [{ id: suite, file, status: "passed", duration: 1500, errors: [] }],
    tests: [
      {
        id: "t" + id,
        fileId: suite,
        file,
        title: "works",
        titlePath: ["works"],
        status: "passed",
        retry: 0,
        errors: [],
      },
    ],
    ...extra,
  };
}
test("reports count latest planned attempts, preserve complete selection and separate retries, durations and overlap", () => {
  const old = run("1", "one"),
    a = run("2", "one"),
    b = run("3", "two");
  old.tests[0].status = "failed";
  a.tests[0].retry = 2;
  b.tests[0].status = "failed";
  b.tests[0].errors = [{ message: "tax mismatch" }];
  b.status = "failed";
  b.exitCode = 1;
  const runs = [old, a, b];
  const view = batchProgress(plan, runs);
  const r = buildReport(view, [a, b]);
  assert.equal(r.suites.selected, 2);
  assert.equal(r.suites.attempts, 3);
  assert.equal(r.tests.flaky, 1);
  assert.equal(r.tests.failed, 1);
  assert.equal(r.retries, 2);
  assert.equal(r.timing.wallElapsedMs, 3000);
  assert.equal(r.timing.summedSuiteDurationMs, 3000);
  assert.equal(r.timing.overlappingCommands, true);
  assert.equal(r.diagnostics.length, 2);
  assert.equal(r.verification, "failed");
  assert.equal(r.status, "completed");
  assert.equal(r.selection.length, 2);
  assert.equal(r.executions.length, 2);
  assert.match(markdownReport(r), /Summed durations are not wall-clock/);
});
test("partial, unknown, interrupted and cancelled selections never imply final success", () => {
  const a = run("1"),
    now = "2026-01-01T00:01:00Z";
  let r = buildReport(batchProgress(plan, [a]), [a], { now });
  assert.equal(r.status, "partial");
  assert.equal(r.verification, "not established");
  assert.equal(r.suites.queued, 1);
  r = buildReport(batchProgress({ ...plan, totalKnown: false }, [a]), [a], {
    now,
  });
  assert.equal(r.suites.selected, null);
  r = buildReport(
    batchProgress(plan, [{ ...a, signal: "SIGINT", status: "interrupted" }]),
    [a],
    { now },
  );
  assert.equal(r.status, "incomplete");
  r = buildReport(
    { ...batchProgress(plan, [a], true), cancelledAt: "2026-01-01T00:00:10Z" },
    [a],
    { now },
  );
  assert.equal(r.status, "cancelled");
  assert.equal(r.suites.notRun, 1);
  assert.equal(r.timing.wallElapsedMs, 10000);
});
test("diagnostics are bounded with honest omissions and fences cannot be closed by test output", () => {
  const a = run("1");
  a.tests = Array.from({ length: 105 }, (_, i) => ({
    ...a.tests[0],
    id: String(i),
    status: "failed",
    errors: [{ message: "```\n" + "x".repeat(2100) }],
  }));
  const r = buildReport(batchProgress(plan, [a]), [a]);
  assert.equal(r.tests.failed, 105);
  assert.equal(r.diagnostics.length, 100);
  assert.equal(r.omittedDiagnostics, 5);
  assert.equal(r.truncatedDiagnostics, 100);
  const md = markdownReport(r);
  assert.match(md, /Diagnostic truncated/);
  assert.match(md, /5 additional diagnostics omitted/);
  assert.match(md, /````\n```/);
  assert.equal(r.logs.included, false);
  assert.equal(r.logs.entries.length, 0);
});
function fixture(t) {
  const root = realpathSync(mkdtempSync(join(tmpdir(), "pulse-report-"))),
    project = join(root, "project"),
    state = join(root, "state");
  mkdirSync(project);
  writeFileSync(join(project, "one.test.ts"), "test");
  t.after(() => rmSync(root, { recursive: true, force: true }));
  const p = createBatch(
      { suites: [{ id: "one", file: "one.test.ts" }] },
      project,
      project,
      state,
    ),
    a = run("b".repeat(32));
  a.projectRoot = project;
  a.workspaceRoot = project;
  a.batch = { id: p.id, suiteId: "one" };
  a.files[0].file = join(project, "one.test.ts");
  a.tests[0].file = a.files[0].file;
  saveRun(a, state);
  recordBatchAttempt(a.batch, a, state);
  return { root, project, state, p, a };
}
test("single-run startup errors without test files remain actionable and unavailable execution is not passed", (t) => {
  const f = fixture(t);
  f.a.files = [];
  f.a.tests = [];
  f.a.errors = [{ message: "startup config marker" }];
  f.a.status = "error";
  f.a.exitCode = 1;
  f.a.totalComplete = false;
  saveRun(f.a, f.state);
  const r = readReport({ runId: f.a.id }, f.project, f.state);
  assert.match(r.markdown, /startup config marker/);
  assert.equal(r.document.scope, "single run");
  assert.equal(r.document.verification, "failed");
  assert.notEqual(r.document.status, "completed");
});
test("reports handle retention gaps once and explicit saves never overwrite or follow symlink destinations", (t) => {
  const f = fixture(t);
  const result = readReport({ batchId: f.p.id }, f.project, f.state);
  assert.equal(result.document.tests.passed, 1);
  for (const link of result.links) {
    assert.equal(typeof link.file, "string");
    assert.equal(typeof link.kind, "string");
  }
  let a = saveReport(
      { batchId: f.p.id, format: "json", folder: "reports" },
      f.project,
      f.state,
    ),
    b = saveReport(
      { batchId: f.p.id, format: "markdown", folder: "reports" },
      f.project,
      f.state,
    );
  assert.notEqual(a.path, b.path);
  assert.equal(
    JSON.parse(readFileSync(join(f.project, a.path), "utf8")).tests.passed,
    1,
  );
  assert.match(
    readFileSync(join(f.project, b.path), "utf8"),
    /Captured test outcomes/,
  );
  assert.throws(
    () =>
      saveReport({ batchId: f.p.id, folder: "../outside" }, f.project, f.state),
    /relative/,
  );
  mkdirSync(join(f.root, "outside"));
  symlinkSync(join(f.root, "outside"), join(f.project, "link"), "dir");
  assert.throws(
    () => saveReport({ batchId: f.p.id, folder: "link" }, f.project, f.state),
    /symlink/,
  );
  rmSync(join(f.state, "runs", f.a.id), { recursive: true });
  assert.equal(batchView(f.p.id, f.project, f.state).incomplete, 1);
  const missing = readReport({ batchId: f.p.id }, f.project, f.state);
  assert.equal(missing.document.suites.incomplete, 1);
  assert.equal(missing.document.tests.passed, 0);
  assert.equal(missing.document.status, "incomplete");
});
test("opt-in logs keep attribution, omit other-file console records, and expose capture/report truncation", (t) => {
  const f = fixture(t),
    path = join(f.state, "runs", f.a.id, "logs.jsonl");
  writeFileSync(
    path,
    [
      { sequence: 1, stream: "stdout", text: "unassigned process marker" },
      { sequence: 2, fileId: "unselected", text: "OTHER_FILE_SECRET" },
      {
        sequence: 3,
        fileId: "one",
        testId: f.a.tests[0].id,
        text: "x".repeat(21000),
        truncated: true,
      },
    ]
      .map((x) => JSON.stringify(x))
      .join("\n"),
  );
  const ordinary = readReport({ batchId: f.p.id }, f.project, f.state);
  assert.doesNotMatch(ordinary.json, /process marker|OTHER_FILE_SECRET/);
  const opt = readReport(
    { batchId: f.p.id, includeLogs: true },
    f.project,
    f.state,
  );
  assert.match(opt.markdown, /unassigned process marker/);
  assert.doesNotMatch(opt.json, /OTHER_FILE_SECRET/);
  assert.ok(opt.document.logs.entries.some((e) => e.truncated));
  assert.ok(
    opt.document.logs.entries.reduce((n, e) => n + e.text.length, 0) <= 20000,
  );
});
