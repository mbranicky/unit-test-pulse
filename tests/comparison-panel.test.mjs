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
const { ComparisonRunCard } = load("../client/comparison-run-card.tsx", {
  "react-native": native,
  "./ui": ui,
});
test("comparison chooses a baseline, keeps complete counts and opens diagnostics across pages", async (t) => {
  const ident = {
    id: "current",
    startedAt: "2026-12-16T08:00:00Z",
    branch: "feature",
    commit: "abc123",
    dirty: false,
    status: "failed",
    runner: "vitest",
    runnerVersion: "5",
    mode: "run",
    files: ["tests/cart.test.js"],
    filesKnown: true,
    passed: 210,
    failed: 125,
    flaky: 0,
    compatible: true,
  };
  let requests = [],
    target,
    logs;
  const response = (input) => ({
    current: ident,
    baseline: { ...ident, id: input.baselineId || "prior" },
    baselines: [
      { ...ident, id: "prior" },
      { ...ident, id: "older" },
    ],
    reason:
      input.baselineId === "older"
        ? "Different captured command, configuration or test selection."
        : null,
    notice: "Retained history only",
    counts: {
      newFailure: 125,
      persistentFailure: 0,
      fixed: 0,
      retryRecovery: 0,
      excluded: 0,
    },
    changes: [
      {
        kind: "newFailure",
        baselineTestId: input.offset ? "earlier-last" : "earlier-first",
        baselineStatus: "passed",
        currentStatus: "failed",
        testId: input.offset ? "target-last" : "target-first",
        file: "/p/cart.test.js",
        title: input.offset ? "Last failure" : "First failure",
      },
    ],
    excluded: [],
    next: input.offset ? null : 100,
  });
  const { RunComparison } = load("../client/run-comparison.tsx", {
    "react-native": native,
    "@getpaseo/plugin/client/react-native": { ScrollView: "ScrollView" },
    "@getpaseo/plugin/client": {
      useRpc: () => async (input) => {
        requests.push(input);
        return response(input);
      },
    },
    "../shared/rpc": { comparison: {} },
    "./ui": ui,
    "./comparison-run-card": { ComparisonRunCard },
    "./detail-modal": {
      DetailModal: (props) =>
        React.createElement("DetailModal", {
          ...props,
          children: props.open ? props.children : null,
        }),
    },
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
        React.createElement(RunComparison, {
          workspaceId: "w",
          hostId: "h",
          runId: "current",
          colors: {},
          onTest: (id, source) => (target = [id, source]),
          onLogs: (id, source) => (logs = [id, source]),
        }),
      ),
    );
  });
  t.after(async () => {
    await act(async () => renderer.unmount());
    q.clear();
  });
  const text = () =>
    renderer.root
      .findAllByType("Text")
      .map((n) => n.children.join(""))
      .join("\n");
  const settle = async (expected) => {
    for (let i = 0; i < 100; i++) {
      await act(async () => new Promise((r) => setTimeout(r, 5)));
      if (text().includes(expected)) return;
    }
    assert.fail(text());
  };
  const click = async (label) => {
    await act(async () =>
      renderer.root
        .findAllByType("Pressable")
        .find((n) => n.props.accessibilityLabel === label)
        .props.onPress({ stopPropagation() {} }),
    );
  };
  assert.equal(requests.length, 0);
  await click("Compare runs");
  await settle("Newly failing 125");
  await click("Next changes");
  await settle("Last failure");
  assert.equal(requests.at(-1).offset, 100);
  assert.match(text(), /Newly failing 125/);
  await click("Earlier test details");
  assert.deepEqual(target, ["earlier-last", "prior"]);
  await click("Compare runs");
  await settle("Last failure");
  await click("Current test details");
  assert.deepEqual(target, ["target-last", "current"]);
  assert.equal(renderer.root.findByType("DetailModal").props.open, false);
  await click("Compare runs");
  await settle("Last failure");
  await click("Current test logs");
  assert.deepEqual(logs, ["target-last", "current"]);
  await click("Compare runs");
  await settle("Last failure");
  await click("Change earlier run");
  await settle("Selected");
  const button = renderer.root
    .findAllByType("Pressable")
    .find((n) =>
      n.props.accessibilityLabel?.startsWith("Use earlier run older"),
    );
  await act(async () => button.props.onPress({ stopPropagation() {} }));
  await settle("Different captured command");
  assert.equal(requests.at(-1).offset, 0);
});
