import { readRun, readLogs } from "./store.mjs";
import { batchView } from "./batch.mjs";
import { stateRoot } from "./environment.mjs";
import { randomBytes } from "node:crypto";
import { realpathSync, lstatSync, mkdirSync, writeFileSync } from "node:fs";
import { join, relative, isAbsolute } from "node:path";
const clean = (value) =>
  String(value ?? "").replace(/\u001b\[[0-?]*[ -/]*[@-~]/g, "");
const diagnostic = (errors) =>
  errors
    ?.map((e) =>
      [e.name, e.message, e.diff, e.stack].filter(Boolean).join("\n"),
    )
    .join("\n") || "No captured diagnostic at this scope.";
const stamp = (value) =>
  Number.isFinite(Date.parse(value)) ? Date.parse(value) : null;
const timeText = (ms) =>
  ms === null
    ? "unknown"
    : ms < 1000
      ? `${Number(ms.toFixed(1))}ms`
      : ms < 60000
        ? `${(ms / 1000).toFixed(1)}s`
        : `${Math.floor(ms / 60000)}m ${Math.floor((ms % 60000) / 1000)}s`;
const outcome = (t) =>
  t.status === "passed" && t.retry > 0 ? "flaky" : t.status;
export function buildReport(
  view,
  runs,
  {
    now = new Date().toISOString(),
    single = false,
    includeLogs = false,
    logs = [],
  } = {},
) {
  const map = new Map(runs.map((r) => [r.id, r])),
    counts = {
      passed: 0,
      flaky: 0,
      failed: 0,
      skipped: 0,
      todo: 0,
      cancelled: 0,
      running: 0,
      queued: 0,
    },
    diagnostics = [],
    links = [],
    metadata = [],
    intervals = [];
  let retries = 0,
    sum = 0,
    knownDurations = 0,
    omittedDiagnostics = 0,
    truncatedDiagnostics = 0;
  const seenRuns = new Set();
  const add = (entry) => {
    if (diagnostics.length >= 100) {
      omittedDiagnostics++;
      return;
    }
    const raw = clean(entry.diagnostic);
    if (raw.length > 2000) truncatedDiagnostics++;
    diagnostics.push({
      ...entry,
      diagnostic:
        raw.slice(0, 2000) +
        (raw.length > 2000
          ? "\n[Diagnostic truncated at 2000 characters.]"
          : ""),
    });
  };
  for (const run of runs) {
    if (!seenRuns.has(run.id)) {
      seenRuns.add(run.id);
      metadata.push({
        runId: run.id,
        runner: run.runner,
        runnerVersion: run.runnerVersion,
        branch: run.context?.branch ?? null,
        commit: run.context?.commit ?? null,
        contextFingerprint: run.context?.fingerprint ?? null,
        dirty: run.context?.dirty ?? null,
        endCommit: run.context?.endCommit ?? null,
        revisionVerified: run.context?.verified ?? false,
        startedAt: run.startedAt,
        endedAt: run.endedAt,
        exitCode: run.exitCode ?? null,
        signal: run.signal ?? null,
        notices: (run.notices ?? [])
          .slice(0, 20)
          .map((n) => clean(n).slice(0, 500)),
        noticesTruncated:
          (run.notices ?? []).length > 20 ||
          (run.notices ?? []).some((n) => String(n).length > 500),
      });
      intervals.push([stamp(run.startedAt), stamp(run.endedAt) ?? stamp(now)]);
      for (const error of run.errors ?? [])
        add({
          kind: "run error",
          runId: run.id,
          file: "Run scope",
          testId: null,
          title: "Run diagnostics (may cover other files in the command)",
          diagnostic: diagnostic([error]),
        });
    }
  }
  for (const suite of view.suites) {
    const run = map.get(suite.runId);
    if (!run) continue;
    const file = run.files.find((f) => f.file === suite.file),
      tests = run.tests.filter((t) => t.file === suite.file);
    links.push({
      runId: run.id,
      fileId: file?.id ?? null,
      suiteId: suite.id,
      file: suite.file,
    });
    if (
      typeof file?.duration === "number" &&
      Number.isFinite(file.duration) &&
      file.duration >= 0
    ) {
      sum += file.duration;
      knownDurations++;
    }
    for (const e of file?.errors ?? [])
      add({
        kind: "file error",
        runId: run.id,
        file: suite.file,
        testId: null,
        title: "File diagnostics",
        diagnostic: diagnostic([e]),
      });
    for (const test of tests) {
      const kind = outcome(test);
      if (kind in counts) counts[kind]++;
      retries += test.retry || 0;
      if (["failed", "flaky"].includes(kind))
        add({
          kind,
          runId: run.id,
          file: suite.file,
          testId: test.id,
          title: test.titlePath.join(" › "),
          diagnostic: diagnostic(test.errors),
        });
    }
  }
  const suiteCounts = {
    selected: view.total,
    planned: view.suites.length,
    completed: view.completed,
    passed: view.suites.filter((s) => s.status === "passed").length,
    failed: view.suites.filter((s) => s.status === "failed").length,
    skipped: view.suites.filter((s) => s.status === "skipped").length,
    active: view.active.length,
    queued: view.queued,
    interrupted: view.interrupted,
    incomplete: view.incomplete,
    notRun: view.notRun,
    attempts: view.suites.reduce((n, s) => n + s.attempts, 0),
  };
  const status = view.cancelled
    ? "cancelled"
    : view.incomplete || view.interrupted
      ? "incomplete"
      : view.status === "completed"
        ? "completed"
        : "partial";
  const start = stamp(view.createdAt),
    endedAt =
      status === "completed"
        ? metadata.every((r) => r.endedAt)
          ? (metadata
              .map((r) => r.endedAt)
              .sort()
              .at(-1) ?? null)
          : null
        : (view.cancelledAt ?? null),
    end = stamp(endedAt) ?? stamp(now);
  const valid = intervals
    .filter(([a, b]) => a !== null && b !== null)
    .sort((a, b) => a[0] - b[0]);
  let overlapping = false,
    maxEnd = -Infinity;
  for (const [a, b] of valid) {
    if (a < maxEnd) overlapping = true;
    maxEnd = Math.max(maxEnd, b);
  }
  const report = {
    schemaVersion: 1,
    scope: single ? "single run" : "explicit batch",
    id: view.id,
    name: view.name,
    project: view.projectRoot,
    projectTotal: view.projectTotal ?? null,
    generatedAt: now,
    startedAt: view.createdAt,
    endedAt,
    status,
    verification:
      runs.some(
        (r) =>
          r.signal ||
          r.errors?.length ||
          ["failed", "error", "interrupted", "cancelled"].includes(r.status) ||
          (r.exitCode !== null && r.exitCode !== undefined && r.exitCode !== 0),
      ) || counts.failed > 0
        ? "failed"
        : status !== "completed"
          ? "not established"
          : counts.passed + counts.flaky === 0
            ? "no executed tests"
            : runs.length && runs.every((r) => r.exitCode === 0)
              ? "passed"
              : "not established",
    suites: suiteCounts,
    tests: counts,
    retries,
    timing: {
      wallElapsedMs:
        start !== null && end !== null ? Math.max(0, end - start) : null,
      wallScope: single
        ? "Run start through end or report snapshot"
        : "Plan registration through final completion, cancellation or report snapshot; includes waiting between commands",
      summedSuiteDurationMs: sum,
      knownSuiteDurations: knownDurations,
      missingSuiteDurations: view.suites.length - knownDurations,
      overlappingCommands: overlapping,
    },
    selection: view.suites.map((s) => ({
      id: s.id,
      file: s.file,
      status: s.status,
      runId: s.runId,
      attempts: s.attempts,
      captureUnavailable: Boolean(s.captureUnavailable),
    })),
    executions: metadata,
    diagnostics,
    omittedDiagnostics,
    truncatedDiagnostics,
    logs: {
      included: includeLogs,
      scope:
        "Selected file/test console records and explicitly labeled unassigned process output. Process output can cover other command files. Never inferred per-test ownership.",
      entries: includeLogs ? logs : [],
    },
    notice:
      "Captured outcomes only; partial/incomplete suites do not establish final success. Latest planned suite attempt is counted; suite attempts and test retries are separate. Diagnostics are concise, not complete logs. Retention and capture limits apply. Export is local and never shares externally.",
  };
  return report;
}
const text = (value) =>
  clean(value)
    .replace(/[\\`*_{}\[\]<>#|]/g, "\\$&")
    .replace(/\r?\n/g, " ");
const fence = (value) => {
  const s = clean(value),
    n = Math.max(2, ...(s.match(/`+/g) || []).map((x) => x.length)) + 1,
    f = "`".repeat(n);
  return `${f}\n${s}\n${f}`;
};
export function markdownReport(r) {
  const lines = [
    `# ${text(r.name)}`,
    `**${r.status}** · verification: ${r.verification} · ${r.scope} · ${r.id}`,
    `Project: ${text(r.project)}`,
    `Selected scope: ${r.suites.selected ?? "unknown total"} suites (${r.suites.planned} planned entries); project total ${r.projectTotal ?? "unknown"}.`,
    `Started: ${r.startedAt}; ended: ${r.endedAt ?? "not final"}; report: ${r.generatedAt}.`,
    `## Suites`,
    `Completed ${r.suites.completed}; failed ${r.suites.failed}; skipped ${r.suites.skipped}; active ${r.suites.active}; queued ${r.suites.queued}; interrupted ${r.suites.interrupted}; incomplete ${r.suites.incomplete}; not run ${r.suites.notRun}. Suite attempts: ${r.suites.attempts}.`,
    `## Captured test outcomes`,
    Object.entries(r.tests)
      .map(([k, n]) => `${k}: ${n}`)
      .join(" · ") + `. Test retries: ${r.retries}.`,
    `## Timing`,
    `Wall elapsed: ${r.timing.wallElapsedMs ?? "unknown"} ms. ${r.timing.wallScope}.`,
    `Summed native suite duration: ${r.timing.summedSuiteDurationMs} ms from ${r.timing.knownSuiteDurations} suites (${r.timing.missingSuiteDurations} unavailable). ${r.timing.overlappingCommands ? "Commands overlapped. " : ""}Summed durations are not wall-clock elapsed time.`,
    `## Execution context`,
    ...r.executions.map(
      (e) =>
        `${e.runId}: ${text(e.runner)} ${text(e.runnerVersion)}; branch ${text(e.branch ?? "unknown")}; commit ${e.commit ?? "unknown"}; end commit ${e.endCommit ?? "unverified"}; configuration ${e.contextFingerprint ?? "unknown"}; dirty ${e.dirty ?? "unknown"}; native exit ${e.exitCode ?? "unknown"}${e.signal ? `; signal ${e.signal}` : ""}. ${(e.notices ?? []).map(text).join(" ")}${e.noticesTruncated ? " [Capture notices truncated.]" : ""}`,
    ),
    `## Failures and flaky tests`,
    ...r.diagnostics.map(
      (d) =>
        `${text(d.kind)} · ${text(d.file)} · ${text(d.title)}\n\nSource run: ${d.runId}${d.testId ? `; test: ${d.testId}` : ""}\n\n${fence(d.diagnostic)}`,
    ),
    `${r.omittedDiagnostics} additional diagnostics omitted; ${r.truncatedDiagnostics} displayed diagnostics truncated. Open the source run for available full details.`,
    `## Complete planned selection`,
    ...r.selection.map(
      (s) =>
        `- ${text(s.file)} · ${s.status}${s.captureUnavailable ? " (capture unavailable or expired)" : ""} · ${s.attempts} attempts · source run ${s.runId ?? "unavailable"}`,
    ),
    `## Captured logs`,
    r.logs.included
      ? r.logs.scope
      : "Omitted by default; opt in explicitly to include captured output.",
    ...r.logs.entries.map(
      (e) =>
        `${e.runId} · ${text(e.scope)}${e.truncated ? " · truncated" : ""}\n\n${fence(e.text)}`,
    ),
    r.notice,
  ];
  return lines.join("\n\n") + "\n";
}
export function readReport(input, workspace, root = stateRoot()) {
  let view,
    runs = [];
  if (input.batchId) {
    view = batchView(input.batchId, workspace, root);
    for (const id of new Set(view.suites.map((s) => s.runId).filter(Boolean))) {
      try {
        runs.push(readRun(id, workspace, root));
      } catch {
        /* projected retention gaps remain incomplete below */
      }
    }
    for (const s of view.suites)
      if (s.runId && !runs.some((r) => r.id === s.runId)) {
        s.status = "incomplete";
        s.captureUnavailable = true;
        view.status = "waiting";
      }
    view.completed = view.suites.filter((s) =>
      ["passed", "failed", "skipped"].includes(s.status),
    ).length;
    view.incomplete = view.suites.filter(
      (s) => s.status === "incomplete",
    ).length;
    view.interrupted = view.suites.filter(
      (s) => s.status === "interrupted",
    ).length;
    view.active = view.suites.filter((s) => s.status === "running");
  } else {
    const r = readRun(input.runId, workspace, root);
    runs = [r];
    const suites = r.files.map((f, i) => ({
      id: f.id,
      file: f.file,
      runId: r.id,
      status: !r.endedAt
        ? "running"
        : r.signal
          ? "interrupted"
          : !r.totalComplete
            ? "incomplete"
            : f.status === "failed" || f.errors.length
              ? "failed"
              : f.status,
      attempts: 1,
    }));
    view = {
      id: r.id,
      name: "Unit Test Pulse run report",
      projectRoot: r.projectRoot,
      createdAt: r.startedAt,
      total: suites.length,
      completed: suites.filter((s) =>
        ["passed", "failed", "skipped"].includes(s.status),
      ).length,
      queued: 0,
      interrupted: suites.filter((s) => s.status === "interrupted").length,
      incomplete: suites.filter((s) => s.status === "incomplete").length,
      notRun: 0,
      active: suites.filter((s) => s.status === "running"),
      cancelled: false,
      status:
        r.endedAt && r.totalComplete && !r.signal ? "completed" : "waiting",
      suites,
    };
  }
  const logEntries = [];
  let remaining = 20000;
  if (input.includeLogs)
    for (const run of runs) {
      if (remaining <= 0) {
        logEntries.push({
          runId: run.id,
          scope: "Remaining run output omitted at report limit",
          text: "[Report output limit reached.]",
          truncated: true,
        });
        break;
      }
      try {
        const page = readLogs(run.id, workspace, { limit: 100 }, root),
          files = new Set(
            view.suites.filter((s) => s.runId === run.id).map((s) => s.file),
          ),
          fileIds = new Set(
            run.files.filter((f) => files.has(f.file)).map((f) => f.id),
          ),
          testIds = new Set(
            run.tests.filter((t) => files.has(t.file)).map((t) => t.id),
          );
        for (const e of page.entries) {
          if (
            (e.fileId && !fileIds.has(e.fileId)) ||
            (e.testId && !testIds.has(e.testId))
          )
            continue;
          const raw = clean(e.text),
            take = raw.slice(0, remaining);
          remaining -= take.length;
          logEntries.push({
            runId: run.id,
            scope: e.testId
              ? "Runner-attributed selected test output"
              : e.fileId
                ? "Selected file output"
                : "Unassigned process output (whole source command)",
            text: take,
            truncated: Boolean(e.truncated) || take.length < raw.length,
          });
          if (remaining <= 0) break;
        }
        if (page.next !== null)
          logEntries.push({
            runId: run.id,
            scope: "Additional records omitted",
            text: "[Only first 100 captured records were considered.]",
            truncated: true,
          });
      } catch {
        logEntries.push({
          runId: run.id,
          scope: "Output unavailable",
          text: "[Could not read captured output.]",
          truncated: true,
        });
      }
    }
  const document = buildReport(view, runs, {
    single: !input.batchId,
    includeLogs: input.includeLogs,
    logs: logEntries,
  });
  return {
    document,
    markdown: markdownReport(document),
    json: JSON.stringify(document, null, 2),
    status: document.status,
    summary: {
      verification: document.verification,
      suites: `${document.suites.completed} of ${document.suites.selected ?? "unknown"} suites completed · ${document.suites.queued} queued · ${document.suites.interrupted} interrupted · ${document.suites.incomplete} incomplete · ${document.suites.notRun} not run`,
      tests: `${document.tests.passed} passed · ${document.tests.flaky} flaky · ${document.tests.failed} failed · ${document.tests.skipped} skipped · ${document.tests.todo} todo · ${document.retries} test retries`,
      diagnostics: `${document.diagnostics.length} diagnostic entries · ${document.omittedDiagnostics} omitted · ${document.truncatedDiagnostics} shortened. Full captured details remain in their source runs.`,
      timing: `Wall ${timeText(document.timing.wallElapsedMs)} · summed native suites ${timeText(document.timing.summedSuiteDurationMs)} · ${document.timing.missingSuiteDurations} suite timings unavailable${document.timing.overlappingCommands ? " · commands overlapped" : ""}`,
    },
    scope: document.scope,
    generatedAt: document.generatedAt,
    links: document.diagnostics
      .map((d) => ({
        runId: d.runId,
        testId: d.testId,
        title: d.title,
        file: d.file,
        kind: d.kind,
      }))
      .slice(0, 100),
  };
}
export function saveReport(input, workspace, root = stateRoot()) {
  const base = realpathSync(workspace),
    parts = String(input.folder ?? "unit-test-pulse-reports")
      .replace(/\\/g, "/")
      .split("/");
  if (
    isAbsolute(input.folder ?? "") ||
    parts.some((s) => !s || s === "." || s === ".." || !/^[-\w .]+$/.test(s))
  )
    throw Error(
      "Choose a workspace-relative folder using letters, numbers, spaces, dots, underscores or hyphens.",
    );
  let folder = base;
  for (const part of parts) {
    folder = join(folder, part);
    try {
      const st = lstatSync(folder);
      if (st.isSymbolicLink() || !st.isDirectory())
        throw Error(
          "Report destination must be a real folder, not a symlink or file.",
        );
    } catch (e) {
      if (e.code !== "ENOENT") throw e;
      mkdirSync(folder, { mode: 0o700 });
    }
  }
  const result = readReport(input, workspace, root),
    ext = input.format === "json" ? "json" : "md",
    path = join(
      folder,
      `unit-test-pulse-${result.document.id}-${randomBytes(6).toString("hex")}.${ext}`,
    );
  writeFileSync(path, result[ext === "json" ? "json" : "markdown"], {
    flag: "wx",
    mode: 0o600,
  });
  return {
    path: relative(base, path).split("\\").join("/"),
    generatedAt: result.generatedAt,
  };
}
