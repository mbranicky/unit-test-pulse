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

async function render(t, response) {
  let fail = false,
    requests = [],
    opened;
  const { TestHistory } = load("../client/test-history.tsx", {
    "react-native": native,
    "@getpaseo/plugin/client": {
      useRpc: () => async (input) => {
        requests.push(input);
        if (fail) throw Error("offline");
        return response(input);
      },
    },
    "../shared/rpc": { testHistory: {} },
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
        React.createElement(TestHistory, {
          workspaceId: "w",
          hostId: "h",
          runId: "current",
          testId: "test",
          colors: {},
          onExecution: (r, t) => (opened = [r, t]),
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
  const click = async (label) =>
    act(async () =>
      renderer.root
        .findAllByType("Pressable")
        .find((n) => n.props.accessibilityLabel === label)
        .props.onPress({ stopPropagation() {} }),
    );
  return {
    q,
    renderer,
    text,
    settle,
    click,
    requests,
    get opened() {
      return opened;
    },
    fail: () => (fail = true),
  };
}
const result = (input) => ({
  currentStatus: "passed",
  notice: "Retained history only",
  reason: null,
  cohorts: [
    {
      key: "rev",
      label: "Revision rev",
      known: true,
      total: 25,
      cleanPass: 20,
      retryPass: 3,
      failed: 2,
      intermittent: true,
    },
    {
      key: "unknown",
      label: "Unknown, dirty, changed or unverified revisions",
      known: false,
      total: 2,
      cleanPass: 1,
      retryPass: 0,
      failed: 1,
      intermittent: false,
    },
  ],
  executions: [
    {
      runId: input.offset ? "older123" : "recent12",
      testId: "target",
      startedAt: "2026-01-01",
      cohort: input.offset ? "unknown" : "rev",
      kind: input.offset ? "failed" : "retryPass",
      retry: 2,
      diagnostic: input.offset ? "assertion marker" : null,
    },
  ],
  excludedCount: 7,
  excluded: [{ runId: "x", reason: "Ambiguous duplicate identity." }],
  next: input.offset ? null : 20,
});
test("history displays full denominators across pages, keeps unknown revisions explicit, and opens source execution", async (t) => {
  const h = await render(t, result);
  assert.equal(h.requests.length, 0);
  await h.click("Show test history");
  await h.settle("25 comparable executions");
  assert.match(h.text(), /20 clean passes · 3 passed after retry · 2 failures/);
  assert.match(h.text(), /Current outcome: passed/);
  assert.equal((h.text().match(/Mixed pass\/fail outcomes/g) || []).length, 1);
  assert.match(h.text(), /7 executions excluded: Ambiguous/);
  await h.click("Next executions");
  await h.settle("assertion marker");
  assert.equal(h.requests.at(-1).offset, 20);
  await h.click("Open execution older123");
  assert.deepEqual(h.opened, ["older123", "target"]);
  await h.click("Previous executions");
  await h.settle("Passed after retry");
  assert.equal(h.requests.at(-1).offset, 0);
});
test("history presents ambiguous and insufficient capture reasons and connection failures", async (t) => {
  let reason = "Ambiguous duplicate test identity";
  const h = await render(t, (input) => ({
    ...result(input),
    reason,
    cohorts: [],
    executions: [],
    next: null,
  }));
  await h.click("Show test history");
  await h.settle(reason);
  reason = "Insufficient comparable history";
  await act(async () => h.q.invalidateQueries());
  await h.settle(reason);
  h.fail();
  await act(async () => h.q.invalidateQueries());
  await h.settle("History unavailable");
});
