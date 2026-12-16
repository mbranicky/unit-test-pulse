import { randomBytes } from "node:crypto";
import { existsSync, readdirSync, realpathSync } from "node:fs";
import { join, resolve } from "node:path";
import {
  atomic,
  readJson,
  validId,
  listRuns,
  readRun,
  inside,
} from "./store.mjs";
import { stateRoot } from "./environment.mjs";
const folder = (id, root) => {
  if (!validId(id)) throw new Error("Invalid batch identity.");
  return join(root, "batches", id);
};
export function createBatch(plan, project, workspace, root = stateRoot()) {
  project = realpathSync(project);
  workspace = realpathSync(workspace);
  if (!inside(workspace, project))
    throw new Error("Batch project must belong to workspace.");
  if (!Array.isArray(plan.suites) || plan.suites.length > 10000)
    throw new Error("Plan requires up to 10000 suites.");
  const ids = new Set(),
    paths = new Set();
  const suites = plan.suites.map((s, i) => {
    const id = s.id ?? String(i + 1);
    if (typeof id !== "string" || !id || id.length > 200 || ids.has(id))
      throw new Error("Suite IDs must be unique nonempty strings.");
    ids.add(id);
    if (typeof s.file !== "string")
      throw new Error("Each suite requires a file.");
    const file = realpathSync(resolve(project, s.file));
    if (!inside(project, file) || paths.has(file))
      throw new Error("Suite files must be unique and inside the project.");
    paths.add(file);
    return { id, file };
  });
  if (
    plan.projectTotal !== undefined &&
    (!Number.isInteger(plan.projectTotal) || plan.projectTotal < suites.length)
  )
    throw new Error("Project total must cover the selected suites.");
  const batch = {
    id: randomBytes(16).toString("hex"),
    name: String(plan.name || "Test batch").slice(0, 200),
    projectRoot: project,
    workspaceRoot: workspace,
    createdAt: new Date().toISOString(),
    totalKnown: plan.totalKnown !== false,
    projectTotal: plan.projectTotal ?? null,
    suites,
  };
  atomic(join(folder(batch.id, root), "plan.json"), batch);
  return batch;
}
export function readBatch(id, workspace, root = stateRoot()) {
  const p = readJson(join(folder(id, root), "plan.json"));
  if (
    p.id !== id ||
    !inside(realpathSync(workspace), realpathSync(p.projectRoot))
  )
    throw new Error("Batch does not belong to workspace.");
  return p;
}
export function associateBatch(
  id,
  suiteId,
  project,
  workspace,
  root = stateRoot(),
) {
  const plan = readBatch(id, workspace, root);
  if (plan.projectRoot !== realpathSync(project))
    throw new Error("Batch project differs from run project.");
  if (existsSync(join(folder(id, root), "cancelled.json")))
    throw new Error("This batch is cancelled. Create another plan.");
  const suite = plan.suites.find((s) => s.id === suiteId);
  if (!suite) throw new Error("Select a planned suite with --batch-suite.");
  return { id, suiteId, file: suite.file };
}
export function recordBatchAttempt(batch, run, root = stateRoot()) {
  atomic(join(folder(batch.id, root), "attempts", run.id + ".json"), {
    id: run.id,
    batch,
    startedAt: run.startedAt,
    cycle: run.cycle,
  });
}
export function cancelBatch(id, workspace, root = stateRoot()) {
  readBatch(id, workspace, root);
  atomic(join(folder(id, root), "cancelled.json"), {
    at: new Date().toISOString(),
  });
}
// Pure projection: membership never comes from timing or inferred agent intent.
export function batchProgress(plan, runs, cancelled = false) {
  const suites = plan.suites.map((s, index) => {
    const attempts = runs
      .filter((r) => r.batch?.id === plan.id && r.batch?.suiteId === s.id)
      .sort(
        (a, b) =>
          a.startedAt.localeCompare(b.startedAt) ||
          a.cycle - b.cycle ||
          a.id.localeCompare(b.id),
      );
    const run =
        attempts.findLast(
          (r) => !r.endedAt && ["running", "starting"].includes(r.status),
        ) || attempts.at(-1),
      file = run?.files.find((f) => f.file === s.file),
      tests = run?.tests.filter((t) => t.file === s.file) || [];
    let status = cancelled ? "not-run" : "queued";
    if (run) {
      if (!run.endedAt && ["running", "starting"].includes(run.status))
        status = "running";
      else if (
        run.signal ||
        run.status === "interrupted" ||
        run.status === "cancelled"
      )
        status = "interrupted";
      else if (
        !run.totalComplete ||
        !file ||
        tests.some((t) => ["running", "queued"].includes(t.status))
      )
        status = "incomplete";
      else if (file.errors.length || tests.some((t) => t.status === "failed"))
        status = "failed";
      else if (
        tests.length &&
        tests.every((t) => ["skipped", "todo"].includes(t.status))
      )
        status = "skipped";
      else if (!tests.length) status = "incomplete";
      else status = "passed";
    }
    return {
      ...s,
      position: index + 1,
      status,
      runId: run?.id ?? null,
      fileId: file?.id ?? null,
      attempts: attempts.length,
    };
  });
  const count = (status) => suites.filter((s) => s.status === status).length;
  const completed = ["passed", "failed", "skipped"].reduce(
      (n, s) => n + count(s),
      0,
    ),
    active = suites.filter((s) => s.status === "running");
  return {
    ...plan,
    cancelled,
    suites,
    total: plan.totalKnown ? suites.length : null,
    completed,
    queued: count("queued"),
    interrupted: count("interrupted"),
    incomplete: count("incomplete"),
    notRun: count("not-run"),
    active,
    status: cancelled
      ? "cancelled"
      : active.length
        ? "running"
        : completed === suites.length && plan.totalKnown
          ? "completed"
          : "waiting",
  };
}
export function batchView(id, workspace, root = stateRoot()) {
  const plan = readBatch(id, workspace, root),
    { runs } = listRuns(workspace, root);
  const captured = runs
    .filter((r) => r.batch?.id === id)
    .map((r) => readRun(r.id, workspace, root));
  const attempts = join(folder(id, root), "attempts");
  if (existsSync(attempts))
    for (const name of readdirSync(attempts)) {
      const ref = readJson(join(attempts, name));
      if (!captured.some((r) => r.id === ref.id))
        captured.push({
          ...ref,
          status: "incomplete",
          endedAt: ref.startedAt,
          totalComplete: false,
          files: [],
          tests: [],
        });
    }
  const cancellation = join(folder(id, root), "cancelled.json");
  return {
    ...batchProgress(plan, captured, existsSync(cancellation)),
    cancelledAt: existsSync(cancellation) ? readJson(cancellation).at : null,
  };
}
export function listBatches(workspace, root = stateRoot()) {
  const dir = join(root, "batches");
  if (!existsSync(dir)) return [];
  return readdirSync(dir)
    .filter(validId)
    .flatMap((id) => {
      try {
        return [readBatch(id, workspace, root)];
      } catch {
        return [];
      }
    })
    .sort((a, b) => b.createdAt.localeCompare(a.createdAt));
}
