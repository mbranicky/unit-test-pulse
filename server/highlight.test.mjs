import test from "node:test";
import assert from "node:assert/strict";
import { highlight } from "./highlight.mjs";
import { loadParser, extractTestSource } from "./test-source.mjs";

function tokens(source) {
  const view = highlight(source, loadParser);
  assert.equal(view.text, source.text);
  const text = source.text.replace(/\r\n/g, "\n");
  let offset = 0;
  const result = new Map();
  for (const [start, end, role] of view.spans) {
    assert.ok(start >= offset && end > start && end <= text.length);
    result.set(text.slice(start, end), role);
    offset = end;
  }
  return result;
}

test("full specs and extracted tests preserve offsets across JS, TS, modules and JSX", () => {
  for (const ext of ["js", "ts", "jsx", "tsx", "cjs", "mjs", "cts", "mts"]) {
    const file = "checkout.test." + ext;
    const typed = ext.includes("t");
    const jsx = ext.endsWith("x");
    const text = [
      "/** checkout */",
      "it('cart', () => {",
      "  // 🛒 cart",
      "  const count" + (typed ? ": number" : "") + " = 2;",
      jsx ? "  render(<Cart count={count} />);" : "",
      "  assert.equal(count, 2);",
      "});",
    ].join("\r\n");
    const snippet = extractTestSource(file, text, {
      title: "cart",
      titlePath: ["cart"],
    });
    assert.equal(snippet.startLine, 2);
    assert.equal(snippet.endLine, 7);
    for (const source of [{ file, text }, snippet]) {
      const roles = tokens(source);
      assert.equal(roles.get("// 🛒 cart"), "comment");
      assert.equal(roles.get("it"), "test");
      assert.equal(roles.get("assert"), "test");
      assert.equal(roles.get("equal"), "call");
      assert.equal(roles.get("'cart'"), "string");
      assert.equal(roles.get("const"), "keyword");
      assert.equal(roles.get("2"), "number");
      if (typed) assert.equal(roles.get("number"), "type");
      if (jsx) assert.equal(roles.get("Cart"), "type");
    }
  }
});

test("comments inside literals stay strings and templates preserve embedded calls", () => {
  const roles = tokens({
    file: "x.ts",
    text: "const url = 'https://test'; const value = `x ${format(1)}`; /* end */",
  });
  assert.equal(roles.get("'https://test'"), "string");
  assert.equal(roles.get("format"), "call");
  assert.equal(roles.get("/* end */"), "comment");
});

test("unavailable parser, invalid syntax, unknown and expensive inputs retain plain text", () => {
  for (const source of [
    { file: "x.ts", text: "const =" },
    { file: "x.feature", text: "test.log(1)" },
    { file: "x.js", text: "test.log(1);".repeat(15000) },
    { file: "x.js", text: "test.log(1);".repeat(1000) },
  ])
    assert.equal(highlight(source, loadParser), source);
  const value = { file: "x.ts", text: "test.log(1)" };
  assert.equal(
    highlight(value, () => {
      throw Error("missing");
    }),
    value,
  );
});

test("runner helpers share the test role without executing monitored code", () => {
  const roles = tokens({
    file: "unit.test.ts",
    text: "test('case', () => { vi.fn(); jest.fn(); expect(2); mock.fn(); });",
  });
  for (const name of ["test", "vi", "jest", "expect", "mock"])
    assert.equal(roles.get(name), "test");
});
