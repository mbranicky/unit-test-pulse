// Persist only understood native switches. Unknown options disable replay rather
// than risk storing credentials or silently dropping configuration.
export function captureReplay(args, selected, startupArgs = process.execArgv) {
  const values = new Set([
    "--project",
    "--selectProjects",
    "--config",
    "--require",
    "--import",
    "--loader",
    "--preload",
    "-r",
    "--timeout",
    "--test-timeout",
    "--test-concurrency",
    "--maxWorkers",
    "--minWorkers",
    "--pool",
    "--environment",
    "--setupFiles",
    "--reporter",
    "--reporters",
    "--outputFile",
    "--output-file",
    "--ui",
    "--retries",
    "--retry",
    "--bail",
    "--seed",
    "--random",
    "--inspect-publish-uid",
  ]);
  const flags = new Set([
    "--runInBand",
    "--no-cache",
    "--silent",
    "--color",
    "--colors",
    "--no-color",
    "--no-colors",
    "--isolate",
    "--no-isolate",
    "--parallel",
    "--exit",
    "--forceExit",
    "--no-config",
    "--passWithNoTests",
    "--allowEmpty",
    "--no-file-parallelism",
    "--experimental-strip-types",
    "--experimental-test-isolation",
    "--test",
  ]);
  const selectors = new Set([
    "--testPathPattern",
    "--testPathPatterns",
    "--testNamePattern",
    "--test-name-pattern",
    "--test-skip-pattern",
    "--grep",
    "--fgrep",
    "--filter",
    "-t",
    "-g",
  ]);
  const result = [];
  for (let i = 0; i < args.length; i++) {
    const arg = args[i],
      key = arg.split("=")[0];
    if (["--watch", "--watchAll", "--run", "--runTestsByPath"].includes(key))
      continue;
    if (selectors.has(key)) {
      if (!arg.includes("=")) i++;
      continue;
    }
    if (!arg.startsWith("-")) continue;
    if (flags.has(key)) {
      result.push(arg);
      continue;
    }
    if (
      key === "--bail" &&
      !arg.includes("=") &&
      !/^\d+$/.test(args[i + 1] || "")
    ) {
      result.push(arg);
      continue;
    }
    if (values.has(key)) {
      const value = arg.includes("=")
        ? arg.slice(arg.indexOf("=") + 1)
        : args[++i];
      if (
        value === undefined ||
        value.length > 4096 ||
        /[\0\n\r]/.test(value) ||
        /^[{[]|^(?:data|javascript):|[a-z]+:\/\/|(?:token|secret|password|authorization|credential|api[-_]?key)\s*[:=]/i.test(
          value,
        )
      )
        return {
          available: false,
          reason: "A native option could not be captured safely.",
        };
      if (arg.includes("=")) result.push(arg);
      else result.push(key, value);
      continue;
    }
    return {
      available: false,
      reason: `Replay is unavailable for native option ${key}. Relaunch with the original project command.`,
    };
  }
  const nodeArgs = [];
  for (let i = 0; i < startupArgs.length; i++) {
    const arg = startupArgs[i],
      key = arg.split("=")[0];
    if (
      [
        "--enable-source-maps",
        "--no-warnings",
        "--experimental-strip-types",
      ].includes(key)
    ) {
      nodeArgs.push(arg);
      continue;
    }
    if (
      ![
        "--require",
        "-r",
        "--import",
        "--loader",
        "--experimental-loader",
        "--conditions",
      ].includes(key)
    )
      return {
        available: false,
        reason: "Original Node startup options cannot be replayed safely.",
      };
    const value = arg.includes("=")
      ? arg.slice(arg.indexOf("=") + 1)
      : startupArgs[++i];
    if (!value || /[\0\n\r]|^(?:data|javascript):|[a-z]+:\/\//i.test(value))
      return {
        available: false,
        reason: "Original Node startup options cannot be replayed safely.",
      };
    nodeArgs.push(key, value);
  }
  return {
    nodeArgs,
    nodeVersion: process.versions.node,
    available: true,
    reason: null,
    args: result,
    nodeExecutable: process.execPath,
    runnerExecutable: selected.executable ?? null,
    packageFile: selected.packageFile ?? null,
  };
}
const escape = (s) => s.replace(/[.*+?^${}()|[\]\\]/g, "\\$&");
export function rerunSelection(
  run,
  { kind = "failed", testId, fileId, fileFallback = false } = {},
) {
  const tests = run.tests.filter((t) =>
    testId
      ? t.id === testId
      : fileId
        ? t.fileId === fileId
        : kind === "flaky"
          ? t.status === "passed" && t.retry > 0
          : t.status === "failed",
  );
  const files = fileId
    ? run.files.filter((f) => f.id === fileId)
    : run.files.filter((f) => tests.some((t) => t.fileId === f.id));
  if (!files.length)
    return {
      reason: "No eligible tests or files in this selection.",
      requiresFileFallback: false,
      commands: [],
    };
  const duplicate = tests.some(
    (t) =>
      run.tests.filter(
        (x) =>
          x.fileId === t.fileId &&
          x.titlePath.join(" ") === t.titlePath.join(" "),
      ).length > 1,
  );
  const fallback = !fileId && (run.runner === "node" || duplicate);
  if (fallback && !fileFallback)
    return {
      reason: duplicate
        ? "Duplicate full titles cannot be selected exactly."
        : "Exact nested Node test selection is unavailable.",
      requiresFileFallback: true,
      commands: files.map((f) => ({
        file: f.file,
        args: [],
        scope: "file alternative",
      })),
    };
  const commands = files.map((f) => {
    const selected = tests.filter((t) => t.fileId === f.id),
      pattern =
        "^(?:" +
        selected.map((t) => escape(t.titlePath.join(" "))).join("|") +
        ")$";
    const full = fileId || fileFallback;
    const args = [...(run.replay?.args || [])];
    if (!full) {
      if (["vitest", "jest"].includes(run.runner))
        args.push("--testNamePattern=" + pattern);
      else if (run.runner === "mocha") args.push("--grep=" + pattern);
      else if (run.runner === "jasmine") args.push("--filter=" + pattern);
      else if (run.runner === "bun")
        args.push("--test-name-pattern=" + pattern);
    }
    if (run.runner === "jest") args.push("--runTestsByPath");
    args.push(f.file);
    return {
      file: f.file,
      args,
      scope: full ? "file" : "exact tests",
      selectedTests: full
        ? run.tests.filter((t) => t.fileId === f.id).length
        : selected.length,
      pattern: full ? null : pattern,
    };
  });
  return { reason: null, requiresFileFallback: false, commands };
}

export function replayContext(run) {
  return {
    available: Boolean(run.replay?.available),
    reason: run.replay?.available
      ? null
      : run.replay?.reason ||
        "This saved run has no captured command context. Capture a new run with the current helper to record it.",
  };
}
