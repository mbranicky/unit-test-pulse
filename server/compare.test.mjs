import test from "node:test";
import assert from "node:assert/strict";
import { compareRuns, contextCompatibility } from "./compare.mjs";
import { captureContext } from "./context.mjs";
import { mkdtempSync, writeFileSync, rmSync } from "node:fs";
import { join } from "node:path";
import { tmpdir } from "node:os";
const t = (id, status, retry = 0, extra = {}) => ({
  id,
  fileId: "f",
  file: "/p/a.test.js",
  project: "one",
  title: id,
  titlePath: [id],
  status,
  retry,
  ...extra,
});
const r = (tests, extra = {}) => ({
  id: "run",
  projectRoot: "/p",
  runner: "node",
  runnerVersion: "24",
  context: { fingerprint: "same" },
  endedAt: "now",
  totalComplete: true,
  signal: null,
  tests,
  ...extra,
});
test("new/persistent failures and clean/retry recovery remain distinct over full set", () => {
  const before = r([
    t("a", "passed"),
    t("b", "failed"),
    t("c", "failed"),
    t("d", "failed"),
    t("e", "failed"),
    t("f", "failed"),
  ]);
  const now = r([
    t("a", "failed"),
    t("b", "failed"),
    t("c", "passed"),
    t("d", "passed", 2),
    t("e", "skipped"),
    t("new", "failed"),
  ]);
  assert.deepEqual(compareRuns(now, before).counts, {
    newFailure: 1,
    persistentFailure: 1,
    fixed: 1,
    retryRecovery: 1,
    excluded: 3,
  });
});
test("configuration, selection, context and partial capture are explicit exclusions", () => {
  const a = r([t("x", "passed")]),
    b = r([t("x", "failed")]);
  for (const changed of [
    { projectRoot: "/q" },
    { runner: "jest" },
    { context: { fingerprint: "other" } },
    { context: undefined },
    { totalComplete: false },
    { signal: "SIGINT" },
    { endedAt: null },
  ])
    assert.ok(compareRuns({ ...a, ...changed }, b).reason);
  assert.equal(contextCompatibility(a, b), null);
});
test("duplicate titles without declaration identity stay ambiguous, projects stay separate", () => {
  const a = t("a", "passed", 0, { titlePath: ["same"] }),
    b = t("b", "failed", 0, { titlePath: ["same"] });
  const v = compareRuns(r([a, b]), r([a, b]));
  assert.equal(v.counts.fixed, 0);
  assert.equal(v.counts.excluded, 4);
  const located = [
    { ...a, location: { line: 2, column: 1 } },
    { ...b, location: { line: 3, column: 1 } },
  ];
  assert.equal(compareRuns(r(located), r(located)).counts.persistentFailure, 1);
  const projects = [
    { ...a, project: "a" },
    { ...b, project: "b" },
  ];
  assert.equal(
    compareRuns(r(projects), r(projects)).counts.persistentFailure,
    1,
  );
  assert.equal(compareRuns(r(projects), r(projects)).changes[0].project, "b");
});
test("fingerprints react to explicit config contents without storing arguments or secrets", (t) => {
  const root = mkdtempSync(join(tmpdir(), "pulse-context-"));
  t.after(() => rmSync(root, { recursive: true, force: true }));
  writeFileSync(join(root, "custom.json"), "{}");
  const args = ["--config=custom.json", "--token=PRIVATE_VALUE"];
  const a = captureContext(root, "jest", args, "runner");
  writeFileSync(join(root, "custom.json"), '{"x":true}');
  const b = captureContext(root, "jest", args, "runner");
  assert.notEqual(a.fingerprint, b.fingerprint);
  assert.ok(!JSON.stringify(a).includes("PRIVATE_VALUE"));
  assert.ok(!JSON.stringify(a).includes("--token"));
});

test("unavailable context metadata is nonfatal and never exposes raw input", () => {
  const result = captureContext(
    "/missing-project",
    "node",
    null,
    "SECRET_VALUE",
  );
  assert.equal(result.fingerprint, null);
  assert.doesNotMatch(JSON.stringify(result), /SECRET_VALUE/);
});
