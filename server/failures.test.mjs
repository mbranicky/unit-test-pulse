import test from "node:test";
import assert from "node:assert/strict";
import { failureTargets } from "./failures.mjs";
const file = (id, path) => ({ id, file: path, project: "p", errors: [] });
const testCase = (id, fileId, file, title = "same") => ({
  id,
  fileId,
  file,
  project: "p",
  titlePath: [title],
  status: "failed",
});
test("stable file order keeps duplicate titles distinct and includes explicit file errors", () => {
  const files = [
      file("b", "/p/b.js"),
      { ...file("a", "/p/a.js"), errors: [{ message: "import" }] },
    ],
    tests = [testCase("two", "b", "/p/b.js"), testCase("one", "a", "/p/a.js")];
  const run = { id: "run", projectRoot: "/p", files, tests, errors: [] };
  assert.deepEqual(
    failureTargets(run).map((t) => t.id),
    ["file:a", "test:one", "test:two"],
  );
  assert.equal(failureTargets(run, { fileId: "b" }).length, 1);
  assert.equal(failureTargets(run, { search: "a.js" }).length, 2);
  assert.equal(failureTargets(run, { search: "notfound" }).length, 0);
});
test("large-file test pages and partial/live failure resolution do not invent targets", () => {
  const tests = Array.from({ length: 425 }, (_, i) =>
    testCase(String(i), "f", "/p/a.js"),
  );
  const run = { files: [file("f", "/p/a.js")], tests, errors: [] };
  let targets = failureTargets(run);
  assert.equal(targets[201].testOffset, 200);
  assert.equal(targets[424].testOffset, 400);
  tests[200].status = "passed";
  targets = failureTargets(run);
  assert.equal(targets.length, 424);
  assert.ok(!targets.some((t) => t.testId === "200"));
});
test("global startup errors are labeled without a fabricated failed test identity", () => {
  const [target] = failureTargets({
    id: "r",
    projectRoot: "/p",
    files: [],
    tests: [],
    errors: [{ message: "startup" }],
  });
  assert.equal(target.kind, "run");
  assert.equal(target.testId, null);
  assert.equal(target.fileId, null);
});
