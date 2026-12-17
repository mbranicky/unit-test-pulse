import { defineRpc } from "@getpaseo/plugin";
import { z } from "zod";
const error = z.object({
  name: z.string().optional(),
  message: z.string().optional(),
  stack: z.string().optional(),
  diff: z.string().optional(),
  actual: z.string().optional(),
  expected: z.string().optional(),
});
export const testSchema = z.object({
  id: z.string(),
  fileId: z.string(),
  file: z.string(),
  project: z.string(),
  title: z.string(),
  titlePath: z.array(z.string()),
  status: z.string(),
  nativeStatus: z.string().optional(),
  duration: z.number().nullable(),
  retry: z.number(),
  errors: z.array(error),
  location: z
    .object({ line: z.number(), column: z.number() })
    .nullable()
    .optional(),
});
const fileSchema = z.object({
  observedStartedAt: z.string().nullable().optional(),
  observedEndedAt: z.string().nullable().optional(),
  id: z.string(),
  file: z.string(),
  project: z.string(),
  status: z.string(),
  total: z.number(),
  completed: z.number(),
  failed: z.number(),
  duration: z.number().nullable(),
  errors: z.array(error),
});
export const runSchema = z.object({
  rerunContext: z
    .object({ available: z.boolean(), reason: z.string().nullable() })
    .optional(),
  context: z
    .object({
      fingerprint: z.string().nullable(),
      branch: z.string().nullable(),
      commit: z.string().nullable(),
      dirty: z.boolean().nullable(),
      notice: z.string(),
      verified: z.boolean().optional(),
      endCommit: z.string().nullable().optional(),
      endDirty: z.boolean().nullable().optional(),
      endFingerprint: z.string().nullable().optional(),
    })
    .optional(),
  rerunOf: z.string().nullable().optional(),
  lastProgressAt: z.string().nullable().optional(),
  rerunJob: z.string().nullable().optional(),
  schemaVersion: z.literal(1),
  id: z.string(),
  sessionId: z.string(),
  cycle: z.number(),
  runner: z.string(),
  runnerVersion: z.string(),
  projectRoot: z.string(),
  workspaceRoot: z.string(),
  mode: z.string(),
  status: z.string(),
  watching: z.boolean(),
  startedAt: z.string(),
  updatedAt: z.string(),
  endedAt: z.string().nullable(),
  exitCode: z.number().nullable(),
  signal: z.string().nullable(),
  totalComplete: z.boolean(),
  total: z.number(),
  completed: z.number(),
  passed: z.number(),
  failed: z.number(),
  flaky: z.number(),
  skipped: z.number(),
  todo: z.number(),
  cancelled: z.number(),
  running: z.number(),
  queued: z.number(),
  retries: z.number(),
  errors: z.array(error),
  notices: z.array(z.string()),
  tests: z.array(testSchema),
  files: z.array(fileSchema),
});
export type PulseRun = z.infer<typeof runSchema>;
export type PulseTest = z.infer<typeof testSchema>;
export type PulseFile = z.infer<typeof fileSchema>;
const workspace = z.object({ workspaceId: z.string().min(1) });
const identity = workspace.extend({
  runId: z.string().regex(/^[a-f0-9]{32}$/),
});
export const FILE_PAGE_SIZE = 25;
export const TEST_PAGE_SIZE = 200;
export const dashboard = defineRpc({
  name: "dashboard.read",
  input: workspace.extend({
    runId: z.string().optional(),
    filter: z.enum(["all", "failed", "flaky", "skipped"]).default("all"),
    search: z.string().max(500).default(""),
    offset: z.number().int().min(0).default(0),
    fileId: z.string().optional(),
  }),
  output: z.object({
    runs: z.array(runSchema),
    selectedId: z.string().nullable(),
    serverNow: z.string(),
    activeFiles: z.array(fileSchema),
    categoryCounts: z.object({
      all: z.number(),
      failed: z.number(),
      flaky: z.number(),
      skipped: z.number(),
      complete: z.boolean(),
    }),
    matching: z.number(),
    matchingFiles: z.number(),
    next: z.number().nullable(),
    notices: z.array(z.string()),
    helper: z.string().nullable(),
  }),
});
export const briefs = defineRpc({
  name: "dashboard.briefs",
  input: z.object({ workspaceIds: z.array(z.string()).max(200) }),
  output: z.object({
    workspaces: z.record(
      z.string(),
      z.object({ status: z.string(), running: z.number(), label: z.string() }),
    ),
  }),
});
export const logs = defineRpc({
  name: "logs.read",
  input: identity.extend({
    cursor: z.number().int().min(0).default(0),
    tail: z.boolean().default(false),
    testId: z.string().optional(),
    fileId: z.string().optional(),
    stream: z.enum(["console", "stdout", "stderr"]).optional(),
    search: z.string().max(500).default(""),
  }),
  output: z.object({
    entries: z.array(
      z.object({
        sequence: z.number(),
        receivedAt: z.string(),
        text: z.string(),
        stream: z.string(),
        level: z.string().nullable().optional(),
        testId: z.string().optional(),
        fileId: z.string().optional(),
        truncated: z.boolean().optional(),
      }),
    ),
    next: z.number().nullable(),
  }),
});
export const sourcePreviewSchema = z.object({
  file: z.string(),
  text: z.string().max(1024 * 1024),
  spans: z
    .array(
      z.tuple([
        z.number().int().nonnegative(),
        z.number().int().positive(),
        z.enum([
          "keyword",
          "type",
          "call",
          "test",
          "string",
          "number",
          "comment",
        ]),
      ]),
    )
    .max(2500)
    .optional(),
});
export type SourcePreviewData = z.infer<typeof sourcePreviewSchema>;
export const diagnostics = defineRpc({
  name: "diagnostics.read",
  input: identity.extend({
    testId: z.string().optional(),
    fileId: z.string().optional(),
  }),
  output: z.object({
    text: z.string(),
    source: sourcePreviewSchema
      .extend({
        startLine: z.number().int().positive(),
        endLine: z.number().int().positive(),
      })
      .optional(),
    sourceNotice: z.string().optional(),
    sourceFile: z.string().optional(),
  }),
});
export const specSource = defineRpc({
  name: "source.read",
  input: identity.extend({ file: z.string().min(1).max(4096) }),
  output: sourcePreviewSchema,
});
const skillState = z.enum(["missing", "current", "outdated", "foreign"]);
const skillResult = z.object({
  state: skillState,
  targets: z.array(z.object({ path: z.string(), state: skillState })),
});
export const skillStatus = defineRpc({
  name: "skill.status",
  input: z.object({}),
  output: skillResult,
});
export const installSkill = defineRpc({
  name: "skill.install",
  input: z.object({}),
  output: skillResult,
});

const batchSuite = z.object({
  id: z.string(),
  file: z.string(),
  position: z.number(),
  status: z.string(),
  runId: z.string().nullable(),
  fileId: z.string().nullable(),
  attempts: z.number(),
});
export const batches = defineRpc({
  name: "batch.read",
  input: workspace.extend({ batchId: z.string().optional() }),
  output: z.object({
    batches: z.array(z.object({ id: z.string(), name: z.string() })),
    selected: z
      .object({
        id: z.string(),
        name: z.string(),
        status: z.string(),
        total: z.number().nullable(),
        projectTotal: z.number().nullable(),
        completed: z.number(),
        queued: z.number(),
        interrupted: z.number(),
        incomplete: z.number(),
        notRun: z.number(),
        active: z.array(batchSuite),
        suites: z.array(batchSuite),
      })
      .nullable(),
  }),
});

const runIdentity = z.object({
  id: z.string(),
  startedAt: z.string(),
  branch: z.string().nullable(),
  commit: z.string().nullable(),
  dirty: z.boolean().nullable(),
  status: z.string(),
  runner: z.string(),
  runnerVersion: z.string(),
  mode: z.string(),
  files: z.array(z.string()),
  filesKnown: z.boolean(),
  passed: z.number(),
  failed: z.number(),
  flaky: z.number(),
  compatible: z.boolean(),
});
export const comparison = defineRpc({
  name: "comparison.read",
  input: identity.extend({
    baselineId: z.string().optional(),
    includeChoices: z.boolean().default(false),
    offset: z.number().int().min(0).default(0),
  }),
  output: z.object({
    current: runIdentity,
    baseline: runIdentity.nullable(),
    baselines: z.array(runIdentity),
    reason: z.string().nullable(),
    notice: z.string(),
    counts: z.object({
      newFailure: z.number(),
      persistentFailure: z.number(),
      fixed: z.number(),
      retryRecovery: z.number(),
      excluded: z.number(),
    }),
    changes: z.array(
      z.object({
        kind: z.string(),
        testId: z.string(),
        fileId: z.string(),
        file: z.string(),
        title: z.string(),
        runId: z.string(),
        baselineTestId: z.string().optional(),
        project: z.string().optional(),
        currentStatus: z.string().optional(),
        baselineStatus: z.string().optional(),
      }),
    ),
    excluded: z.array(
      z.object({ file: z.string(), title: z.string(), reason: z.string() }),
    ),
    next: z.number().nullable(),
  }),
});

const rerunSelectionInput = identity.extend({
  kind: z.enum(["failed", "flaky"]).default("failed"),
  testId: z.string().optional(),
  fileId: z.string().optional(),
  fileFallback: z.boolean().default(false),
});
const rerunJob = z.object({
  id: z.string(),
  status: z.string(),
  sourceRunId: z.string(),
  runIds: z.array(z.string()),
  exits: z.array(z.number()),
  error: z.string().nullable(),
});
export const rerunPrepare = defineRpc({
  name: "rerun.prepare",
  input: rerunSelectionInput,
  output: z.object({
    reason: z.string().nullable(),
    requiresFileFallback: z.boolean(),
    sourceRunId: z.string(),
    runner: z.string(),
    runnerVersion: z.string(),
    projectRoot: z.string(),
    notice: z.string(),
    configurationChanged: z.boolean().optional(),
    commands: z.array(
      z.object({
        file: z.string(),
        args: z.array(z.string()),
        scope: z.string(),
        knownTests: z.number().optional(),
        selectedTests: z.number().optional(),
      }),
    ),
  }),
});
export const rerunStart = defineRpc({
  name: "rerun.start",
  input: rerunSelectionInput,
  output: rerunJob,
});
export const rerunStatus = defineRpc({
  name: "rerun.status",
  input: workspace.extend({ jobId: z.string() }),
  output: rerunJob,
});
export const rerunCancel = defineRpc({
  name: "rerun.cancel",
  input: workspace.extend({ jobId: z.string() }),
  output: rerunJob,
});

export const failureTarget = z.object({
  id: z.string(),
  kind: z.enum(["file", "test", "run"]),
  fileId: z.string().nullable(),
  testId: z.string().nullable(),
  file: z.string(),
  title: z.string(),
  testOffset: z.number(),
});
export type FailureTarget = z.infer<typeof failureTarget>;
export const failures = defineRpc({
  name: "failures.read",
  input: workspace.extend({
    runId: z.string(),
    fileId: z.string().optional(),
    search: z.string().max(500).default(""),
  }),
  output: z.object({ targets: z.array(failureTarget) }),
});

export const testHistory = defineRpc({
  name: "history.read",
  input: identity.extend({
    testId: z.string(),
    offset: z.number().int().min(0).default(0),
  }),
  output: z.object({
    reason: z.string().nullable(),
    notice: z.string(),
    currentStatus: z.string(),
    cohorts: z.array(
      z.object({
        key: z.string(),
        label: z.string(),
        known: z.boolean(),
        total: z.number(),
        cleanPass: z.number(),
        retryPass: z.number(),
        failed: z.number(),
        intermittent: z.boolean(),
      }),
    ),
    executions: z.array(
      z.object({
        runId: z.string(),
        testId: z.string(),
        startedAt: z.string(),
        cohort: z.string(),
        kind: z.string(),
        retry: z.number(),
        diagnostic: z.string().nullable(),
      }),
    ),
    excluded: z.array(z.object({ runId: z.string(), reason: z.string() })),
    excludedCount: z.number(),
    next: z.number().nullable(),
  }),
});

const reportScope = workspace.extend({
  batchId: z.string().optional(),
  runId: z.string().optional(),
  includeLogs: z.boolean().default(false),
});
const validReportScope = (v: { batchId?: string; runId?: string }) =>
  Boolean(v.batchId) !== Boolean(v.runId);
export const batchReport = defineRpc({
  name: "report.read",
  input: reportScope.refine(
    validReportScope,
    "Select exactly one batch or run.",
  ),
  output: z.object({
    markdown: z.string(),
    json: z.string(),
    summary: z.object({
      verification: z.string(),
      diagnostics: z.string(),
      suites: z.string(),
      tests: z.string(),
      timing: z.string(),
    }),
    status: z.string(),
    scope: z.string(),
    generatedAt: z.string(),
    links: z.array(
      z.object({
        runId: z.string(),
        testId: z.string().nullable(),
        title: z.string(),
        file: z.string(),
        kind: z.string(),
      }),
    ),
  }),
});
export const saveBatchReport = defineRpc({
  name: "report.save",
  input: reportScope
    .extend({
      format: z.enum(["markdown", "json"]),
      folder: z.string().min(1).max(500),
    })
    .refine(validReportScope, "Select exactly one batch or run."),
  output: z.object({ path: z.string(), generatedAt: z.string() }),
});
