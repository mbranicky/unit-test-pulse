import * as activityHelpers from "../shared/activity.mjs";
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
test("activity UI restores saved timing and distinguishes quiet, idle and disconnected", async (t) => {
  const { ActivitySummary } = load("../client/activity-summary.tsx", {
    "react-native": native,
    "../shared/activity.mjs": activityHelpers,
    "./ui": ui,
  });
  const run = {
    status: "running",
    watching: false,
    startedAt: new Date(0).toISOString(),
    endedAt: null,
    updatedAt: new Date(1000).toISOString(),
    lastProgressAt: new Date(1000).toISOString(),
    files: [
      {
        id: "f",
        file: "/p/quiet.test.ts",
        status: "running",
        observedStartedAt: new Date(0).toISOString(),
      },
    ],
  };
  let renderer;
  const render = (r, connected = true) =>
    React.createElement(ActivitySummary, {
      run: r,
      now: 91000,
      connected,
      colors: {},
    });
  await act(async () => {
    renderer = TestRenderer.create(render(run));
  });
  t.after(async () => act(async () => renderer.unmount()));
  const text = () =>
    renderer.root
      .findAllByType("Text")
      .map((n) => n.children.join(""))
      .join("\n");
  assert.match(text(), /No captured test progress for 90 seconds/);
  assert.match(text(), /observed elapsed 1:31/);
  await act(async () => renderer.update(render(run, false)));
  assert.match(text(), /Connection unavailable/);
  assert.doesNotMatch(text(), /No captured test progress/);
  await act(async () =>
    renderer.update(
      render({
        ...run,
        watching: true,
        endedAt: new Date(2000).toISOString(),
        status: "passed",
      }),
    ),
  );
  assert.match(text(), /Watching · waiting for changes/);
  await act(async () =>
    renderer.update(render({ ...run, lastProgressAt: undefined, files: [] })),
  );
  assert.match(text(), /Progress timing unavailable/);
  assert.match(text(), /Run elapsed/);
});
