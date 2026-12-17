import * as highlightHelpers from "../server/highlight.mjs";
import * as compareHelpers from "../server/compare.mjs";
import * as replayHelpers from "../server/replay.mjs";
import * as activityHelpers from "../shared/activity.mjs";
import * as failureHelpers from "../server/failures.mjs";
import test from "node:test";
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { createRequire } from "node:module";
import vm from "node:vm";
import React from "react";
import TestRenderer, { act } from "react-test-renderer";
import ts from "typescript";

globalThis.IS_REACT_ACT_ENVIRONMENT = true;
const require = createRequire(import.meta.url);
const { QueryClient, QueryClientProvider } = require("@tanstack/react-query");
// Use the real RPC contracts and schemas, panel, controls, query lifecycle,
// file cards and server handler. Only host widgets and persisted storage are replaced.
const contracts = load("../shared/rpc.ts", {
  "@getpaseo/plugin": { defineRpc: (contract) => contract },
});

function load(path, overrides) {
  const module = { exports: {} };
  vm.runInNewContext(
    ts.transpileModule(readFileSync(new URL(path, import.meta.url), "utf8"), {
      compilerOptions: {
        target: ts.ScriptTarget.ES2022,
        module: ts.ModuleKind.CommonJS,
        jsx: ts.JsxEmit.ReactJSX,
      },
    }).outputText,
    {
      module,
      exports: module.exports,
      setInterval,
      clearInterval,
      require(name) {
        return Object.hasOwn(overrides, name) ? overrides[name] : require(name);
      },
    },
  );
  return module.exports;
}
const native = {
  View: "View",
  Text: "Text",
  TextInput: "TextInput",
  Pressable: "Pressable",
  ActivityIndicator: "ActivityIndicator",
};
const host = {
  ScrollView: "ScrollView",
  Icon: "Icon",
  copyText: async () => {},
  useToast: () => ({ show() {}, error() {} }),
};
const ui = load("../client/ui.tsx", {
  "react-native": native,
  "@getpaseo/plugin/client/react-native": host,
});
const { FileGroup } = load("../client/file-group.tsx", {
  "react-native": native,
  "@getpaseo/plugin/client/react-native": host,
  "./ui": ui,
  "./test-row": { TestRow: "TestRow" },
});

function fixture(count = 425, singleFile = false) {
  const files = Array.from({ length: singleFile ? 1 : count }, (_, i) => ({
    id: `file-${i}`,
    file: `/project/spec-${i}.test.ts`,
    project: "",
    status: "passed",
    total: singleFile ? count : 1,
    completed: singleFile ? count : 1,
    failed: 0,
    errors: [],
    duration: 1,
  }));
  const tests = Array.from({ length: count }, (_, i) => ({
    id: `test-${i}`,
    fileId: singleFile ? "file-0" : `file-${i}`,
    file: files[singleFile ? 0 : i].file,
    project: "",
    duration: null,
    title: `case-${i}`,
    titlePath: [`case-${i}`],
    status: "passed",
    retry: 0,
    errors: [],
  }));
  return {
    id: "run-1",
    schemaVersion: 1,
    sessionId: "session-1",
    cycle: 1,
    runner: "node",
    runnerVersion: process.versions.node,
    workspaceRoot: "/project",
    mode: "run",
    watching: false,
    totalComplete: true,
    exitCode: 0,
    signal: null,
    total: count,
    completed: count,
    passed: count,
    failed: 0,
    flaky: 0,
    skipped: 0,
    todo: 0,
    cancelled: 0,
    running: 0,
    queued: 0,
    retries: 0,
    projectRoot: "/project",
    status: "passed",
    startedAt: new Date().toISOString(),
    updatedAt: new Date().toISOString(),
    endedAt: new Date().toISOString(),
    tests,
    files,
    errors: [],
    notices: [],
  };
}
async function render(t, run = fixture()) {
  const state = { runs: [run], exports: [] },
    requests = [],
    diagnosticRequests = [],
    sourceRequests = [],
    handlers = new Map();
  const contribute = load("../index.server.ts", {
    "./shared/rpc": contracts,
    "./server/store.mjs": {
      listRuns: () => ({ runs: state.runs, notices: [] }),
      readRun: (id) => state.runs.find((r) => r.id === id),
    },
    "./server/failures.mjs": failureHelpers,
    "./server/replay.mjs": replayHelpers,
    "./server/compare.mjs": compareHelpers,
    "./server/source.mjs": {},
    "./server/test-source.mjs": {},
    "./server/highlight.mjs": highlightHelpers,
    "./server/report.mjs": {},
    "./server/runtime": {
      installHelper: async () => "/helper",
      findPluginDirectory: async () => "/plugin",
    },
    "./server/skill.mjs": {},
  }).default;
  contribute({
    handle: (contract, handler) => handlers.set(contract, handler),
  });
  const rpc = async (input) => {
    requests.push({ ...input });
    const result = await handlers.get(contracts.dashboard)(
      contracts.dashboard.input.parse(input),
      {
        paseo: {
          workspaces: {
            ref: () => ({
              refresh: async () => ({ workspaceDirectory: "/project" }),
            }),
          },
        },
      },
    );
    return contracts.dashboard.output.parse(result);
  };
  const failureRpc = async (input) => {
    await new Promise((resolve) => setTimeout(resolve, 25));
    return contracts.failures.output.parse(
      await handlers.get(contracts.failures)(
        contracts.failures.input.parse(input),
        {
          paseo: {
            workspaces: {
              ref: () => ({
                refresh: async () => ({ workspaceDirectory: "/project" }),
              }),
            },
          },
        },
      ),
    );
  };
  const { FailureNavigator } = load("../client/failure-navigator.tsx", {
    "react-native": native,
    "@getpaseo/plugin/client": { useRpc: () => failureRpc },
    "../shared/rpc": contracts,
    "./ui": ui,
    "./report-controls": {
      ReportControls: (props) => React.createElement("ReportControls", props),
    },
  });
  const { PulsePanel } = load("../client/panel.tsx", {
    "react-native": native,
    "@getpaseo/plugin/client/react-native": host,
    "@getpaseo/plugin/client": {
      useRpc: (contract) =>
        contract === contracts.dashboard
          ? rpc
          : contract === contracts.diagnostics
            ? async (input) => {
                diagnosticRequests.push(input);
                return state.report
                  ? await state.report(input)
                  : { text: "Captured diagnostics" };
              }
            : contract === contracts.specSource
              ? async (input) => {
                  sourceRequests.push(input);
                  return {
                    file: input.file,
                    text: "Current source for " + input.runId,
                  };
                }
              : async () => ({}),
    },
    "../shared/rpc": contracts,
    "./ui": ui,
    "./report-controls": {
      ReportControls: (props) => React.createElement("ReportControls", props),
    },
    "./file-group": { FileGroup },
    "./test-history": {
      TestHistory: (props) =>
        React.createElement("TestHistory", props, props.renderActions?.(null)),
    },
    "./activity-summary": {
      ActivitySummary: (props) =>
        React.createElement("ActivitySummary", { run: props.run }),
    },
    "../shared/activity.mjs": activityHelpers,
    "./failure-navigator": { FailureNavigator },
    "./rerun-controls": {
      RerunControls: (props) => React.createElement("RerunControls", props),
    },
    "./run-comparison": {
      RunComparison: (props) => React.createElement("RunComparison", props),
    },
    "./batch-progress": { BatchProgress: () => null },
    "./setup": { AgentSetup: () => null },
    "./run-summary": { RunSummary: () => null },
    "./detail-modal": {
      DetailModal: (props) =>
        React.createElement("DetailModal", {
          title: props.title,
          open: props.open,
          close: props.close,
          children: props.open ? props.children : null,
        }),
    },
    "./source-preview": {
      SourcePreview: (props) => React.createElement("SourcePreview", props),
    },
    "./log-viewer": {},
  });
  const queryClient = new QueryClient({
    defaultOptions: { queries: { retry: false, gcTime: Infinity } },
  });
  let renderer;
  await act(async () => {
    renderer = TestRenderer.create(
      React.createElement(
        QueryClientProvider,
        { client: queryClient },
        React.createElement(PulsePanel, {
          theme: { colors: {} },
          host: { id: "host-1" },
          workspaceId: "workspace-1",
          layout: {},
          onSettings() {},
          onRevealExport: (path) => state.exports.push(path),
        }),
      ),
    );
  });
  t.after(async () => {
    await act(async () => renderer.unmount());
    queryClient.clear();
  });
  async function settle(
    predicate = () =>
      queryClient.isFetching() === 0 &&
      renderer.root.findAllByType(FileGroup).length > 0,
  ) {
    for (let i = 0; i < 100; i++) {
      await act(async () => {
        await new Promise((resolve) => setTimeout(resolve, 5));
      });
      if (predicate()) return;
    }
    assert.fail("Panel did not settle after its dashboard response");
  }
  await settle();
  const buttons = (label) =>
    renderer.root
      .findAllByType("Pressable")
      .filter(
        (n) =>
          n.props.accessibilityLabel === label ||
          n.props.accessibilityLabel?.startsWith(`${label}, `),
      );
  return {
    state,
    readComparison: async (input) =>
      contracts.comparison.output.parse(
        await handlers.get(contracts.comparison)(
          contracts.comparison.input.parse(input),
          {
            paseo: {
              workspaces: {
                ref: () => ({
                  refresh: async () => ({ workspaceDirectory: "/project" }),
                }),
              },
            },
          },
        ),
      ),
    requests,
    diagnosticRequests,
    sourceRequests,
    queryClient,
    renderer,
    settle,
    buttons,
    footer: () =>
      renderer.root
        .findAllByType("Text")
        .find((node) =>
          node.children.some(
            (child) => typeof child === "string" && child.includes("matching"),
          ),
        )
        ?.children.join(""),
    files: () =>
      renderer.root.findAllByType(FileGroup).map((n) => n.props.file.id),
    async click(label) {
      await settle(
        () => buttons(label).length > 0 && queryClient.isFetching() === 0,
      );
      const button = buttons(label)[0];
      assert.ok(button, `Missing button ${label}`);
      assert.notEqual(
        button.props.disabled,
        true,
        `Button is disabled: ${label}`,
      );
      await act(async () => {
        button.props.onPress({ stopPropagation() {} });
      });
      await settle();
    },
  };
}

test("Next and Previous change the visible suite cards through the real dashboard handler", async (t) => {
  const h = await render(t, fixture(62));
  assert.equal(h.files().length, 25);
  assert.equal(h.footer(), "62 matching files · page 1");
  assert.equal(h.files()[0], "file-0");
  assert.equal(h.buttons("Previous").length, 0);
  await h.click("Next");
  assert.equal(h.requests.at(-1).offset, 25);
  assert.equal(h.files().length, 25);
  assert.equal(h.files()[0], "file-25");
  await h.click("Next");
  assert.equal(h.files().length, 12);
  assert.equal(h.files()[0], "file-50");
  assert.equal(h.buttons("Next").length, 0);
  await h.click("Previous");
  assert.equal(h.files()[0], "file-25");
  await h.click("Previous");
  assert.equal(h.files()[0], "file-0");
  assert.equal(h.buttons("Previous").length, 0);
});

test("paging within one expanded file changes its actual test rows and preserves file scope", async (t) => {
  const h = await render(t, fixture(425, true));
  await h.click("Expand spec-0.test.ts");
  await h.click("Show 425 tests in this file");
  const rows = () =>
    h.renderer.root.findAllByType("TestRow").map((node) => node.props.test.id);
  assert.equal(h.requests.at(-1).fileId, "file-0");
  assert.equal(rows()[0], "test-0");
  assert.equal(rows().length, 200);
  assert.equal(h.footer(), "425 matching tests · page 1");
  await h.click("Next");
  assert.equal(h.requests.at(-1).fileId, "file-0");
  assert.equal(rows()[0], "test-200");
  await h.click("Next");
  assert.equal(rows()[0], "test-400");
  assert.equal(rows().length, 25);
  assert.equal(h.buttons("Next").length, 0);
  await h.click("Previous");
  assert.equal(rows()[0], "test-200");
});

test("filtering and searching from later pages restart at the first matching page", async (t) => {
  const run = fixture();
  for (let i = 0; i < 25; i++) {
    run.tests[i].status = "failed";
    run.files[i].failed = 1;
    run.files[i].status = "failed";
  }
  const h = await render(t, run);
  await h.click("Next");
  await h.click("Next");
  await h.click("Failed");
  assert.equal(h.requests.at(-1).offset, 0);
  assert.equal(h.files().length, 25);
  assert.equal(h.buttons("Previous").length, 0);
  assert.equal(h.buttons("Next").length, 0);
  await h.click("All");
  await h.click("Next");
  await act(async () =>
    h.renderer.root.findByType("TextInput").props.onChangeText("case-424"),
  );
  await h.settle();
  assert.equal(h.requests.at(-1).offset, 0);
  assert.deepEqual(h.files(), ["file-424"]);
});

test("a new latest run resets the page instead of keeping an invalid old offset", async (t) => {
  const h = await render(t);
  await h.click("Next");
  await h.click("Next");
  const next = { ...fixture(3), id: "run-2" };
  h.state.runs.unshift(next);
  await act(async () => h.queryClient.invalidateQueries());
  await h.settle(
    () =>
      h.requests.at(-1).offset === 0 &&
      h.files().length === 3 &&
      h.queryClient.isFetching() === 0,
  );
  assert.deepEqual(h.files(), ["file-0", "file-1", "file-2"]);
  assert.equal(h.buttons("Previous").length, 0);
});

test("selecting a historical run from a later page starts that run on page one", async (t) => {
  const h = await render(t);
  h.state.runs.push({ ...fixture(4), id: "older-run" });
  await act(async () => h.queryClient.invalidateQueries());
  await h.settle();
  await h.click("Next");
  await h.click("Recent runs");
  const older = h.renderer.root
    .findAllByType("Pressable")
    .find(
      (node) =>
        !node.props.accessibilityLabel &&
        node.props.accessibilityState?.selected === false,
    );
  assert.ok(older);
  await act(async () => older.props.onPress());
  await h.settle();
  assert.equal(h.requests.at(-1).runId, "older-run");
  assert.equal(h.requests.at(-1).offset, 0);
  assert.equal(h.files().length, 4);
  assert.equal(h.buttons("Previous").length, 0);
});

test("file failures without test records remain visible on the first page", async (t) => {
  const run = fixture();
  run.files.push({
    duration: null,
    id: "import-error",
    file: "/project/broken.test.ts",
    project: "",
    status: "error",
    total: 0,
    completed: 0,
    failed: 0,
    errors: [{ message: "Could not import test file" }],
  });
  const h = await render(t, run);
  assert.ok(h.files().includes("import-error"));
  await h.click("Next");
  assert.equal(h.files().length, 25);
  assert.equal(h.files().includes("import-error"), false);
  await h.click("Previous");
  await h.click("Failed");
  assert.deepEqual(h.files(), ["import-error"]);
});

test("no search matches show an empty list without pager actions", async (t) => {
  const h = await render(t);
  await h.click("Next");
  await act(async () =>
    h.renderer.root.findByType("TextInput").props.onChangeText("no-such-test"),
  );
  await h.settle(
    () => h.queryClient.isFetching() === 0 && h.files().length === 0,
  );
  assert.equal(h.requests.at(-1).offset, 0);
  assert.equal(h.buttons("Next").length, 0);
  assert.equal(h.buttons("Previous").length, 0);
});

test("file pages stay at 25 cards regardless of suite sizes, with only the last page shorter", async (t) => {
  const run = fixture(62);
  run.tests = [];
  for (let fileIndex = 0; fileIndex < run.files.length; fileIndex++) {
    const file = run.files[fileIndex];
    const count = fileIndex === 0 ? 350 : ((fileIndex % 7) + 1) * 3;
    file.total = file.completed = count;
    for (let i = 0; i < count; i++)
      run.tests.push({
        id: `test-${fileIndex}-${i}`,
        fileId: file.id,
        file: file.file,
        project: "",
        duration: null,
        title: `case-${fileIndex}-${i}`,
        titlePath: [`case-${fileIndex}-${i}`],
        status: "passed",
        retry: 0,
        errors: [],
      });
  }
  const h = await render(t, run);
  const seen = [];
  for (const count of [25, 25, 12]) {
    assert.equal(h.files().length, count);
    seen.push(...h.files());
    if (seen.length < 62) await h.click("Next");
  }
  assert.deepEqual(
    seen,
    run.files.map((file) => file.id),
  );
  assert.equal(h.buttons("Next").length, 0);
});

test("an exact multiple of the file page size does not produce an extra page", async (t) => {
  const h = await render(t, fixture(50));
  assert.equal(h.files().length, 25);
  await h.click("Next");
  assert.equal(h.files().length, 25);
  assert.equal(h.footer(), "50 matching files · page 2");
  assert.equal(h.buttons("Next").length, 0);
  await h.click("Previous");
  assert.equal(h.files()[0], "file-0");
});

test("zero-test import failures are paged as files and remain reachable", async (t) => {
  const run = fixture(61);
  run.tests = [];
  for (const file of run.files) {
    file.total = file.completed = 0;
    file.status = "error";
    file.errors = [{ message: "Import failed before tests were collected" }];
  }
  const h = await render(t, run);
  assert.equal(h.files().length, 25);
  assert.equal(h.footer(), "61 matching files · page 1");
  await h.click("Next");
  assert.equal(h.files().length, 25);
  await h.click("Next");
  assert.equal(h.files().length, 11);
  assert.equal(h.files()[0], "file-50");
  assert.equal(h.buttons("Next").length, 0);
});

test("category badges cover all pages, retries and scoped search before filtering", async (t) => {
  const run = fixture(425);
  for (const [i, status, retry] of [
    [401, "failed", 0],
    [402, "passed", 2],
    [403, "skipped", 0],
    [404, "todo", 0],
  ]) {
    Object.assign(run.tests[i], { status, retry });
    run.files[i].status = status;
    run.files[i].failed = status === "failed" ? 1 : 0;
  }
  const h = await render(t, run);
  const labels = () =>
    h.renderer.root
      .findAllByType("Pressable")
      .map((n) => n.props.accessibilityLabel);
  for (const label of [
    "All",
    "Failed, 1 tests",
    "Flaky, 1 tests",
    "Skipped / Todo, 2 tests",
  ])
    assert.ok(labels().includes(label), label);
  await h.click("Failed");
  assert.deepEqual(h.files(), ["file-401"]);
  assert.ok(labels().includes("All"));
  await h.click("Flaky");
  assert.deepEqual(h.files(), ["file-402"]);
  await h.click("Skipped / Todo");
  assert.deepEqual(h.files(), ["file-403", "file-404"]);
  await h.click("All");
  const input = h.renderer.root.findByType("TextInput");
  await act(async () => input.props.onChangeText("case-402"));
  await h.settle(
    () => h.queryClient.isFetching() === 0 && labels().includes("All"),
  );
  assert.equal(h.renderer.root.findByType("TextInput"), input);
  assert.ok(labels().includes("Failed"));
  assert.ok(labels().includes("Flaky, 1 tests"));
});

test("live badges refresh without navigation resets and mark incomplete collection", async (t) => {
  const run = fixture(51);
  run.totalComplete = false;
  run.endedAt = null;
  run.status = "running";
  const h = await render(t, run);
  await h.click("Next");
  run.tests.push({ ...run.tests[0], id: "late", status: "failed" });
  await act(async () => {
    await h.queryClient.invalidateQueries();
  });
  await h.settle();
  assert.equal(h.footer(), "51 matching files · page 2");
  assert.equal(h.buttons("All")[0].props.accessibilityLabel, "All");
  assert.equal(
    h.buttons("Failed")[0].props.accessibilityLabel,
    "Failed, 1 tests, captured so far; collection incomplete",
  );
  run.totalComplete = true;
  await act(async () => {
    await h.queryClient.invalidateQueries();
  });
  await h.settle();
  assert.equal(h.buttons("All")[0].props.accessibilityLabel, "All");
});

test("live panel refreshes keep exactly one rerun and one comparison contribution", async (t) => {
  const run = fixture(30),
    h = await render(t, run);
  const control = h.renderer.root.findByType("RerunControls");
  await act(async () => control.props.onPin());
  await h.settle();
  assert.equal(h.renderer.root.findByType("RerunControls"), control);
  for (let i = 0; i < 10; i++) {
    run.updatedAt = new Date(Date.now() + i).toISOString();
    await act(async () => h.queryClient.invalidateQueries());
    await h.settle();
    assert.equal(h.renderer.root.findAllByType("RerunControls").length, 1);
    assert.equal(h.renderer.root.findAllByType("RunComparison").length, 1);
  }
});

test("failure navigation crosses collapsed file pages and preserves unrelated manual expansion", async (t) => {
  const run = fixture(60);
  for (const i of [40, 59]) {
    run.tests[i].status = "failed";
    run.files[i].status = "failed";
    run.files[i].failed = 1;
  }
  const h = await render(t, run);
  await h.click("Expand spec-0.test.ts");
  await act(async () =>
    h.renderer.root
      .findAllByType("TestRow")
      .find((n) => n.props.test.id === run.tests[0].id)
      .props.onExpandedChange(true),
  );
  await h.click("Next failure");
  await h.settle(
    () => h.files().join() === "file-40" && h.queryClient.isFetching() === 0,
  );
  assert.equal(h.diagnosticRequests.at(-1).testId, run.tests[40].id);
  assert.equal(h.renderer.root.findAllByType("TestRow").length, 1);
  assert.equal(
    h.renderer.root.findByType("TestRow").props.test.id,
    run.tests[40].id,
  );
  assert.equal(h.buttons("Previous failure")[0].props.disabled, true);
  await h.click("Next failure");
  await h.settle(
    () => h.files().join() === "file-59" && h.queryClient.isFetching() === 0,
  );
  assert.equal(h.diagnosticRequests.at(-1).testId, run.tests[59].id);
  assert.equal(h.buttons("Next failure")[0].props.disabled, true);
  await h.click("Previous failure");
  await h.settle(
    () => h.files().join() === "file-40" && h.queryClient.isFetching() === 0,
  );
  await h.click("All");
  await h.settle(
    () => h.files().length === 25 && h.queryClient.isFetching() === 0,
  );
  assert.equal(h.buttons("Collapse spec-0.test.ts").length, 1);
  assert.equal(
    h.renderer.root
      .findAllByType("TestRow")
      .find((n) => n.props.test.id === run.tests[0].id).props.expanded,
    true,
  );
});
test("live resolution does not invoke navigation and file import errors open file diagnostics", async (t) => {
  const run = fixture(3);
  run.tests[0].status = "failed";
  run.files[0].failed = 1;
  run.files[0].status = "failed";
  run.files[2].errors = [{ message: "Import failed" }];
  run.files[2].status = "error";
  const h = await render(t, run);
  await h.click("Next failure");
  await h.settle();
  const calls = h.diagnosticRequests.length;
  run.tests[0].status = "passed";
  run.files[0].failed = 0;
  run.files[0].status = "passed";
  await act(async () => h.queryClient.invalidateQueries());
  await h.settle();
  assert.equal(h.diagnosticRequests.length, calls);
  await h.click("Next failure");
  await h.settle();
  assert.equal(h.diagnosticRequests.at(-1).fileId, "file-2");
  assert.equal(h.diagnosticRequests.at(-1).testId, undefined);
  assert.equal(h.buttons("Next failure")[0].props.disabled, true);
  assert.equal(h.buttons("Previous failure")[0].props.disabled, true);
});

test("failure actions reach targets beyond a single-file test page and exit to normal paging", async (t) => {
  const run = fixture(205, true);
  for (const test of run.tests) test.status = "failed";
  run.files[0].failed = 205;
  run.files[0].status = "failed";
  const h = await render(t, run);
  for (let i = 0; i <= 200; i++) {
    await h.click("Next failure");
    await h.settle(
      () =>
        h.queryClient.isFetching() === 0 &&
        h.diagnosticRequests.at(-1)?.testId === run.tests[i].id,
    );
  }
  assert.equal(h.requests.at(-1).offset, 200);
  assert.equal(h.renderer.root.findAllByType("TestRow").length, 1);
  assert.equal(
    h.renderer.root.findByType("TestRow").props.test.id,
    run.tests[200].id,
  );
  assert.equal(h.buttons("Next").length, 0);
  await h.click("Show 205 tests in this file");
  await h.settle(
    () =>
      h.queryClient.isFetching() === 0 &&
      h.renderer.root.findAllByType("TestRow").length === 200,
  );
  assert.equal(h.footer(), "205 matching tests · page 1");
  assert.equal(h.buttons("Next").length, 1);
});

test("late diagnostic responses cannot replace a newer failure or reopen a closed dialog", async (t) => {
  const run = fixture(2);
  for (let i = 0; i < 2; i++) {
    run.tests[i].status = "failed";
    run.files[i].failed = 1;
    run.files[i].status = "failed";
  }
  const h = await render(t, run),
    resolve = {};
  h.state.report = (input) => new Promise((r) => (resolve[input.testId] = r));
  await h.click("Next failure");
  await h.settle();
  await h.click("Next failure");
  await h.settle();
  await act(async () => resolve[run.tests[1].id]({ text: "second" }));
  await act(async () => resolve[run.tests[0].id]({ text: "old first" }));
  assert.equal(
    h.renderer.root.findByType("DetailModal").props.title,
    `Failure · ${run.tests[1].title}`,
  );
  await h.click("Previous failure");
  await h.settle();
  await act(async () =>
    h.renderer.root.findByType("DetailModal").props.close(),
  );
  await act(async () => resolve[run.tests[0].id]({ text: "late after close" }));
  assert.equal(h.renderer.root.findByType("DetailModal").props.open, false);
});

test("an active owned rerun exposes its saved job identity after panel reopening", async (t) => {
  const run = fixture(1);
  run.status = "running";
  run.endedAt = null;
  run.rerunJob = "owned-job";
  const h = await render(t, run);
  assert.equal(
    h.renderer.root.findByType("RerunControls").props.initialJobId,
    "owned-job",
  );
  run.status = "interrupted";
  await act(async () => h.queryClient.invalidateQueries());
  await h.settle();
  assert.equal(
    h.renderer.root.findByType("RerunControls").props.initialJobId,
    undefined,
  );
});

test("active suite timing remains available outside the filtered file list", async (t) => {
  const run = fixture(60);
  run.status = "running";
  run.endedAt = null;
  run.files[40].status = "running";
  run.files[40].observedStartedAt = new Date().toISOString();
  run.tests[0].status = "failed";
  run.files[0].failed = 1;
  run.files[0].status = "failed";
  const h = await render(t, run);
  await h.click("Failed");
  await h.settle();
  assert.deepEqual(h.files(), ["file-0"]);
  assert.equal(
    h.renderer.root.findByType("ActivitySummary").props.run.files[0].id,
    "file-40",
  );
});

test("history links open the requested retained run diagnostics rather than the current run", async (t) => {
  const run = fixture(1),
    older = {
      ...fixture(1),
      id: "e".repeat(32),
      startedAt: "2026-01-01T00:00:00Z",
    };
  const h = await render(t, run);
  h.state.runs.push(older);
  const f = h.renderer.root.findByType(FileGroup);
  await act(async () => f.props.onTest(run.tests[0]));
  await h.settle(
    () => h.renderer.root.findAllByType("TestHistory").length === 1,
  );
  await act(async () =>
    h.renderer.root
      .findByType("TestHistory")
      .props.onExecution(older.id, older.tests[0].id),
  );
  assert.equal(h.diagnosticRequests.at(-1).runId, older.id);
  await h.settle(() => h.requests.at(-1).runId === older.id);
});

test("run reports preserve full scope while filtering and reveal saved files only on request", async (t) => {
  const run = fixture(60);
  run.tests[0].status = "failed";
  run.files[0].failed = 1;
  const h = await render(t, run);
  await h.click("Failed");
  await h.settle();
  const controls = h.renderer.root.findByType("ReportControls");
  assert.equal(controls.props.runId, run.id);
  assert.equal(h.state.exports.length, 0);
  await act(async () => controls.props.onSaved("reports/batch.json"));
  assert.deepEqual(h.state.exports, ["reports/batch.json"]);
});

test("rerun from retained details keeps its source when a newer watch cycle becomes latest", async (t) => {
  const original = fixture(1),
    next = { ...fixture(1), id: "run-next", startedAt: "2099-01-01T00:00:00Z" };
  const h = await render(t, original);
  await act(async () =>
    h.renderer.root.findByType(FileGroup).props.onTest(original.tests[0]),
  );
  await h.settle(
    () => h.renderer.root.findAllByType("TestHistory").length === 1,
  );
  h.state.runs.unshift(next);
  await act(async () => h.queryClient.invalidateQueries());
  await h.settle(
    () => h.renderer.root.findByType("RerunControls").props.runId === next.id,
  );
  await h.click("Review rerun this test");
  await h.settle(
    () =>
      h.renderer.root.findAllByType("RerunControls").length === 1 &&
      h.renderer.root.findByType("RerunControls").props.runId === original.id,
  );
  assert.equal(h.requests.at(-1).runId, original.id);
  assert.equal(
    h.renderer.root.findByType("RerunControls").props.target.testId,
    original.tests[0].id,
  );
  await act(async () =>
    h.renderer.root.findByType("RerunControls").props.onTargetConsumed(),
  );
  assert.equal(
    h.renderer.root.findByType("RerunControls").props.target,
    undefined,
  );
  await act(async () =>
    h.renderer.root.findByType("RerunControls").props.onRun(next.id),
  );
  await h.settle(
    () =>
      h.renderer.root.findAllByType("RerunControls").length === 1 &&
      h.renderer.root.findByType("RerunControls").props.runId === next.id,
  );
  assert.equal(
    h.renderer.root.findByType("RerunControls").props.target,
    undefined,
  );
});

test("full-file preview from retained details keeps the original project scope after latest run changes", async (t) => {
  const original = fixture(1),
    next = { ...fixture(1), id: "run-next", startedAt: "2099-01-01T00:00:00Z" };
  const h = await render(t, original);
  h.state.report = async () => ({
    text: "captured",
    sourceNotice: "Current declaration preview unavailable",
    sourceFile: original.files[0].file,
  });
  await act(async () =>
    h.renderer.root.findByType(FileGroup).props.onTest(original.tests[0]),
  );
  await h.settle(() => h.buttons("Open full file").length === 1);
  h.state.runs.unshift(next);
  await act(async () => h.queryClient.invalidateQueries());
  await h.settle(
    () => h.renderer.root.findByType("RerunControls").props.runId === next.id,
  );
  await h.click("Open full file");
  assert.equal(h.sourceRequests.at(-1).runId, original.id);
  assert.equal(h.sourceRequests.at(-1).file, original.files[0].file);
});

test("source toolbar opens the full file from its retained run without a duplicate fallback action", async (t) => {
  const original = fixture(1),
    next = { ...fixture(1), id: "run-next", startedAt: "2099-01-01T00:00:00Z" };
  const h = await render(t, original);
  h.state.report = async () => ({
    text: "captured",
    sourceFile: original.files[0].file,
    source: {
      file: original.files[0].file,
      text: "test('example', () => {})",
      startLine: 1,
      endLine: 1,
    },
  });
  await act(async () =>
    h.renderer.root.findByType(FileGroup).props.onTest(original.tests[0]),
  );
  await h.settle(
    () => h.renderer.root.findAllByType("SourcePreview").length === 1,
  );
  assert.equal(
    typeof h.renderer.root.findByType("SourcePreview").props.onOpenFile,
    "function",
  );
  assert.equal(h.buttons("Open full file").length, 0);
  h.state.runs.unshift(next);
  await act(async () => h.queryClient.invalidateQueries());
  await h.settle(
    () => h.renderer.root.findByType("RerunControls").props.runId === next.id,
  );
  await act(async () =>
    h.renderer.root.findByType("SourcePreview").props.onOpenFile(),
  );
  assert.equal(h.sourceRequests.at(-1).runId, original.id);
  assert.equal(h.sourceRequests.at(-1).file, original.files[0].file);
});

test("run tools live in the right toolbar and pinning a dialog preserves page and run identity", async (t) => {
  const run = fixture(60),
    h = await render(t, run);
  await h.click("Next");
  await h.settle();
  await h.click("Next");
  await h.settle();
  assert.match(h.footer(), /page 3/);
  const toolbar = h.renderer.root.findByProps({ testID: "pulse-run-toolbar" });
  assert.equal(toolbar.findAllByType("RunComparison").length, 1);
  assert.equal(toolbar.findAllByType("ReportControls").length, 1);
  assert.equal(toolbar.findByType("ReportControls").props.toolbar, true);
  assert.equal(h.buttons("Run output").length, 0);
  assert.equal(h.buttons("Run report").length, 0);
  assert.equal(h.buttons("Export run report").length, 0);
  await act(async () => toolbar.findByType("RunComparison").props.onOpen());
  await h.settle();
  assert.match(h.footer(), /page 3/);
  assert.equal(h.requests.at(-1).offset, 50);
  assert.equal(h.requests.at(-1).runId, run.id);
  h.state.runs.unshift({
    ...fixture(1),
    id: "newer",
    startedAt: "2099-01-01T00:00:00Z",
  });
  await act(async () => h.queryClient.invalidateQueries());
  await h.settle();
  assert.equal(h.renderer.root.findByType("RunComparison").props.runId, run.id);
  assert.equal(
    h.renderer.root.findByType("ReportControls").props.runId,
    run.id,
  );
});

test("comparison cards retain full file metadata and both source identities while omitting unrelated projects", async (t) => {
  const current = fixture(1);
  current.id = "a".repeat(32);
  current.context = {
    fingerprint: "scope",
    branch: "main",
    commit: "abc",
    dirty: false,
    notice: "Captured scope",
  };
  current.tests[0].status = "failed";
  current.failed = 1;
  current.passed = 0;
  const earlier = {
      ...fixture(1),
      id: "b".repeat(32),
      startedAt: "2025-01-01T00:00:00Z",
      context: { ...current.context },
    },
    other = { ...earlier, id: "c".repeat(32), projectRoot: "/other" };
  const h = await render(t, current);
  h.state.runs.push(earlier, other);
  const r = await h.readComparison({
    workspaceId: "workspace-1",
    runId: current.id,
  });
  assert.deepEqual(r.current.files, ["spec-0.test.ts"]);
  assert.equal(r.current.filesKnown, true);
  assert.equal(r.current.failed, 1);
  assert.deepEqual(r.baseline.files, ["spec-0.test.ts"]);
  assert.equal(r.baseline.filesKnown, true);
  assert.equal(r.baselines.length, 1);
  assert.equal(r.baselines[0].filesKnown, false);
  const choices = await h.readComparison({
    workspaceId: "workspace-1",
    runId: current.id,
    includeChoices: true,
  });
  assert.equal(choices.baselines[0].filesKnown, true);
  assert.deepEqual(choices.baselines[0].files, ["spec-0.test.ts"]);
  assert.equal(r.changes[0].file, "spec-0.test.ts");
  assert.equal(r.changes[0].baselineTestId, earlier.tests[0].id);
  assert.equal(r.changes[0].currentStatus, "failed");
  assert.equal(r.changes[0].baselineStatus, "passed");
  assert.equal(r.current.rerunContext, undefined);
});

test("All and zero categories have no visual badges while positive category counts remain scoped", async (t) => {
  const run = fixture(3),
    h = await render(t, run);
  assert.equal(h.buttons("All")[0].props.accessibilityLabel, "All");
  assert.equal(h.buttons("Failed")[0].props.accessibilityLabel, "Failed");
  assert.equal(h.buttons("Flaky")[0].props.accessibilityLabel, "Flaky");
  assert.equal(
    h.buttons("Skipped / Todo")[0].props.accessibilityLabel,
    "Skipped / Todo",
  );
  run.tests[0].status = "failed";
  await act(async () => h.queryClient.invalidateQueries());
  await h.settle();
  assert.equal(h.buttons("All")[0].props.accessibilityLabel, "All");
  assert.equal(
    h.buttons("Failed")[0].props.accessibilityLabel,
    "Failed, 1 tests",
  );
  assert.equal(h.buttons("Flaky")[0].props.accessibilityLabel, "Flaky");
  assert.equal(
    h.renderer.root.findByType("RerunControls").props.context.available,
    false,
  );
});
