import test from "node:test";
import assert from "node:assert/strict";
import {
  batchProgress,
  createBatch,
  associateBatch,
  readBatch,
  cancelBatch,
  recordBatchAttempt,
  batchView,
} from "./batch.mjs";
import { realpathSync, mkdtempSync, writeFileSync, rmSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
const plan = {
  id: "a".repeat(32),
  name: "Selected batch",
  totalKnown: true,
  projectTotal: 500,
  suites: Array.from({ length: 50 }, (_, i) => ({
    id: String(i),
    file: `/project/test-${i}.mjs`,
  })),
};
function run(i, status = "passed", extra = {}) {
  return {
    id: String(i),
    batch: { id: plan.id, suiteId: String(i) },
    startedAt: new Date(1000 + i).toISOString(),
    cycle: 1,
    endedAt: status === "running" ? null : new Date().toISOString(),
    status,
    signal: null,
    totalComplete: true,
    files: [{ id: `f${i}`, file: plan.suites[i].file, errors: [] }],
    tests: [{ file: plan.suites[i].file, status }],
    ...extra,
  };
}
test("50 selected of 500: suite23, idle gaps, failure completion and final50", () => {
  const runs = Array.from({ length: 22 }, (_, i) =>
    run(i, i === 4 ? "failed" : "passed"),
  );
  let v = batchProgress(plan, runs);
  assert.equal(v.status, "waiting");
  assert.equal(v.completed, 22);
  v = batchProgress(plan, [...runs, run(22, "running")]);
  assert.equal(v.total, 50);
  assert.equal(v.projectTotal, 500);
  assert.equal(v.active[0].position, 23);
  assert.equal(v.completed, 22);
  assert.equal(v.queued, 27);
  v = batchProgress(
    plan,
    Array.from({ length: 50 }, (_, i) => run(i)),
  );
  assert.equal(v.completed, 50);
  assert.equal(v.status, "completed");
});
test("retries do not inflate totals, concurrent suites are explicit, batches independent", () => {
  const v = batchProgress(plan, [
    run(1, "failed"),
    run(1, "running", { id: "retry", startedAt: new Date(5000).toISOString() }),
    run(2, "running"),
    { ...run(3), batch: { id: "other", suiteId: "3" } },
  ]);
  assert.equal(v.total, 50);
  assert.equal(v.completed, 0);
  assert.equal(v.active.length, 2);
  assert.equal(v.suites[1].attempts, 2);
  assert.equal(v.suites[3].status, "queued");
});
test("partial/cancelled/skipped and unknown totals never imply success", () => {
  const runs = [
    run(0, "passed", { totalComplete: false }),
    run(1, "passed", { files: [], tests: [] }),
    run(2, "passed", { signal: "SIGINT" }),
    run(3, "skipped"),
  ];
  const v = batchProgress({ ...plan, totalKnown: false }, runs, true);
  assert.equal(v.total, null);
  assert.equal(v.completed, 1);
  assert.equal(v.incomplete, 2);
  assert.equal(v.interrupted, 1);
  assert.equal(v.notRun, 46);
  assert.equal(v.suites[3].status, "skipped");
  assert.equal(v.status, "cancelled");
});
test("plans persist and reject invalid membership/project/cancellation", (t) => {
  const root = mkdtempSync(join(tmpdir(), "pulse-plan-"));
  t.after(() => rmSync(root, { recursive: true, force: true }));
  writeFileSync(join(root, "a.mjs"), "");
  const p = createBatch(
    { suites: [{ id: "one", file: "a.mjs" }] },
    root,
    root,
    root,
  );
  assert.deepEqual(readBatch(p.id, root, root), p);
  assert.equal(
    associateBatch(p.id, "one", root, root, root).file,
    realpathSync(join(root, "a.mjs")),
  );
  assert.throws(() => associateBatch(p.id, "unknown", root, root, root));
  cancelBatch(p.id, root, root);
  assert.throws(() => associateBatch(p.id, "one", root, root, root));
  assert.throws(() =>
    createBatch(
      { suites: [{ file: "a.mjs" }, { file: "a.mjs" }] },
      root,
      root,
      root,
    ),
  );
});

test("retention-expired attempts remain incomplete instead of reverting to queued", (t) => {
  const root = realpathSync(mkdtempSync(join(tmpdir(), "pulse-retained-")));
  t.after(() => rmSync(root, { recursive: true, force: true }));
  writeFileSync(join(root, "a.mjs"), "");
  const p = createBatch(
    { suites: [{ id: "one", file: "a.mjs" }] },
    root,
    root,
    root,
  );
  const batch = associateBatch(p.id, "one", root, root, root);
  recordBatchAttempt(
    batch,
    { id: "b".repeat(32), startedAt: new Date().toISOString(), cycle: 1 },
    root,
  );
  const v = batchView(p.id, root, root);
  assert.equal(v.incomplete, 1);
  assert.equal(v.queued, 0);
  assert.equal(v.completed, 0);
});

test("an older active attempt keeps a suite active after a newer attempt finishes", () => {
  const v = batchProgress(plan, [
    run(1, "running"),
    run(1, "passed", { id: "newer", startedAt: new Date(10000).toISOString() }),
  ]);
  assert.equal(v.active.length, 1);
  assert.equal(v.completed, 0);
  assert.equal(v.suites[1].attempts, 2);
});
