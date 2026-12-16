import test from "node:test";
import assert from "node:assert/strict";
import {
  mkdtemp,
  cp,
  symlink,
  rm,
  writeFile,
  realpath,
} from "node:fs/promises";
import { join, resolve } from "node:path";
import { tmpdir } from "node:os";
import { spawnSync } from "node:child_process";
import { readReport } from "../server/batch-report.mjs";
import { createBatch, batchView, cancelBatch } from "../server/batch.mjs";
const plugin = resolve(import.meta.dirname, "..");
for (const runner of ["node", "vitest", "jest", "mocha", "bun", "jasmine"])
  test(`${runner}: separate helper commands persist one batch without double counting`, async (t) => {
    const root = await mkdtemp(join(tmpdir(), "pulse-batch-")),
      state = join(root, "state"),
      project = join(root, "project");
    t.after(() => rm(root, { recursive: true, force: true }));
    await cp(join(plugin, "examples", runner), project, {
      recursive: true,
      filter: (path) => !path.split(/[\\/]/).includes("node_modules"),
    });
    await symlink(
      join(plugin, "node_modules"),
      join(project, "node_modules"),
      "dir",
    );
    const ext =
        runner === "node"
          ? "mjs"
          : ["jest", "mocha", "jasmine"].includes(runner)
            ? "cjs"
            : "ts",
      file = `pricing.test.${ext}`;
    const plan = createBatch(
      { projectTotal: 500, suites: [{ id: "pricing", file }] },
      project,
      root,
      state,
    );
    const args =
      runner === "mocha"
        ? ["--no-config", file]
        : runner === "jest"
          ? ["--runTestsByPath", file]
          : runner === "bun"
            ? ["./" + file]
            : [file];
    const invoke = () =>
      spawnSync(
        process.execPath,
        [
          join(plugin, "server/cli.mjs"),
          "run",
          "--project",
          project,
          "--workspace",
          root,
          "--state-dir",
          state,
          "--runner",
          runner,
          "--batch-id",
          plan.id,
          "--batch-suite",
          "pricing",
          "--",
          ...args,
        ],
        { cwd: project, encoding: "utf8", timeout: 30000 },
      );
    let result = invoke();
    assert.equal(result.status, 0, result.stderr + result.stdout);
    let view = batchView(plan.id, root, state);
    assert.equal(view.completed, 1, JSON.stringify(view));
    assert.equal(view.total, 1);
    assert.equal(view.suites[0].status, "passed");
    result = invoke();
    assert.equal(result.status, 0, result.stderr + result.stdout);
    view = batchView(plan.id, root, state);
    assert.equal(view.completed, 1);
    assert.equal(view.suites[0].attempts, 2);
  });
test("50 selected of500 finish across50 independent commands and reopening", async (t) => {
  const root = await mkdtemp(join(tmpdir(), "pulse-batch50-"));
  t.after(() => rm(root, { recursive: true, force: true }));
  const state = join(root, "state");
  const suites = [];
  for (let i = 0; i < 50; i++) {
    const file = `case-${i}.test.mjs`;
    await writeFile(
      join(root, file),
      i === 0
        ? "import test from 'node:test';test('tax failure',()=>{throw Error('tax mismatch')});"
        : i === 1
          ? "import test from 'node:test';test.skip('deferred',()=>{});"
          : i === 2
            ? "import test from 'node:test';test.todo('planned');"
            : "import test from 'node:test';test('works',()=>{});",
    );
    suites.push({ id: String(i), file });
  }
  const p = createBatch({ projectTotal: 500, suites }, root, root, state);
  for (let i = 0; i < 50; i++) {
    const result = spawnSync(
      process.execPath,
      [
        join(plugin, "server/cli.mjs"),
        "run",
        "--project",
        root,
        "--state-dir",
        state,
        "--runner",
        "node",
        "--batch-id",
        p.id,
        "--batch-suite",
        String(i),
        "--",
        suites[i].file,
      ],
      { cwd: root, encoding: "utf8", timeout: 10000 },
    );
    assert.equal(result.status, i === 0 ? 1 : 0, result.stderr);
    assert.equal(batchView(p.id, root, state).completed, i + 1);
    if (i === 24) {
      const report = readReport({ batchId: p.id }, root, state);
      assert.equal(report.document.suites.planned, 50);
      assert.equal(report.document.suites.completed, 25);
      assert.equal(report.document.status, "partial");
      assert.equal(report.document.tests.failed, 1);
    }
  }
  assert.equal(batchView(p.id, root, state).status, "completed");
  const report = readReport({ batchId: p.id }, root, state);
  assert.equal(report.document.suites.completed, 50);
  assert.equal(report.document.tests.passed, 47);
  assert.equal(report.document.tests.failed, 1);
  assert.equal(report.document.tests.skipped, 1);
  assert.equal(report.document.tests.todo, 1);
  assert.equal(report.document.status, "completed");
  assert.equal(report.document.verification, "failed");
  assert.equal(report.document.selection.length, 50);
  assert.match(report.markdown, /tax mismatch/);
  const cancelled = createBatch(
    { projectTotal: 500, suites },
    root,
    root,
    state,
  );
  for (let i = 3; i < 8; i++) {
    const result = spawnSync(
      process.execPath,
      [
        join(plugin, "server/cli.mjs"),
        "run",
        "--project",
        root,
        "--state-dir",
        state,
        "--runner",
        "node",
        "--batch-id",
        cancelled.id,
        "--batch-suite",
        String(i),
        "--",
        suites[i].file,
      ],
      { cwd: root, encoding: "utf8", timeout: 10000 },
    );
    assert.equal(result.status, 0, result.stderr);
  }
  cancelBatch(cancelled.id, root, state);
  const partial = readReport({ batchId: cancelled.id }, root, state);
  assert.equal(partial.document.suites.completed, 5);
  assert.equal(partial.document.suites.notRun, 45);
  assert.equal(partial.document.suites.selected, 50);
  assert.equal(partial.document.status, "cancelled");
  assert.notEqual(partial.document.verification, "passed");
});
