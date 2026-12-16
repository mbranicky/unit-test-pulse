import test from "node:test";
import assert from "node:assert/strict";
import { mkdtemp, writeFile, rm } from "node:fs/promises";
import { join, resolve } from "node:path";
import { tmpdir } from "node:os";
import { spawn } from "node:child_process";
import {
  captureProcess,
  createGate,
  readRuns,
  waitForTelemetry,
  waitForRelease,
} from "./support/telemetry.mjs";
import { readLogs } from "../server/store.mjs";
import { activity } from "../shared/activity.mjs";
const plugin = resolve(import.meta.dirname, "..");
async function fixture(t, body, watch = false) {
  const root = await mkdtemp(join(tmpdir(), "pulse-activity-")),
    state = join(root, "state");
  const gate = createGate(root);
  await writeFile(join(root, "quiet.test.mjs"), body);
  const command = captureProcess(
    spawn(
      process.execPath,
      [
        join(plugin, "server/cli.mjs"),
        "run",
        "--project",
        root,
        "--state-dir",
        state,
        "--runner",
        "node",
        ...(watch ? ["--watch"] : []),
        "--",
        "quiet.test.mjs",
      ],
      {
        cwd: root,
        env: { ...process.env, UNIT_TEST_PULSE_TEST_GATE: gate.path },
        stdio: ["ignore", "pipe", "pipe"],
      },
    ),
  );
  t.after(async () => {
    await command.stop();
    await rm(root, { recursive: true, force: true });
  });
  return { root, state, gate, command };
}
const observe = (f, predicate) =>
  waitForTelemetry(predicate, {
    commands: [f.command],
    snapshot: () => readRuns(f.state),
  });
test("real quiet test progress survives rereads and ordinary output does not refresh it", async (t) => {
  const f = await fixture(
    t,
    `import test from 'node:test';test('warmup',()=>{});test('quiet',async()=>{const timer=setInterval(()=>console.log('ordinary heartbeat'),30);try{await (${waitForRelease.toString()})()}finally{clearInterval(timer)}});`,
  );
  const partial = await observe(f, async () => {
    const r = (await readRuns(f.state))[0];
    return r?.passed === 1 &&
      r.files.some((f) => f.observedStartedAt) &&
      r.lastProgressAt
      ? r
      : null;
  });
  const progress = partial.lastProgressAt;
  await observe(
    f,
    async () =>
      readLogs(partial.id, f.root, {}, f.state).entries.filter((e) =>
        e.text.includes("ordinary heartbeat"),
      ).length >= 3,
  );
  const again = (await readRuns(f.state))[0];
  assert.equal(again.lastProgressAt, progress);
  assert.equal(activity(again, Date.parse(progress) + 90000).quiet, true);
  assert.ok(again.files[0].observedStartedAt);
  await f.gate.release();
  const result = await f.command.done;
  assert.equal(result.code, 0, result.text);
  const ended = (await readRuns(f.state))[0];
  assert.ok(Date.parse(ended.lastProgressAt) > Date.parse(progress));
  assert.equal(activity(ended, Date.now() + 900000).quiet, false);
  assert.ok(ended.files[0].observedEndedAt);
});
test("native watch idle is waiting and cannot become an inactivity warning", async (t) => {
  const f = await fixture(
    t,
    "import test from 'node:test';test('works',()=>{});",
    true,
  );
  const idle = await observe(f, async () => {
    const r = (await readRuns(f.state)).find((r) => r.watching && r.endedAt);
    return r || null;
  });
  assert.equal(activity(idle, Date.now() + 900000).state, "idle");
  assert.equal(activity(idle, Date.now() + 900000).quiet, false);
});
