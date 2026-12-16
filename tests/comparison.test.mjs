import test from "node:test";
import assert from "node:assert/strict";
import {
  mkdtemp,
  writeFile,
  mkdir,
  symlink,
  rm,
  readdir,
  readFile,
} from "node:fs/promises";
import { tmpdir } from "node:os";
import { join, resolve } from "node:path";
import { spawnSync } from "node:child_process";
import { compareRuns } from "../server/compare.mjs";
const plugin = resolve(import.meta.dirname, "..");
test("successive real Vitest runs distinguish new/persistent failures and clean/retry fixes", async (t) => {
  const root = await mkdtemp(join(tmpdir(), "pulse-compare-")),
    state = join(root, "state");
  t.after(() => rm(root, { recursive: true, force: true }));
  await mkdir(join(root, "node_modules"));
  await symlink(
    join(plugin, "node_modules/vitest"),
    join(root, "node_modules/vitest"),
    "dir",
  );
  await writeFile(
    join(root, "package.json"),
    '{"private":true,"type":"module"}',
  );
  await writeFile(
    join(root, "vitest.config.ts"),
    "export default {test:{retry:1}};",
  );
  const invoke = () =>
    spawnSync(
      process.execPath,
      [
        join(plugin, "server/cli.mjs"),
        "run",
        "--project",
        root,
        "--state-dir",
        state,
        "--runner",
        "vitest",
        "--",
        "case.test.ts",
      ],
      { cwd: root, encoding: "utf8", timeout: 20000 },
    );
  const body = (phase) =>
    `import {test,expect} from 'vitest';let n=0;test('new failure',()=>expect(${phase}).toBe(1));test('persistent',()=>expect(false).toBe(true));test('clean recovery',()=>expect(${phase}).toBe(2));test('retry recovery',()=>{expect(${phase}===2&&n++>0).toBe(true)});`;
  await writeFile(join(root, "case.test.ts"), body(1));
  let result = invoke();
  assert.equal(result.status, 1, result.stderr);
  let names = await readdir(join(state, "runs"));
  const before = JSON.parse(
    await readFile(join(state, "runs", names[0], "summary.json"), "utf8"),
  );
  await writeFile(join(root, "case.test.ts"), body(2));
  result = invoke();
  assert.equal(result.status, 1, result.stderr);
  names = await readdir(join(state, "runs"));
  const after = JSON.parse(
    await readFile(
      join(
        state,
        "runs",
        names.find((n) => n !== before.id),
        "summary.json",
      ),
      "utf8",
    ),
  );
  const comparison = compareRuns(after, before);
  assert.equal(comparison.reason, null);
  assert.deepEqual(comparison.counts, {
    newFailure: 1,
    persistentFailure: 1,
    fixed: 1,
    retryRecovery: 1,
    excluded: 0,
  });
  assert.notEqual(after.id, before.id);
  assert.equal(
    before.tests.find((t) => t.title === "clean recovery").status,
    "failed",
  );
});
