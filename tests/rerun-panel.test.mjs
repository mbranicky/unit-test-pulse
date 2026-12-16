import test from "node:test";
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { createRequire } from "node:module";
import vm from "node:vm";
import React from "react";
import TestRenderer, { act } from "react-test-renderer";
import ts from "typescript";
const require = createRequire(import.meta.url),
  { QueryClient, QueryClientProvider } = require("@tanstack/react-query");
globalThis.IS_REACT_ACT_ENVIRONMENT = true;
function load(path, overrides) {
  const m = { exports: {} };
  vm.runInNewContext(
    ts.transpileModule(readFileSync(new URL(path, import.meta.url), "utf8"), {
      compilerOptions: {
        target: ts.ScriptTarget.ES2022,
        module: ts.ModuleKind.CommonJS,
        jsx: ts.JsxEmit.ReactJSX,
      },
    }).outputText,
    {
      module: m,
      exports: m.exports,
      require: (n) => (Object.hasOwn(overrides, n) ? overrides[n] : require(n)),
    },
  );
  return m.exports;
}
const native = {
  Text: "Text",
  View: "View",
  Pressable: "Pressable",
  ActivityIndicator: "ActivityIndicator",
};
const ui = load("../client/ui.tsx", {
  "react-native": native,
  "@getpaseo/plugin/client/react-native": { Icon: "Icon" },
});
test("rerun review prevents launches before approval and deduplicates pending clicks", async (t) => {
  let launchError = false;
  let launchCount = 0,
    resolveLaunch;
  const started = new Promise((resolve) => (resolveLaunch = resolve)),
    job = {
      id: "job",
      status: "running",
      sourceRunId: "run",
      runIds: [],
      exits: [],
      error: null,
    };
  const api = { prepare: {}, start: {}, status: {}, cancel: {} };
  const { RerunControls } = load("../client/rerun-controls.tsx", {
    "react-native": native,
    "@getpaseo/plugin/client": {
      useRpc: (contract) =>
        contract === api.prepare
          ? async () => ({
              reason: null,
              requiresFileFallback: false,
              runner: "vitest",
              runnerVersion: "5",
              projectRoot: "/p",
              notice: "Current environment",
              commands: [
                {
                  file: "/p/a.test.ts",
                  scope: "exact tests",
                  args: ["--config", "cfg.ts"],
                  knownTests: 2,
                },
              ],
            })
          : contract === api.start
            ? async () => {
                launchCount++;
                if (launchError) throw Error("Runner startup unavailable");
                return started;
              }
            : contract === api.status
              ? async () => ({ ...job })
              : async () => ({ ...job, status: "cancelled" }),
    },
    "../shared/rpc": {
      rerunPrepare: api.prepare,
      rerunStart: api.start,
      rerunStatus: api.status,
      rerunCancel: api.cancel,
    },
    "./ui": ui,
  });
  const q = new QueryClient({
    defaultOptions: { queries: { retry: false, gcTime: Infinity } },
  });
  let renderer;
  await act(async () => {
    renderer = TestRenderer.create(
      React.createElement(
        QueryClientProvider,
        { client: q },
        React.createElement(RerunControls, {
          runId: "run",
          failedCount: 2,
          flakyCount: 1,
          workspaceId: "w",
          hostId: "h",
          colors: {},
          onRun() {},
        }),
      ),
    );
  });
  t.after(async () => {
    await act(async () => renderer.unmount());
    q.clear();
  });
  const buttons = () => renderer.root.findAllByType("Pressable"),
    get = (label) =>
      buttons().find((n) => n.props.accessibilityLabel === label),
    click = async (label) => {
      await act(async () => get(label).props.onPress({ stopPropagation() {} }));
    };
  assert.equal(launchCount, 0);
  await click("Review rerun failed tests");
  for (let i = 0; i < 100 && !get("Launch reviewed rerun"); i++)
    await act(async () => new Promise((r) => setTimeout(r, 5)));
  assert.ok(get("Launch reviewed rerun"));
  assert.equal(launchCount, 0);
  const button = get("Launch reviewed rerun");
  await act(async () => {
    button.props.onPress({ stopPropagation() {} });
    button.props.onPress({ stopPropagation() {} });
  });
  assert.equal(launchCount, 1);
  assert.equal(get("Launch reviewed rerun").props.disabled, true);
  await act(async () => resolveLaunch(job));
  for (let i = 0; i < 100 && !get("Cancel this rerun"); i++)
    await act(async () => new Promise((r) => setTimeout(r, 5)));
  assert.ok(get("Cancel this rerun"));
  job.status = "cancelled";
  await act(async () => q.invalidateQueries());
  for (let i = 0; i < 100 && get("Launch reviewed rerun").props.disabled; i++)
    await act(async () => new Promise((r) => setTimeout(r, 5)));
  launchError = true;
  await click("Launch reviewed rerun");
  for (
    let i = 0;
    i < 100 &&
    !renderer.root
      .findAllByType("Text")
      .some((n) => n.children.join("").includes("Runner startup unavailable"));
    i++
  )
    await act(async () => new Promise((r) => setTimeout(r, 5)));
  assert.ok(
    renderer.root
      .findAllByType("Text")
      .some((n) => n.children.join("").includes("Runner startup unavailable")),
  );
});

test("rerun actions hide empty selections and explain missing command context once without preview calls", async (t) => {
  const calls = [];
  const api = { prepare: {}, start: {}, status: {}, cancel: {} };
  const { RerunControls } = load("../client/rerun-controls.tsx", {
    "react-native": native,
    "@getpaseo/plugin/client": {
      useRpc: (contract) => async (input) => {
        calls.push(input);
        return {
          reason: null,
          requiresFileFallback: false,
          runner: "vitest",
          runnerVersion: "5",
          projectRoot: "/p",
          notice: "Current environment",
          commands: [
            {
              file: "/p/case.test.ts",
              scope: "exact tests",
              args: [],
              selectedTests: 1,
              knownTests: 2,
            },
          ],
        };
      },
    },
    "../shared/rpc": {
      rerunPrepare: api.prepare,
      rerunStart: api.start,
      rerunStatus: api.status,
      rerunCancel: api.cancel,
    },
    "./ui": ui,
  });
  const render = async (props) => {
    const q = new QueryClient({
      defaultOptions: { queries: { retry: false, gcTime: Infinity } },
    });
    let r;
    await act(
      async () =>
        (r = TestRenderer.create(
          React.createElement(
            QueryClientProvider,
            { client: q },
            React.createElement(RerunControls, {
              workspaceId: "w",
              hostId: "h",
              runId: "retained",
              colors: {},
              onRun() {},
              ...props,
            }),
          ),
        )),
    );
    t.after(async () => {
      await act(async () => r.unmount());
      q.clear();
    });
    return r;
  };
  const text = (r) =>
      r.root
        .findAllByType("Text")
        .map((n) => n.children.join(""))
        .join("\n"),
    actions = (r) =>
      r.root.findAllByType("Pressable").map((n) => n.props.accessibilityLabel);
  let r = await render({
    failedCount: 2,
    flakyCount: 1,
    context: {
      available: false,
      reason: "Capture a new run with the current helper",
    },
  });
  assert.equal(actions(r).length, 0);
  assert.equal((text(r).match(/Reruns unavailable/g) || []).length, 1);
  assert.equal(calls.length, 0);
  r = await render({
    failedCount: 0,
    flakyCount: 0,
    context: { available: true, reason: null },
  });
  assert.equal(r.toJSON(), null);
  for (const kind of ["failed", "flaky"]) {
    r = await render({
      failedCount: kind === "failed" ? 2 : 0,
      flakyCount: kind === "flaky" ? 1 : 0,
      context: { available: true, reason: null },
    });
    const label =
        kind === "failed"
          ? "Review rerun failed tests"
          : "Review rerun flaky tests",
      other =
        kind === "failed"
          ? "Review rerun flaky tests"
          : "Review rerun failed tests";
    assert.ok(actions(r).includes(label));
    assert.ok(!actions(r).includes(other));
    await act(async () =>
      r.root
        .findAllByType("Pressable")
        .find((n) => n.props.accessibilityLabel === label)
        .props.onPress({ stopPropagation() {} }),
    );
    for (let i = 0; i < 100 && !text(r).includes("Launch reviewed rerun"); i++)
      await act(async () => new Promise((resolve) => setTimeout(resolve, 5)));
    assert.equal(calls.at(-1).kind, kind);
    assert.match(
      text(r),
      new RegExp(
        kind === "failed"
          ? "Review failed test rerun"
          : "Review flaky test rerun",
      ),
    );
    assert.ok(actions(r).includes("Launch reviewed rerun"));
  }
  assert.equal(calls.length, 2);
});
