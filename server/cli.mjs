#!/usr/bin/env node
import { captureReplay } from "./replay.mjs";
import { captureContext } from "./context.mjs";
import {
  createBatch,
  associateBatch,
  batchView,
  cancelBatch,
  recordBatchAttempt,
} from "./batch.mjs";
import { readJson } from "./store.mjs";
import { fork } from "node:child_process";
import { realpathSync } from "node:fs";
import { randomBytes } from "node:crypto";
import { join, resolve } from "node:path";
import { fileURLToPath, pathToFileURL } from "node:url";
import { discover, stateRoot, inside } from "./environment.mjs";
import { createState, reduce, snapshot, plainError } from "./model.mjs";
import {
  saveRun,
  listRuns,
  readRun,
  readLogs,
  logWriter,
  prune,
} from "./store.mjs";
const help = `Unit Test Pulse\n\n  batch-create --project PATH --plan-file JSON\n  batch-show --project PATH --batch-id ID\n  batch-cancel --project PATH --batch-id ID\n  doctor --project PATH\n  run --project PATH [--workspace PATH] [--runner vitest|jest|mocha|bun|jasmine|node] [--watch] [--batch-id ID --batch-suite ID] -- RUNNER_ARGUMENTS\n  list --project PATH\n  show --project PATH --run-id ID\n  logs --project PATH --run-id ID [--test-id ID] [--file-id ID] [--cursor N] [--search TEXT]\n\nUse --state-dir PATH before -- to override local state. Runner arguments after -- retain their native meaning; use helper --watch to enable watching.\n`;
function parse(args) {
  const split = args.indexOf("--"),
    before = split < 0 ? args : args.slice(0, split),
    native = split < 0 ? [] : args.slice(split + 1);
  const [command = "help", ...tokens] = before,
    options = {};
  const values = new Set([
    "rerun-of",
    "rerun-job",
    "target-file",
    "plan-file",
    "batch-id",
    "batch-suite",
    "project",
    "workspace",
    "runner",
    "state-dir",
    "run-id",
    "test-id",
    "file-id",
    "cursor",
    "search",
  ]);
  for (let i = 0; i < tokens.length; i++) {
    const option = tokens[i].replace(/^--/, "");
    if (tokens[i] === "--watch") options.watch = true;
    else if (
      values.has(option) &&
      tokens[i + 1] &&
      !tokens[i + 1].startsWith("--")
    )
      options[option] = tokens[++i];
    else throw new Error(`Unknown or incomplete helper option: ${tokens[i]}`);
  }
  return { command, options, native };
}
export async function main(args = process.argv.slice(2)) {
  const { command, options, native } = parse(args);
  if (command === "help" || command === "--help") {
    console.log(help);
    return 0;
  }
  if (options["state-dir"])
    process.env.UNIT_TEST_PULSE_STATE_DIR = resolve(options["state-dir"]);
  const projectRoot = realpathSync(resolve(options.project || process.cwd()));
  if (command === "batch-create") {
    if (!options["plan-file"]) throw new Error("Provide --plan-file JSON.");
    console.log(
      JSON.stringify(
        createBatch(
          readJson(resolve(options["plan-file"])),
          projectRoot,
          realpathSync(resolve(options.workspace || projectRoot)),
        ),
        null,
        2,
      ),
    );
    return 0;
  }
  if (["batch-show", "batch-cancel"].includes(command)) {
    const workspace = realpathSync(resolve(options.workspace || projectRoot));
    if (command === "batch-cancel") cancelBatch(options["batch-id"], workspace);
    console.log(
      JSON.stringify(batchView(options["batch-id"], workspace), null, 2),
    );
    return 0;
  }
  if (command === "doctor") {
    console.log(
      JSON.stringify(
        {
          projectRoot,
          node: process.version,
          stateDirectory: stateRoot(),
          runners: discover(projectRoot),
          notice:
            "Use the existing project startup/environment and loader settings. This helper launches the runner directly; it does not execute package-script prerequisites.",
        },
        null,
        2,
      ),
    );
    return 0;
  }
  if (command === "list") {
    const { runs, notices } = listRuns(projectRoot);
    console.log(
      JSON.stringify(
        { runs: runs.map(({ tests, files, ...run }) => run), notices },
        null,
        2,
      ),
    );
    return 0;
  }
  if (command === "show") {
    console.log(
      JSON.stringify(readRun(options["run-id"], projectRoot), null, 2),
    );
    return 0;
  }
  if (command === "logs") {
    const cursor = Number(options.cursor || 0);
    if (!Number.isInteger(cursor) || cursor < 0)
      throw new Error("Cursor must be a non-negative integer.");
    console.log(
      JSON.stringify(
        readLogs(options["run-id"], projectRoot, {
          cursor,
          testId: options["test-id"],
          fileId: options["file-id"],
          search: options.search,
        }),
        null,
        2,
      ),
    );
    return 0;
  }
  if (command !== "run") throw new Error(`Unknown command: ${command}`);
  const candidates = discover(projectRoot),
    packages = candidates.filter(
      (runner) => !["node", "bun"].includes(runner.runner),
    ),
    selected = options.runner
      ? candidates.find((r) => r.runner === options.runner)
      : packages.length === 1
        ? packages[0]
        : packages.length === 0
          ? candidates.find((runner) => runner.runner === "node")
          : null;
  if (!selected)
    throw new Error(
      "Select a runner with --runner vitest, --runner jest, --runner mocha, --runner bun, --runner jasmine, or --runner node. Run doctor to see candidates.",
    );
  if (!selected.supported)
    throw new Error(
      `Unsupported ${selected.runner} ${selected.version}. Integrations target Vitest 4.x/5.x, Jest 30.x, Mocha 11.x/12.x, Bun 1.4.x from 1.4.3, Jasmine 6.x/7.x, and Node.js 22.x/24.x; see README for tested versions.`,
    );
  if (
    ["node", "mocha", "bun"].includes(selected.runner) &&
    native.some(
      (arg) =>
        arg === "--watch" || (selected.runner === "mocha" && arg === "-w"),
    )
  )
    options.watch = true;
  const workspaceRoot = realpathSync(resolve(options.workspace || projectRoot));
  if (!inside(workspaceRoot, projectRoot))
    throw new Error("The test project must be inside the selected workspace.");
  if (Boolean(options["batch-id"]) !== Boolean(options["batch-suite"]))
    throw new Error("Use --batch-id and --batch-suite together.");
  const batch = options["batch-id"]
    ? associateBatch(
        options["batch-id"],
        options["batch-suite"],
        projectRoot,
        workspaceRoot,
      )
    : undefined;
  if (options["rerun-of"]) readRun(options["rerun-of"], workspaceRoot);
  if (
    options["target-file"] &&
    !inside(
      projectRoot,
      realpathSync(resolve(projectRoot, options["target-file"])),
    )
  )
    throw new Error("Target file must belong to project.");
  const replay = captureReplay(native, selected);
  const sessionId = randomBytes(16).toString("hex");
  let state,
    writeLog,
    pending,
    cycle = 0,
    interrupted = false;
  const root = stateRoot();
  const flush = () => {
    clearTimeout(pending);
    pending = null;
    if (state) saveRun(snapshot(state), root);
  };
  const schedule = () => {
    if (!pending) pending = setTimeout(flush, 120);
  };
  function start() {
    if (state) {
      state.watching = false;
      flush();
      prune(root);
    }
    const context = captureContext(
      projectRoot,
      selected.runner,
      native,
      selected.executable,
    );
    if (replay.available)
      replay.fingerprint = captureContext(
        projectRoot,
        selected.runner,
        replay.args,
        selected.executable,
      ).fingerprint;
    state = createState({
      id: randomBytes(16).toString("hex"),
      sessionId,
      cycle: ++cycle,
      projectRoot,
      workspaceRoot,
      runner: selected.runner,
      runnerVersion: selected.version,
      mode: options.watch ? "watch" : "run",
      ownerPid: process.pid,
      context,
      replay,
      rerunOf: options["rerun-of"] || null,
      rerunJob: options["rerun-job"] || null,
    });
    if (batch) {
      state.batch = batch;
      recordBatchAttempt(batch, state, root);
    }
    writeLog = logWriter(state.id, root, (message) => {
      if (!state.notices.some((n) => n.startsWith(message.split(";")[0])))
        reduce(state, { type: "notice", message });
      schedule();
    });
    if (selected.runner === "jest")
      reduce(state, {
        type: "notice",
        message:
          "Jest console records are file-scoped when supplied at completion. Process output is unassigned to tests.",
      });
    saveRun(snapshot(state), root);
    console.error(`[Unit Test Pulse] Run ${state.id}`);
  }
  start();
  const child = fork(
    fileURLToPath(new URL("./worker.mjs", import.meta.url)),
    [],
    {
      cwd: projectRoot,
      env: {
        ...process.env,
        UNIT_TEST_PULSE_PAYLOAD: JSON.stringify({
          projectRoot,
          runner: selected.runner,
          version: selected.version,
          executable: selected.executable,
          args: native,
          watch: Boolean(options.watch),
          targetFile: options["target-file"]
            ? realpathSync(resolve(projectRoot, options["target-file"]))
            : undefined,
        }),
      },
      stdio: ["inherit", "pipe", "pipe", "ipc"],
      execArgv: process.execArgv.filter((a) => !a.startsWith("--test")),
    },
  );
  child.stdout.on("data", (chunk) => {
    process.stdout.write(chunk);
    writeLog({ stream: "stdout", text: chunk.toString("utf8") });
  });
  child.stderr.on("data", (chunk) => {
    process.stderr.write(chunk);
    writeLog({ stream: "stderr", text: chunk.toString("utf8") });
  });
  child.on("message", (message) => {
    if (!message?.pulse) return;
    const event = message.event;
    if (event.type === "start" && state.endedAt) start();
    if (event.type === "interrupted") {
      interrupted = true;
      return;
    }
    if (event.type === "log") writeLog(event.record);
    else {
      if (event.type === "end" && !state.endedAt) {
        const end = captureContext(
          projectRoot,
          selected.runner,
          native,
          selected.executable,
        );
        state.context = {
          ...state.context,
          verified: true,
          endCommit: end.commit,
          endDirty: end.dirty,
          endFingerprint: end.fingerprint,
        };
      }
      reduce(state, event);
      if (event.type === "end") flush();
      else schedule();
    }
  });
  child.on("error", (error) => {
    reduce(state, { type: "error", error: plainError(error) });
    flush();
  });
  let killTimer;
  const forward = (signal) => {
    interrupted = true;
    child.kill(signal);
    killTimer = setTimeout(() => child.kill("SIGKILL"), 5000);
    killTimer.unref();
  };
  const sigint = () => forward("SIGINT"),
    sigterm = () => forward("SIGTERM");
  process.on("SIGINT", sigint);
  process.on("SIGTERM", sigterm);
  const result = await new Promise((resolveResult) =>
    child.once("close", (code, signal) => resolveResult({ code, signal })),
  );
  clearTimeout(killTimer);
  process.off("SIGINT", sigint);
  process.off("SIGTERM", sigterm);
  reduce(state, {
    type: "exit",
    code: result.code,
    signal: result.signal || (interrupted ? "SIGINT" : null),
  });
  flush();
  prune(root);
  return result.code ?? 130;
}
if (
  process.argv[1] &&
  pathToFileURL(realpathSync(process.argv[1])).href === import.meta.url
)
  main()
    .then((code) => {
      process.exitCode = code;
    })
    .catch((error) => {
      console.error(error.message);
      process.exitCode = 1;
    });
