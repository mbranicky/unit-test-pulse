import { spawnSync, spawn } from "node:child_process";
import { randomBytes } from "node:crypto";
import { realpathSync, existsSync } from "node:fs";
import { inside, listRuns, readRun } from "./store.mjs";
import { stateRoot, discover } from "./environment.mjs";
import { captureContext } from "./context.mjs";
import { captureReplay, rerunSelection } from "./replay.mjs";
export function prepareRerun(run, input = {}) {
  const result = rerunSelection(run, input),
    replay = run.replay;
  const base = {
    ...result,
    projectRoot: run.projectRoot,
    runner: run.runner,
    runnerVersion: run.runnerVersion,
    sourceRunId: run.id,
    notice:
      "One-shot execution using the current daemon environment. Original shell environment values were not saved. Native configuration files/reporters may write their normal outputs.",
  };
  if (!replay?.available)
    return {
      ...base,
      reason:
        replay?.reason ||
        "Safe replay context is unavailable for this historical run.",
      commands: [],
    };
  if (!existsSync(replay.nodeExecutable))
    return {
      ...base,
      reason: "The original Node executable is unavailable.",
      commands: [],
    };
  const nodeCheck = spawnSync(replay.nodeExecutable, ["--version"], {
    encoding: "utf8",
    timeout: 5000,
  });
  if (
    nodeCheck.status !== 0 ||
    nodeCheck.stdout.trim().replace(/^v/, "") !== replay.nodeVersion
  )
    return {
      ...base,
      reason: "The original Node runtime version is unavailable.",
      commands: [],
    };
  if (!inside(realpathSync(run.workspaceRoot), realpathSync(run.projectRoot)))
    throw Error("Project is outside its original workspace.");
  let current = discover(run.projectRoot).find((r) => r.runner === run.runner);
  if (["node", "bun"].includes(run.runner)) {
    const executable =
      run.runner === "node" ? replay.nodeExecutable : replay.runnerExecutable;
    if (executable) {
      const result = spawnSync(executable, ["--version"], {
        encoding: "utf8",
        timeout: 5000,
      });
      const version = result.stdout?.trim().replace(/^v/, "");
      current = {
        runner: run.runner,
        executable,
        version,
        supported: result.status === 0 && version === run.runnerVersion,
      };
    }
  }
  if (
    !current?.supported ||
    current.version !== run.runnerVersion ||
    (replay.runnerExecutable &&
      current.executable !== replay.runnerExecutable) ||
    (replay.packageFile && current.packageFile !== replay.packageFile)
  )
    return {
      ...base,
      reason:
        "Original runner executable/version is unavailable. Use the project command.",
      commands: [],
    };
  const validated = captureReplay(replay.args, current, replay.nodeArgs || []);
  if (
    !validated.available ||
    JSON.stringify(validated.args) !== JSON.stringify(replay.args)
  )
    return {
      ...base,
      reason: "Stored native options cannot be replayed safely.",
      commands: [],
    };
  if (result.reason) return base;
  if (
    ["vitest", "jest"].includes(run.runner) &&
    result.commands.some(
      (c) => run.files.filter((f) => f.file === c.file).length > 1,
    )
  )
    return {
      ...base,
      reason:
        "This file belongs to multiple runner projects; exact project replay is unavailable.",
      commands: [],
    };
  const fingerprint = captureContext(
    run.projectRoot,
    run.runner,
    replay.args,
    current.executable,
    "v" + replay.nodeVersion,
  ).fingerprint;
  return {
    ...base,
    configurationChanged: run.replay?.fingerprint !== fingerprint,
    commands: result.commands.map((c) => ({
      ...c,
      knownTests: run.tests.filter((t) => t.file === c.file).length,
    })),
  };
}
export function createRerunManager({ helper, root = stateRoot() }) {
  const jobs = new Map(),
    pending = new Map();
  const publicJob = (j) => ({
    id: j.id,
    status: j.status,
    sourceRunId: j.sourceRunId,
    runIds: j.runIds,
    exits: j.exits,
    error: j.error || null,
  });
  async function start(run, input, workspace) {
    const key = JSON.stringify([run.id, input]);
    if (pending.has(key)) return publicJob(jobs.get(pending.get(key)));
    const plan = prepareRerun(run, input);
    if (plan.reason || plan.requiresFileFallback || !plan.commands.length)
      throw Error(plan.reason || "No eligible rerun selection.");
    const j = {
      id: randomBytes(16).toString("hex"),
      status: "running",
      sourceRunId: run.id,
      runIds: [],
      exits: [],
      workspace,
      key,
      cancelled: false,
    };
    jobs.set(j.id, j);
    pending.set(key, j.id);
    j.completion = (async () => {
      try {
        const cli = await helper();
        for (const command of plan.commands) {
          if (j.cancelled) break;
          const node = run.replay.nodeExecutable;
          const args = [
            ...(run.replay.nodeArgs || []),
            cli,
            "run",
            "--project",
            run.projectRoot,
            "--workspace",
            workspace,
            "--state-dir",
            root,
            "--runner",
            run.runner,
            "--rerun-of",
            run.id,
            "--rerun-job",
            j.id,
            "--target-file",
            command.file,
            "--",
            ...command.args,
          ];
          const code = await new Promise((resolve, reject) => {
            const child = spawn(node, args, {
              cwd: run.projectRoot,
              env: {
                ...process.env,
                ...(run.runner === "bun" && run.replay.runnerExecutable
                  ? { UNIT_TEST_PULSE_BUN_BIN: run.replay.runnerExecutable }
                  : {}),
              },
              stdio: ["ignore", "ignore", "pipe"],
            });
            j.child = child;
            let stderr = "";
            child.stderr.on("data", (b) => {
              stderr = (stderr + b.toString()).slice(-8000);
            });
            child.once("error", reject);
            child.once("close", (code, signal) => {
              j.child = null;
              if (signal && !j.cancelled)
                j.error = `Collector ended with ${signal}`;
              if (code && !stderr.includes("[Unit Test Pulse] Run"))
                j.error = "Runner startup failed. " + stderr.slice(-2000);
              resolve(code ?? 130);
            });
          });
          j.exits.push(code);
          const ids = listRuns(workspace, root)
            .runs.filter((r) => r.rerunJob === j.id && !j.runIds.includes(r.id))
            .map((r) => r.id);
          j.runIds.push(...ids);
          if (
            !j.cancelled &&
            ids.some((id) => {
              const r = readRun(id, workspace, root);
              return (
                r.status === "error" || !r.totalComplete || r.completed === 0
              );
            })
          ) {
            j.error =
              "Rerun did not collect complete executable results. Open captured run diagnostics.";
            break;
          }
        }
        j.status = j.cancelled ? "cancelled" : j.error ? "failed" : "completed";
      } catch (e) {
        j.error = String(e);
        j.status = "failed";
      } finally {
        pending.delete(key);
      }
    })();
    return publicJob(j);
  }
  function get(id, workspace) {
    const j = jobs.get(id);
    if (!j || j.workspace !== workspace)
      throw Error(
        "Rerun job is unavailable. It may have ended before plugin reload.",
      );
    return j;
  }
  function cancel(id, workspace) {
    const j = get(id, workspace);
    j.cancelled = true;
    if (j.child) {
      const child = j.child;
      child.kill("SIGTERM");
      const timer = setTimeout(() => {
        if (child.exitCode === null) child.kill("SIGKILL");
      }, 6000);
      timer.unref();
    }
    return publicJob(j);
  }
  return {
    start,
    status: (id, w) => publicJob(get(id, w)),
    cancel,
    dispose: async () => {
      for (const j of jobs.values())
        if (j.status === "running") cancel(j.id, j.workspace);
      await Promise.all([...jobs.values()].map((j) => j.completion));
    },
  };
}
