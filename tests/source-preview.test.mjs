import test from "node:test";
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { createRequire } from "node:module";
import vm from "node:vm";
import React from "react";
import TestRenderer, { act } from "react-test-renderer";
import ts from "typescript";
import { highlight } from "../server/highlight.mjs";
import { loadParser } from "../server/test-source.mjs";
globalThis.IS_REACT_ACT_ENVIRONMENT = true;
const require = createRequire(import.meta.url),
  module = { exports: {} };
let copied;
vm.runInNewContext(
  ts.transpileModule(
    readFileSync(
      new URL("../client/source-preview.tsx", import.meta.url),
      "utf8",
    ),
    {
      compilerOptions: {
        target: ts.ScriptTarget.ES2022,
        module: ts.ModuleKind.CommonJS,
        jsx: ts.JsxEmit.ReactJSX,
      },
    },
  ).outputText,
  {
    module,
    exports: module.exports,
    require(name) {
      if (name === "react-native") return { Text: "Text", View: "View" };
      if (name === "@getpaseo/plugin/client/react-native")
        return {
          ScrollView: "ScrollView",
          copyText: async (value) => {
            copied = value;
          },
          useToast: () => ({ show() {}, error() {} }),
        };
      if (name === "./ui") return { Action: "Action", ActionRow: "View" };
      return require(name);
    },
  },
);
const { SourcePreview } = module.exports;
const flatten = (node) =>
  typeof node === "string"
    ? node
    : (node?.children || []).map(flatten).join("");
for (const mode of ["dark", "light"])
  test(`source uses ${mode} theme tokens, original copy text and snippet line numbers`, async (t) => {
    const colors = {
      foreground: mode + "-text",
      foregroundMuted: mode + "-muted",
      accent: mode + "-accent",
      statusSuccess: mode + "-green",
      statusWarning: mode + "-amber",
    };
    const source = highlight(
      {
        file: "unit.test.ts",
        text: "it('🛒', () => {\r\n  expect(2); // note\r\n});",
        startLine: 17,
        endLine: 19,
      },
      loadParser,
    );
    let r;
    await act(async () => {
      r = TestRenderer.create(
        React.createElement(SourcePreview, { ...source, colors }),
      );
    });
    t.after(async () => act(() => r.unmount()));
    const texts = r.root.findAllByType("Text");
    assert.ok(texts.some((x) => x.props.children === "17\n18\n19"));
    assert.ok(
      texts.some(
        (x) =>
          x.props.children === "it" && x.props.style.color === colors.accent,
      ),
    );
    assert.ok(
      texts.some(
        (x) =>
          x.props.children === "'🛒'" &&
          x.props.style.color === colors.statusSuccess,
      ),
    );
    const code = texts.find(
      (x) => x.props.selectable && x.props.style.fontFamily === "monospace",
    );
    assert.equal(flatten(code), source.text.replace(/\r\n/g, "\n"));
    await act(async () => r.root.findByType("Action").props.onPress());
    assert.equal(copied, source.text);
    for (const spans of [
      undefined,
      [[4, 2, "keyword"]],
      [[0, 9999, "string"]],
      [
        [0, 2, "test"],
        [1, 3, "string"],
      ],
    ]) {
      await act(async () =>
        r.update(
          React.createElement(SourcePreview, { ...source, spans, colors }),
        ),
      );
      const code = r.root
        .findAllByType("Text")
        .find(
          (x) => x.props.selectable && x.props.style.fontFamily === "monospace",
        );
      assert.equal(code.props.children, source.text.replace(/\r\n/g, "\n"));
    }
  });
