import test from "node:test";
import assert from "node:assert/strict";
import {
  mkdtemp,
  writeFile,
  mkdir,
  symlink,
  rm,
  readFile,
} from "node:fs/promises";
import { join, resolve } from "node:path";
import { tmpdir } from "node:os";
import { spawnSync, spawn } from "node:child_process";
import { testHistory } from "../server/history.mjs";
import {
  captureProcess,
  readRuns,
  waitForTelemetry,
} from "./support/telemetry.mjs";
const plugin = resolve(import.meta.dirname, "..");
async function fixture(t) {
  const root = await mkdtemp(join(tmpdir(), "pulse-history-")),
    project = join(root, "project"),
    state = join(root, "state");
  await mkdir(project);
  await mkdir(join(project, "node_modules"));
  await symlink(
    join(plugin, "node_modules/vitest"),
    join(project, "node_modules/vitest"),
  );
  await writeFile(
    join(project, "package.json"),
    '{"private":true,"type":"module"}',
  );
  await writeFile(join(project, ".gitignore"), "node_modules\n");
  const git = (...args) => {
    const r = spawnSync("git", ["-C", project, ...args], { encoding: "utf8" });
    assert.equal(r.status, 0, r.stderr);
    return r.stdout.trim();
  };
  git("init", "-q");
  t.after(() => rm(root, { recursive: true, force: true }));
  return { root, project, state, git };
}
const commit = (f) => {
  f.git("add", ".");
  f.git(
    "-c",
    "user.name=Pulse fixture",
    "-c",
    "user.email=fixture@example.invalid",
    "commit",
    "-qm",
    "fixture revision",
  );
  return f.git("rev-parse", "HEAD");
};
test("native same-revision intermittent executions, retries and later revision fix have separate history denominators", async (t) => {
  const f = await fixture(t);
  await writeFile(
    join(f.project, "vitest.config.ts"),
    "export default {test:{retry:1}}",
  );
  await writeFile(
    join(f.project, "case.test.ts"),
    `import {test,expect} from 'vitest';import {readFileSync} from 'node:fs';let n=0;test('intermittent cart',()=>{const v=readFileSync('../outcome','utf8');expect(v==='pass'||v==='retry'&&n++>0).toBe(true)});`,
  );
  const rev = commit(f);
  const invoke = async (outcome) => {
    await writeFile(join(f.root, "outcome"), outcome);
    const r = spawnSync(
      process.execPath,
      [
        join(plugin, "server/cli.mjs"),
        "run",
        "--project",
        f.project,
        "--state-dir",
        f.state,
        "--runner",
        "vitest",
        "--",
        "case.test.ts",
      ],
      { encoding: "utf8", timeout: 20000 },
    );
    assert.equal(r.status, outcome === "fail" ? 1 : 0, r.stderr);
    return (await readRuns(f.state))
      .sort((a, b) => a.startedAt.localeCompare(b.startedAt))
      .at(-1);
  };
  const a = await invoke("fail"),
    b = await invoke("retry"),
    c = await invoke("pass");
  assert.equal(c.context.commit, rev);
  assert.equal(c.context.endCommit, rev);
  assert.equal(c.context.dirty, false);
  const h = testHistory(c, c.tests[0].id, [a, b, c]);
  assert.equal(h.cohorts[0].total, 3);
  assert.equal(h.cohorts[0].retryPass, 1);
  assert.equal(h.cohorts[0].intermittent, true);
  await writeFile(
    join(f.project, "case.test.ts"),
    (await readFile(join(f.project, "case.test.ts"), "utf8")) +
      "\n// revision fix\n",
  );
  const fixedRev = commit(f),
    d = await invoke("pass"),
    h2 = testHistory(d, d.tests[0].id, [a, b, c, d]);
  assert.notEqual(fixedRev, rev);
  assert.equal(h2.cohorts.find((c) => c.key === fixedRev).intermittent, false);
  assert.equal(h2.cohorts.find((c) => c.key === fixedRev).total, 1);
  assert.equal(d.status, "passed");
});
test("native watch cycles refresh revision context and end verification instead of reusing first cycle metadata", async (t) => {
  const f = await fixture(t),
    file = join(f.project, "case.test.mjs");
  await writeFile(
    file,
    "import test from 'node:test';test('revision case',()=>{});",
  );
  const firstRev = commit(f);
  const command = captureProcess(
    spawn(
      process.execPath,
      [
        join(plugin, "server/cli.mjs"),
        "run",
        "--project",
        f.project,
        "--state-dir",
        f.state,
        "--runner",
        "node",
        "--watch",
        "--",
        "case.test.mjs",
      ],
      { cwd: f.project, stdio: ["ignore", "pipe", "pipe"] },
    ),
  );
  t.after(() => command.stop());
  const observe = (predicate) =>
    waitForTelemetry(async () => predicate(await readRuns(f.state)), {
      commands: [command],
      snapshot: () => readRuns(f.state),
    });
  const a = await observe((rs) => (rs[0]?.endedAt ? rs[0] : false));
  assert.equal(a.context.commit, firstRev);
  await writeFile(join(f.project, "revision.txt"), "second");
  const secondRev = commit(f);
  await writeFile(file, (await readFile(file, "utf8")) + "\n// new cycle\n");
  const b = await observe((rs) => (rs[1]?.endedAt ? rs[1] : false));
  assert.equal(b.context.commit, secondRev);
  assert.equal(b.context.verified, true);
  assert.equal(b.context.endCommit, secondRev);
  assert.equal(b.context.dirty, true);
  assert.notEqual(a.id, b.id);
  await command.stop();
});
