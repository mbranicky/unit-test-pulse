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

async function render(t, toolbar = false) {
  let failRead = false,
    failSave = false,
    failCopy = false,
    resolveCopy,
    holdCopy = false,
    opened,
    revealed;
  const reads = [],
    saves = [],
    copies = [];
  const contracts = { batchReport: {}, saveBatchReport: {} };
  const { ReportControls } = load("../client/report-controls.tsx", {
    "react-native": native,
    "@getpaseo/plugin/client/react-native": {
      TextInput: "TextInput",
      ScrollView: "ScrollView",
      copyText: async (text) => {
        copies.push(text);
        if (failCopy) throw Error("clipboard denied");
        if (holdCopy) await new Promise((r) => (resolveCopy = r));
      },
    },
    "@getpaseo/plugin/client": {
      useRpc: (contract) => async (input) => {
        if (contract === contracts.batchReport) {
          reads.push(input);
          if (failRead) throw Error("offline");
          return {
            summary: {
              verification: "not established",
              diagnostics: "1 diagnostic entry",
              suites: "50 selected, 23 completed, 27 queued",
              tests: "23 passed",
              timing: "Wall 30s",
            },
            scope: "explicit batch",
            status: "partial",
            generatedAt: "2026-01-01",
            markdown:
              "# Selected batch\n50 selected, 23 completed, 27 queued" +
              (input.includeLogs ? "\nLOG_MARKER" : ""),
            json: JSON.stringify({
              selected: 50,
              completed: 23,
              logs: input.includeLogs,
            }),
            links: [
              {
                runId: "source-run",
                testId: "test-one",
                title: "tax failure",
                file: "/p/tax.test.ts",
                kind: "failed",
              },
            ],
          };
        }
        saves.push(input);
        if (failSave) throw Error("permission denied");
        return { path: "reports/batch.json", generatedAt: "2026-01-01" };
      },
    },
    "../shared/rpc": contracts,
    "./ui": ui,
    "./log-viewer": {
      LogViewer: (props) => React.createElement("LogViewer", props),
    },
    "./run-diagnostics": {
      RunDiagnostics: (props) => React.createElement("RunDiagnostics", props),
    },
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
        React.createElement(ReportControls, {
          workspaceId: "w",
          hostId: "h",
          ...(toolbar ? { runId: "chosen" } : { batchId: "chosen" }),
          toolbar,
          colors: {},
          onExecution: (r, t) => (opened = [r, t]),
          onSaved: (path) => (revealed = path),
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
  const click = (label) =>
    act(async () =>
      renderer.root
        .findAllByType("Pressable")
        .find((n) => n.props.accessibilityLabel === label)
        .props.onPress({ stopPropagation() {} }),
    );
  return {
    renderer,
    q,
    text,
    settle,
    click,
    reads,
    saves,
    copies,
    get opened() {
      return opened;
    },
    get revealed() {
      return revealed;
    },
    failRead: () => (failRead = true),
    failSave: (v) => (failSave = v),
    failCopy: (v) => (failCopy = v),
    holdCopy: () => (holdCopy = true),
    releaseCopy: async () => act(async () => resolveCopy()),
  };
}
test("report actions use complete selected batch, opt in logs, copy data, save destination and reveal files explicitly", async (t) => {
  const h = await render(t);
  assert.equal(h.reads.length, 0);
  assert.equal(h.saves.length, 0);
  await h.click("Batch report");
  await h.settle("50 selected");
  assert.equal(h.reads[0].batchId, "chosen");
  assert.equal(h.reads[0].includeLogs, false);
  await h.click("Copy Markdown");
  await h.settle("Markdown report copied");
  assert.match(h.copies[0], /50 selected, 23 completed/);
  assert.doesNotMatch(h.copies[0], /LOG_MARKER/);
  await h.click("Include captured logs");
  await h.settle("50 selected");
  for (let i = 0; i < 100 && h.reads.at(-1)?.includeLogs !== true; i++)
    await act(async () => new Promise((r) => setTimeout(r, 5)));
  await h.click("Show Markdown preview");
  await h.settle("LOG_MARKER");
  assert.equal(h.saves.length, 0);
  await h.click("Copy JSON");
  assert.equal(JSON.parse(h.copies.at(-1)).logs, true);
  await act(async () =>
    h.renderer.root.findByType("TextInput").props.onChangeText("reports"),
  );
  await h.click("Save JSON on host");
  await h.settle("Report saved on this host");
  assert.equal(h.saves[0].folder, "reports");
  assert.equal(h.saves[0].format, "json");
  assert.equal(h.saves[0].includeLogs, true);
  assert.equal(h.revealed, undefined);
  await h.click("Show export in Files (Download)");
  assert.equal(h.revealed, "reports/batch.json");
  await h.click("Batch report");
  await h.settle("50 selected");
  await h.click("Inspect failed: tax.test.ts · tax failure · source-r");
  assert.deepEqual(h.opened, ["source-run", "test-one"]);
});
test("clipboard/save/read failures are visible and pending copy never reports early success or duplicates work", async (t) => {
  const h = await render(t);
  await h.click("Batch report");
  await h.settle("50 selected");
  h.failCopy(true);
  await h.click("Copy Markdown");
  await h.settle("Could not copy report");
  assert.doesNotMatch(h.text(), /Markdown report copied/);
  h.failCopy(false);
  h.failSave(true);
  await h.click("Save Markdown on host");
  await h.settle("Could not save report");
  assert.doesNotMatch(h.text(), /Report saved on this host/);
  h.failSave(false);
  h.holdCopy();
  await h.click("Copy Markdown");
  await h.click("Copy Markdown");
  assert.equal(h.copies.length, 2);
  assert.doesNotMatch(h.text(), /Markdown report copied/);
  await h.releaseCopy();
  await h.settle("Markdown report copied");
  h.failRead();
  await act(async () => h.q.invalidateQueries());
  await h.settle("Report unavailable");
});

test("one icon-only run details control exposes output, diagnostics and report/export tabs", async (t) => {
  const h = await render(t, true);
  assert.equal(h.reads.length, 0);
  assert.equal(h.renderer.root.findAllByType("Text").length, 0);
  await h.click("Run details");
  await h.settle("Report scope");
  assert.equal(h.reads.at(-1).runId, "chosen");
  await h.click("Output");
  let output = h.renderer.root.findByType("LogViewer");
  assert.equal(output.props.runId, "chosen");
  assert.equal(h.renderer.root.findAllByType("RunDiagnostics").length, 0);
  await h.click("Diagnostics");
  assert.equal(
    h.renderer.root.findByType("RunDiagnostics").props.runId,
    "chosen",
  );
  assert.equal(h.renderer.root.findAllByType("LogViewer").length, 0);
  await h.click("Report & export");
  await h.settle("50 selected");
  await h.click("Copy Markdown");
  await h.settle("Markdown report copied");
  h.failRead();
  await act(async () => h.q.invalidateQueries());
  await h.settle("Report unavailable");
  await h.click("Output");
  assert.equal(h.renderer.root.findByType("LogViewer").props.runId, "chosen");
  await act(async () =>
    h.renderer.root.findByType("DetailModal").props.close(),
  );
  assert.equal(h.renderer.root.findAllByType("LogViewer").length, 0);
  assert.equal(h.renderer.root.findAllByType("RunDiagnostics").length, 0);
});

test("toolbar tooltips reveal labels on hover and keyboard focus without persistent button text", async (t) => {
  let pressed = 0,
    renderer;
  await act(async () => {
    renderer = TestRenderer.create(
      React.createElement(ui.ToolbarButton, {
        label: "Settings",
        icon: "Settings",
        colors: {},
        onPress: () => pressed++,
      }),
    );
  });
  t.after(() => act(async () => renderer.unmount()));
  const button = () => renderer.root.findByType("Pressable"),
    text = () => renderer.root.findAllByType("Text");
  assert.equal(text().length, 0);
  assert.equal(button().props.accessibilityLabel, "Settings");
  await act(async () => button().props.onHoverIn());
  assert.equal(text()[0].children.join(""), "Settings");
  await act(async () => button().props.onHoverOut());
  assert.equal(text().length, 0);
  await act(async () => button().props.onFocus());
  assert.equal(text()[0].children.join(""), "Settings");
  await act(async () => button().props.onBlur());
  assert.equal(text().length, 0);
  await act(async () => button().props.onPress());
  assert.equal(pressed, 1);
  assert.equal(text().length, 0);
});

test("run diagnostics preserve scoped reads and visible clipboard/read errors", async (t) => {
  const requests = [],
    copies = [];
  let failCopy = false,
    failRead = false;
  const { RunDiagnostics } = load("../client/run-diagnostics.tsx", {
    "react-native": native,
    "@getpaseo/plugin/client/react-native": {
      copyText: async (text) => {
        if (failCopy) throw Error("denied");
        copies.push(text);
      },
    },
    "@getpaseo/plugin/client": {
      useRpc: () => async (input) => {
        requests.push(input);
        if (failRead) throw Error("offline");
        return { text: "Native assertion and run diagnostics" };
      },
    },
    "../shared/rpc": { diagnostics: {} },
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
        React.createElement(RunDiagnostics, {
          workspaceId: "w",
          hostId: "h",
          runId: "retained",
          colors: {},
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
        .join("\n"),
    settle = async (expected) => {
      for (let i = 0; i < 100; i++) {
        await act(async () => new Promise((r) => setTimeout(r, 5)));
        if (text().includes(expected)) return;
      }
      assert.fail(text());
    },
    copy = () =>
      act(async () =>
        renderer.root
          .findAllByType("Pressable")
          .find((n) => n.props.accessibilityLabel === "Copy diagnostics")
          .props.onPress({ stopPropagation() {} }),
      );
  await settle("Native assertion");
  assert.equal(requests[0].workspaceId, "w");
  assert.equal(requests[0].runId, "retained");
  await copy();
  await settle("Diagnostics copied.");
  assert.equal(copies[0], "Native assertion and run diagnostics");
  failCopy = true;
  await copy();
  await settle("Could not copy diagnostics");
  failRead = true;
  await act(async () => q.invalidateQueries());
  await settle("Run diagnostics unavailable");
});
