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
test("batch panel shows23of50, inspects source runs and transitions to waiting without resetting expansion", async (t) => {
  const suites = Array.from({ length: 50 }, (_, i) => ({
    id: String(i),
    file: `/project/file-${i}.test.ts`,
    position: i + 1,
    status: i < 22 ? "passed" : i === 22 ? "running" : "queued",
    runId: i <= 22 ? `r${i}` : null,
    attempts: i <= 22 ? 1 : 0,
  }));
  let value = {
    batches: [{ id: "one", name: "Selected batch" }],
    selected: {
      id: "one",
      name: "Selected batch",
      status: "running",
      total: 50,
      projectTotal: 500,
      completed: 22,
      queued: 27,
      interrupted: 0,
      incomplete: 0,
      notRun: 0,
      active: [suites[22]],
      suites,
    },
  };
  const { BatchProgress } = load("../client/batch-progress.tsx", {
    "react-native": native,
    "@getpaseo/plugin/client": { useRpc: () => async () => value },
    "../shared/rpc": { batches: {} },
    "./ui": ui,
    "./report-controls": {
      ReportControls: (props) => React.createElement("ReportControls", props),
    },
  });
  const q = new QueryClient({
    defaultOptions: { queries: { retry: false, gcTime: Infinity } },
  });
  let renderer, target;
  await act(async () => {
    renderer = TestRenderer.create(
      React.createElement(
        QueryClientProvider,
        { client: q },
        React.createElement(BatchProgress, {
          workspaceId: "w",
          hostId: "h",
          colors: {},
          onRun: (id) => (target = id),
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
  await settle("Suite 23 of 50");
  assert.match(text(), /22 completed · 27 queued/);
  assert.match(text(), /50 selected out of 500/);
  const click = async (label) => {
    await act(async () =>
      renderer.root
        .findAllByType("Pressable")
        .find((n) => n.props.accessibilityLabel === label)
        .props.onPress({ stopPropagation() {} }),
    );
  };
  await click("Inspect batch suites");
  await click("Open run for suite 23");
  assert.equal(target, "r22");
  value = {
    ...value,
    selected: {
      ...value.selected,
      active: [],
      status: "waiting",
      completed: 23,
      queued: 27,
    },
  };
  await act(async () => q.invalidateQueries());
  await settle("Waiting between commands");
  assert.match(text(), /file-49/);
  value = {
    ...value,
    selected: {
      ...value.selected,
      total: null,
      status: "cancelled",
      notRun: 27,
    },
  };
  await act(async () => q.invalidateQueries());
  await settle("unknown selected");
  assert.match(text(), /27 not run/);
});
