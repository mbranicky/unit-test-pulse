import test from "node:test";
import assert from "node:assert/strict";
import { createState, reduce, snapshot } from "./model.mjs";
import { activity, serverClock } from "../shared/activity.mjs";
const iso = (n) => new Date(n).toISOString();
const run = {
  status: "running",
  watching: false,
  startedAt: iso(0),
  updatedAt: iso(1000),
  endedAt: null,
  lastProgressAt: iso(1000),
  files: [
    {
      id: "f",
      file: "/p/quiet.test.js",
      status: "running",
      observedStartedAt: iso(500),
    },
  ],
};
test("activity threshold boundaries and observed file timing are explicit", () => {
  let a = activity(run, 90999);
  assert.equal(a.quiet, false);
  a = activity(run, 91000);
  assert.equal(a.quiet, true);
  assert.equal(a.seconds, 90);
  assert.equal(a.activeFiles[0].elapsed, 90500);
  assert.equal(a.runElapsed, 91000);
});
test("watch idle, completion, cancellation and disconnection never become inactivity warnings", () => {
  for (const r of [
    { ...run, status: "passed", endedAt: iso(2000) },
    { ...run, status: "interrupted", endedAt: null },
    { ...run, status: "passed", endedAt: iso(2000), watching: true },
  ]) {
    const a = activity(r, 900000);
    assert.equal(a.quiet, false);
    assert.equal(a.activeFiles.length, 0);
    assert.equal(a.runElapsed, r.endedAt ? 2000 : 1000);
  }
  const d = activity(run, 900000, false);
  assert.equal(d.state, "disconnected");
  assert.equal(d.quiet, false);
  assert.equal(d.seconds, null);
});
test("legacy/unknown timing and client clock offsets do not invent authoritative zeros or stalls", () => {
  assert.equal(
    activity({ ...run, lastProgressAt: undefined }, 900000).seconds,
    null,
  );
  assert.equal(
    activity({ ...run, startedAt: "invalid", lastProgressAt: null }, 900000)
      .runElapsed,
    null,
  );
  assert.equal(
    activity({ ...run, lastProgressAt: iso(900001) }, 900000).quiet,
    false,
  );
  assert.equal(serverClock(1000000, iso(5000), 999000), 6000);
  assert.equal(serverClock(1000000, iso(5000), 0), 5000);
  assert.equal(activity({ ...run, lastProgressAt: null }, 90000).quiet, true);
});
test("only meaningful normalized progress changes its persisted timestamp", (t) => {
  t.mock.timers.enable({ apis: ["Date"], now: 1000 });
  const state = createState({ id: "a".repeat(32), runner: "node" });
  reduce(state, { type: "start", files: [] });
  const first = state.lastProgressAt;
  t.mock.timers.tick(1000);
  reduce(state, { type: "notice", message: "ordinary notice" });
  assert.equal(state.lastProgressAt, first);
  reduce(state, { type: "log", record: { text: "console" } });
  assert.equal(state.lastProgressAt, first);
  reduce(state, {
    type: "file",
    file: { id: "f", file: "a.test.js", status: "running" },
  });
  const start = state.lastProgressAt;
  assert.equal(state.files.get("f").observedStartedAt, start);
  t.mock.timers.tick(1000);
  reduce(state, {
    type: "file",
    file: { id: "f", file: "a.test.js", status: "running" },
  });
  assert.equal(state.lastProgressAt, start);
  reduce(state, {
    type: "test",
    test: {
      id: "t",
      fileId: "f",
      status: "running",
      retry: 0,
      duration: null,
      errors: [],
    },
  });
  const progress = state.lastProgressAt;
  t.mock.timers.tick(1000);
  reduce(state, {
    type: "test",
    test: {
      id: "t",
      fileId: "f",
      status: "running",
      retry: 0,
      duration: null,
      errors: [],
    },
  });
  assert.equal(state.lastProgressAt, progress);
  reduce(state, {
    type: "test",
    test: { id: "t", fileId: "f", status: "passed", duration: 1 },
  });
  assert.notEqual(state.lastProgressAt, progress);
  reduce(state, { type: "file", file: { id: "f", status: "passed" } });
  reduce(state, { type: "end", watching: true });
  assert.equal(activity(snapshot(state), 999999).state, "idle");
  assert.equal(createState({}).lastProgressAt, null);
});

test("captured interruption stops file activity without claiming complete collection", () => {
  const state = createState({});
  reduce(state, { type: "start", files: [{ id: "f", file: "quiet.test.js" }] });
  reduce(state, { type: "file", file: { id: "f", status: "running" } });
  reduce(state, { type: "end", interrupted: true });
  const run = snapshot(state);
  assert.equal(run.files[0].status, "cancelled");
  assert.equal(run.totalComplete, false);
  assert.equal(activity(run, Date.now() + 999999).activeFiles.length, 0);
});
