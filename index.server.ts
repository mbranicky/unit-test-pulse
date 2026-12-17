import { relative } from "node:path";
import { replayContext } from "./server/replay.mjs";
import type { PluginServerContext } from "@getpaseo/plugin/server";
import {
  dashboard,
  failures,
  rerunPrepare,
  rerunStart,
  rerunStatus,
  rerunCancel,
  comparison,
  testHistory,
  batches,
  batchReport,
  saveBatchReport,
  FILE_PAGE_SIZE,
  TEST_PAGE_SIZE,
  briefs,
  diagnostics,
  logs,
  specSource,
  skillStatus,
  installSkill,
} from "./shared/rpc";
import { listRuns, readRun, readLogs } from "./server/store.mjs";
import { readSource } from "./server/source.mjs";
import { highlight } from "./server/highlight.mjs";
import { loadParser, readTestSource } from "./server/test-source.mjs";
import { failureText } from "./server/report.mjs";
import { installHelper, findPluginDirectory } from "./server/runtime";
import {
  skillStatus as readSkill,
  installSkill as linkSkill,
} from "./server/skill.mjs";
export default function contribute(server: PluginServerContext) {
  let helper: string | null = null,
    helperError: string | null = null;
  void installHelper()
    .then((path) => {
      helper = path;
    })
    .catch((error) => {
      helperError = error.message;
    });
  async function directory(paseo: any, id: string) {
    const workspace = await paseo.workspaces.ref(id).refresh();
    const path = workspace?.workspaceDirectory || workspace?.projectRootPath;
    if (!path) throw new Error("The selected workspace is unavailable.");
    return path;
  }
  const briefError = (error: any) => ({
    ...error,
    message: error.message?.slice(0, 4000),
    stack: undefined,
    diff: undefined,
    actual: undefined,
    expected: undefined,
  });
  let rerunManager: any, rerunManagerPromise: Promise<any> | undefined;
  async function manager() {
    rerunManagerPromise ??= import("./server/rerun.mjs").then(
      ({ createRerunManager }) =>
        (rerunManager = createRerunManager({
          helper: async () => helper || (await installHelper()),
        })),
    );
    return rerunManagerPromise;
  }
  server.handle(failures, async (input, { paseo }) => {
    const { failureTargets } = await import("./server/failures.mjs");
    return {
      targets: failureTargets(
        readRun(input.runId, await directory(paseo, input.workspaceId)),
        input,
      ),
    };
  });
  server.handle(rerunPrepare, async (input, { paseo }) => {
    const { prepareRerun } = await import("./server/rerun.mjs");
    const workspace = await directory(paseo, input.workspaceId);
    return prepareRerun(readRun(input.runId, workspace), input);
  });
  server.handle(rerunStart, async (input, { paseo }) => {
    const workspace = await directory(paseo, input.workspaceId);
    return (await manager()).start(
      readRun(input.runId, workspace),
      input,
      workspace,
    );
  });
  server.handle(rerunStatus, async (input, { paseo }) =>
    (await manager()).status(
      input.jobId,
      await directory(paseo, input.workspaceId),
    ),
  );
  server.handle(rerunCancel, async (input, { paseo }) =>
    (await manager()).cancel(
      input.jobId,
      await directory(paseo, input.workspaceId),
    ),
  );
  server.handle(testHistory, async (input, { paseo }) => {
    const { testHistory: build } = await import("./server/history.mjs"),
      workspace = await directory(paseo, input.workspaceId),
      current = readRun(input.runId, workspace),
      history = listRuns(workspace);
    const candidates = history.runs.filter(
        (r: any) => r.id === current.id || r.startedAt <= current.startedAt,
      ),
      runs: any[] = [],
      unavailable: any[] = [];
    for (const r of candidates) {
      if (r.projectRoot !== current.projectRoot) continue;
      try {
        runs.push(readRun(r.id, workspace));
      } catch {
        unavailable.push({
          runId: r.id,
          reason: "Retained result unavailable or expired during reading.",
        });
      }
    }
    const result = build(current, input.testId, runs),
      excluded = [...result.excluded, ...unavailable];
    return {
      ...result,
      notice:
        result.notice +
        (history.notices.length
          ? " Some saved history could not be read."
          : ""),
      executions: result.executions.slice(input.offset, input.offset + 20),
      excluded: excluded.slice(0, 100),
      excludedCount: excluded.length,
      next:
        input.offset + 20 < result.executions.length ? input.offset + 20 : null,
    };
  });
  server.handle(comparison, async (input, { paseo }) => {
    const { compareRuns, contextCompatibility } =
      await import("./server/compare.mjs");
    const workspace = await directory(paseo, input.workspaceId),
      current = readRun(input.runId, workspace),
      { runs } = listRuns(workspace);
    const candidates = runs.filter(
      (r: any) =>
        r.id !== current.id &&
        r.startedAt < current.startedAt &&
        r.projectRoot === current.projectRoot &&
        r.runner === current.runner,
    );
    const picked = input.baselineId
      ? candidates.find((r: any) => r.id === input.baselineId)
      : candidates.find(
          (r: any) =>
            !contextCompatibility(current, r) &&
            r.endedAt &&
            r.totalComplete &&
            !r.signal,
        );
    const ident = (r: any, full = false) => ({
      id: r.id,
      startedAt: r.startedAt,
      branch: r.context?.branch ?? null,
      commit: r.context?.commit ?? null,
      dirty: r.context?.dirty ?? null,
      status: r.status,
      runner: r.runner,
      runnerVersion: r.runnerVersion,
      mode: r.mode,
      files: [
        ...new Set<string>(
          (full
            ? r.files
            : (r.comparisonFiles || []).map((file: string) => ({ file }))
          ).map(
            (f: { file: string; project?: string }) =>
              `${relative(r.projectRoot, f.file).replace(/\\/g, "/")}${f.project ? " · " + f.project : ""}`,
          ),
        ),
      ],
      filesKnown: full || Array.isArray(r.comparisonFiles),
      passed: r.passed ?? 0,
      failed: r.failed ?? 0,
      flaky: r.flaky ?? 0,
      compatible: !contextCompatibility(current, r),
    });
    const baseline = picked ? readRun(picked.id, workspace) : null;
    const result = baseline
      ? compareRuns(current, baseline)
      : {
          reason: input.baselineId
            ? "The selected baseline is unavailable or not earlier than this run."
            : "No previous comparable run is retained. New runs capture command/configuration context.",
          notice:
            "History is limited to retained runs. Environment values are not recorded.",
          counts: {
            newFailure: 0,
            persistentFailure: 0,
            fixed: 0,
            retryRecovery: 0,
            excluded: 0,
          },
          changes: [],
          excluded: [],
        };
    return {
      ...result,
      current: ident(current, true),
      baseline: baseline ? ident(baseline, true) : null,
      baselines: candidates.map((r: any) => {
        if (input.includeChoices && !Array.isArray(r.comparisonFiles)) {
          try {
            return ident(readRun(r.id, workspace), true);
          } catch {
            /* Retention may remove a candidate while the picker is open. */
          }
        }
        return ident(r);
      }),
      changes: result.changes
        .slice(input.offset, input.offset + 100)
        .map((c) => ({
          ...c,
          file: relative(current.projectRoot, c.file).replace(/\\/g, "/"),
        })),
      excluded: result.excluded.slice(0, 100),
      next:
        input.offset + 100 < result.changes.length ? input.offset + 100 : null,
    };
  });
  server.handle(batchReport, async (input, { paseo }) => {
    const { readReport } = await import("./server/batch-report.mjs");
    return readReport(input, await directory(paseo, input.workspaceId));
  });
  server.handle(saveBatchReport, async (input, { paseo }) => {
    const { saveReport } = await import("./server/batch-report.mjs");
    return saveReport(input, await directory(paseo, input.workspaceId));
  });
  server.handle(batches, async (input, { paseo }) => {
    const { listBatches, batchView } = await import("./server/batch.mjs");
    const workspace = await directory(paseo, input.workspaceId),
      plans = listBatches(workspace);
    const id = input.batchId || plans[0]?.id;
    return {
      batches: plans.map((p: any) => ({ id: p.id, name: p.name })),
      selected: id ? batchView(id, workspace) : null,
    };
  });
  server.handle(dashboard, async (input, { paseo }) => {
    const workspace = await directory(paseo, input.workspaceId);
    const { runs, notices } = listRuns(workspace);
    const picked = runs.find((run: any) => run.id === input.runId) || runs[0];
    const selected = picked ? readRun(picked.id, workspace) : undefined;
    // Aggregate the complete scoped collection before category filtering or paging.
    const scoped = (selected?.tests || []).filter(
      (t: any) =>
        (!input.fileId || t.fileId === input.fileId) &&
        `${t.file} ${t.project} ${t.titlePath.join(" ")}`
          .toLowerCase()
          .includes(input.search.toLowerCase()),
    );
    const categoryCounts = {
      all: scoped.length,
      failed: scoped.filter((t: any) => t.status === "failed").length,
      flaky: scoped.filter((t: any) => t.status === "passed" && t.retry > 0)
        .length,
      skipped: scoped.filter((t: any) => ["skipped", "todo"].includes(t.status))
        .length,
      complete: Boolean(selected?.totalComplete),
    };
    const matching =
      scoped
        .filter(
          (t: any) =>
            input.filter === "all" ||
            (input.filter === "failed"
              ? t.status === "failed"
              : input.filter === "flaky"
                ? t.status === "passed" && t.retry > 0
                : ["skipped", "todo"].includes(t.status)),
        )
        .sort(
          (a: any, b: any) =>
            (({ running: 0, failed: 1, queued: 2 })[a.status as string] ?? 3) -
            ({ running: 0, failed: 1, queued: 2 }[b.status as string] ?? 3),
        ) || [];
    // Page the units the list actually displays. Keep a separate test page
    // when a user focuses one file, and bound inline test payloads in both modes.
    const matchingFileIds = new Set(matching.map((test: any) => test.fileId));
    const search = input.search.toLowerCase();
    const fileRank = (status: string) =>
      status === "running" ? 0 : ["failed", "error"].includes(status) ? 1 : 2;
    const matchingFiles = (selected?.files || [])
      .filter(
        (file: any) =>
          (!input.fileId || file.id === input.fileId) &&
          (input.filter !== "failed" ||
            file.failed > 0 ||
            file.errors.length > 0) &&
          (input.filter === "all" ||
            input.filter === "failed" ||
            matchingFileIds.has(file.id)) &&
          (!search ||
            `${file.file} ${file.project}`.toLowerCase().includes(search) ||
            matchingFileIds.has(file.id)),
      )
      .sort((a: any, b: any) => fileRank(a.status) - fileRank(b.status));
    const pageSize = input.fileId ? TEST_PAGE_SIZE : FILE_PAGE_SIZE;
    const pageFiles = input.fileId
      ? matchingFiles
      : matchingFiles.slice(input.offset, input.offset + pageSize);
    const pageFileIds = new Set(pageFiles.map((file: any) => file.id));
    const pageTests = input.fileId
      ? matching.slice(input.offset, input.offset + pageSize)
      : matching
          .filter((test: any) => pageFileIds.has(test.fileId))
          .slice(0, TEST_PAGE_SIZE);
    const itemCount = input.fileId ? matching.length : matchingFiles.length;
    const visible = runs.slice(0, 30);
    if (selected && !visible.some((run: any) => run.id === selected.id))
      visible.push(selected);
    return {
      runs: visible.map((brief: any) => {
        const run = brief.id === selected?.id ? selected : brief;
        return {
          ...run,
          rerunContext: replayContext(run),
          errors: run.errors.map(briefError),
          files:
            run === selected
              ? pageFiles.map((f: any) => ({
                  ...f,
                  errors: f.errors.map(briefError),
                }))
              : [],
          tests:
            run === selected
              ? pageTests.map((t: any) => ({
                  ...t,
                  errors: t.errors.map(briefError),
                }))
              : [],
        };
      }),
      selectedId: selected?.id || null,
      serverNow: new Date().toISOString(),
      activeFiles: (selected?.files || [])
        .filter((f: any) => f.status === "running")
        .map((f: any) => ({ ...f, errors: f.errors.map(briefError) })),
      categoryCounts,
      matching: matching.length,
      matchingFiles: matchingFiles.length,
      next:
        input.offset + pageSize < itemCount ? input.offset + pageSize : null,
      notices: [...notices, ...(helperError ? [helperError] : [])],
      helper,
    };
  });
  server.handle(briefs, async (input, { paseo }) => {
    const workspaces: Record<
      string,
      { status: string; running: number; label: string }
    > = {};
    for (const id of input.workspaceIds) {
      try {
        const { runs } = listRuns(await directory(paseo, id));
        const active = runs.filter(
          (r: any) => !r.endedAt && ["running", "starting"].includes(r.status),
        );
        const run =
          active[0] ||
          runs.find((r: any) => r.watching) ||
          runs.find(
            (r: any) =>
              r.endedAt && Date.now() - Date.parse(r.endedAt) < 120000,
          );
        if (run)
          workspaces[id] = {
            status: run.status,
            running: active.length,
            label:
              active.length > 1
                ? `Unit tests · ${active.length} runs`
                : run.watching && run.endedAt
                  ? `Unit tests · watching · ${run.status}`
                  : `Unit tests · ${run.completed}${run.totalComplete ? `/${run.total}` : " known"} · ${run.failed ? "failed" : run.status}`,
          };
      } catch {
        /* A workspace may disappear during polling. */
      }
    }
    return { workspaces };
  });
  server.handle(logs, async (input, { paseo }) =>
    readLogs(input.runId, await directory(paseo, input.workspaceId), input),
  );
  server.handle(diagnostics, async (input, { paseo }) => {
    const workspace = await directory(paseo, input.workspaceId);
    const run = readRun(input.runId, workspace);
    const page = readLogs(input.runId, workspace, {
      testId: input.testId,
      fileId: input.fileId,
      limit: 20,
    });
    const output = page.entries
      .map((entry: any) => `[${entry.stream}] ${entry.text}`)
      .join("\n")
      .slice(0, 32768);
    let source, sourceNotice;
    const sourceFile = input.testId
      ? run.tests.find((test: any) => test.id === input.testId)?.file
      : undefined;
    if (input.testId) {
      try {
        const pluginDirectory = await findPluginDirectory();
        const snippet = await readTestSource(
          run,
          input.testId,
          workspace,
          pluginDirectory,
        );
        source = highlight(snippet, () => loadParser(pluginDirectory));
      } catch (error) {
        sourceNotice = `Test source unavailable: ${error instanceof Error ? error.message : String(error)}`;
      }
    }
    return {
      source,
      sourceNotice,
      sourceFile,
      text:
        failureText(run, input) +
        (output
          ? `\n\n## Captured output excerpt (up to 20 records / 32 KiB)\n${output}\nOpen Logs for the captured stream and any further records.`
          : "\n\nNo captured output at this scope. Open Run details → Output for unassigned process output."),
    };
  });
  server.handle(specSource, async (input, { paseo }) => {
    const workspace = await directory(paseo, input.workspaceId);
    const source = await readSource(
      readRun(input.runId, workspace),
      input.file,
      workspace,
    );
    const pluginDirectory = await findPluginDirectory().catch(() => undefined);
    return pluginDirectory
      ? highlight(source, () => loadParser(pluginDirectory))
      : source;
  });
  server.handle(skillStatus, async () =>
    readSkill(await findPluginDirectory()),
  );
  server.handle(installSkill, async () =>
    linkSkill(await findPluginDirectory()),
  );
  return () => {};
  return async () => {
    await (await rerunManagerPromise)?.dispose();
  };
}
