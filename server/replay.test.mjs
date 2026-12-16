import test from "node:test";
import assert from "node:assert/strict";
import { captureReplay, rerunSelection } from "./replay.mjs";
const file = { id: "f", file: "/p/a.test.js" },
  a = {
    id: "a",
    fileId: "f",
    file: file.file,
    titlePath: ["suite", "uses [coupon].$"],
    status: "failed",
    retry: 0,
  };
const run = {
  runner: "vitest",
  files: [file],
  tests: [
    a,
    { ...a, id: "b", titlePath: ["passes"], status: "passed", retry: 2 },
  ],
  replay: { args: ["--config", "config.ts"] },
};
test("safe options preserve configuration and startup while secrets/unknown options disable replay", () => {
  let r = captureReplay(
    ["--config", "cfg.ts", "--testNamePattern", "old", "file.test.ts"],
    {},
    ["--import", "./boot.mjs"],
  );
  assert.equal(r.available, true);
  assert.deepEqual(r.args, ["--config", "cfg.ts"]);
  assert.deepEqual(r.nodeArgs, ["--import", "./boot.mjs"]);
  assert.equal(captureReplay(["--token", "PRIVATE"], {}, []).available, false);
  assert.equal(
    captureReplay(["--reporter-options", "token=PRIVATE"], {}, []).available,
    false,
  );
  assert.equal(
    captureReplay(["--config", "https://user:secret@example.com"], {}, [])
      .available,
    false,
  );
});
test("exact patterns escape titles and preserve configuration; flaky retries counted once", () => {
  const p = rerunSelection(run);
  assert.equal(p.reason, null);
  assert.ok(p.commands[0].args.includes("--config"));
  assert.match(p.commands[0].pattern, /\\\[coupon\\\]/);
  assert.ok(new RegExp(p.commands[0].pattern).test("suite uses [coupon].$"));
  assert.equal(rerunSelection(run, { kind: "flaky" }).commands.length, 1);
  assert.equal(rerunSelection({ ...run, tests: [] }).commands.length, 0);
});
test("Node and duplicate full titles require an explicit entire-file alternative", () => {
  for (const r of [
    { ...run, runner: "node" },
    { ...run, tests: [a, { ...a, id: "duplicate" }] },
  ]) {
    assert.equal(rerunSelection(r).requiresFileFallback, true);
    const p = rerunSelection(r, { fileFallback: true });
    assert.equal(p.requiresFileFallback, false);
    assert.equal(p.commands[0].scope, "file");
    assert.ok(!p.commands[0].pattern);
  }
});

test("shared replay context distinguishes historical captures, unsupported native options and captured commands", async () => {
  const { replayContext } = await import("./replay.mjs");
  const legacy = replayContext({});
  assert.equal(legacy.available, false);
  assert.match(legacy.reason, /current helper/);
  assert.deepEqual(replayContext({ replay: { available: true } }), {
    available: true,
    reason: null,
  });
  assert.equal(
    replayContext({
      replay: { available: false, reason: "Native option unavailable" },
    }).reason,
    "Native option unavailable",
  );
});
