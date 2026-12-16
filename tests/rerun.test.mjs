import test from "node:test";
import assert from "node:assert/strict";
import {
  mkdtemp,
  mkdir,
  writeFile,
  readFile,
  symlink,
  rm,
  readdir,
  unlink,
  access,
} from "node:fs/promises";
import { tmpdir } from "node:os";
import { join, resolve } from "node:path";
import { spawnSync } from "node:child_process";
import { prepareRerun, createRerunManager } from "../server/rerun.mjs";
const plugin = resolve(import.meta.dirname, "..");
for (const runner of ["node", "vitest", "jest", "mocha", "bun", "jasmine"])
  test(`${runner}: reviewed rerun preserves configuration and excludes unselected tests where exact`, async (t) => {
    const root = await mkdtemp(join(tmpdir(), "pulse-rerun-")),
      state = join(root, "state");
    t.after(() => rm(root, { recursive: true, force: true }));
    await symlink(
      join(plugin, "node_modules"),
      join(root, "node_modules"),
      "dir",
    );
    await writeFile(
      join(root, "package.json"),
      JSON.stringify({
        private: true,
        type: ["node", "vitest", "bun"].includes(runner)
          ? "module"
          : "commonjs",
      }),
    );
    const marker = join(root, "passing-ran"),
      write = `require('node:fs').writeFileSync(${JSON.stringify(marker)},'ran')`,
      esmWrite = `fs.writeFileSync(${JSON.stringify(marker)},'ran')`;
    let body,
      file,
      extra = [];
    if (runner === "node") {
      file = "main.test.mjs";
      await writeFile(join(root, "boot.mjs"), "globalThis.boot=true");
      extra = ["--import", "./boot.mjs"];
      body = `import {test} from 'node:test';import assert from 'node:assert/strict';import fs from 'node:fs';test('target failure',()=>{assert.equal(globalThis.boot,true);assert.equal(1,2)});test('unselected pass',()=>{${esmWrite}});`;
    }
    if (runner === "vitest" || runner === "bun") {
      file = "main.test.ts";
      body = `import {test,expect} from '${runner === "bun" ? "bun:test" : "vitest"}';import fs from 'node:fs';test('target failure',()=>{expect(globalThis.boot).toBe(true);expect(1).toBe(2)});test('unselected pass',()=>{${esmWrite}});`;
      await writeFile(join(root, "boot.mjs"), "globalThis.boot=true");
      if (runner === "vitest")
        await writeFile(
          join(root, "vitest.config.ts"),
          "export default {test:{setupFiles:['./boot.mjs']}};",
        );
      else
        await writeFile(
          join(root, "bunfig.toml"),
          '[test]\npreload=["./boot.mjs"]\n',
        );
    }
    if (["jest", "mocha", "jasmine"].includes(runner)) {
      file = "main.test.cjs";
      await writeFile(join(root, "boot.cjs"), "globalThis.boot=true");
      const it = runner === "jest" ? "test" : "it";
      const assertion =
        runner === "mocha"
          ? "require('node:assert/strict').equal(globalThis.boot,true);require('node:assert/strict').equal(1,2)"
          : "expect(globalThis.boot).toBe(true);expect(1).toBe(2)";
      body = `${it}('target failure',()=>{${assertion}});${it}('unselected pass',()=>{${write}});`;
      if (runner === "jest")
        await writeFile(
          join(root, "jest.config.cjs"),
          "module.exports={setupFiles:['./boot.cjs'],testMatch:['**/*.test.cjs']}",
        );
      if (runner === "mocha") {
        await writeFile(
          join(root, ".mocharc.json"),
          JSON.stringify({ spec: ["*.test.cjs"], require: ["./boot.cjs"] }),
        );
        await writeFile(
          join(root, "other.test.cjs"),
          `it('target failure',()=>require('node:fs').writeFileSync(${JSON.stringify(join(root, "other-ran"))},'ran'))`,
        );
      }
      if (runner === "jasmine") {
        await mkdir(join(root, "spec/support"), { recursive: true });
        await writeFile(
          join(root, "spec/support/jasmine.json"),
          JSON.stringify({
            spec_dir: "",
            spec_files: ["*.test.cjs"],
            helpers: ["boot.cjs"],
            env: { random: false },
          }),
        );
      }
    }
    await writeFile(join(root, file), body);
    if (runner !== "node" && runner !== "mocha") {
      const other =
        runner === "vitest" || runner === "bun"
          ? `import {test} from '${runner === "bun" ? "bun:test" : "vitest"}';import fs from 'node:fs';test('target failure',()=>fs.writeFileSync(${JSON.stringify(join(root, "other-ran"))},'ran'));`
          : `${runner === "jest" ? "test" : "it"}('target failure',()=>require('node:fs').writeFileSync(${JSON.stringify(join(root, "other-ran"))},'ran'));`;
      await writeFile(join(root, file.replace("main", "other")), other);
    }
    const result = spawnSync(
      process.execPath,
      [
        join(plugin, "server/cli.mjs"),
        "run",
        "--project",
        root,
        "--state-dir",
        state,
        "--runner",
        runner,
        "--",
        ...extra,
        file,
      ],
      { cwd: root, encoding: "utf8", timeout: 20000 },
    );
    assert.equal(
      result.status,
      runner === "jasmine" ? 3 : 1,
      result.stderr + result.stdout,
    );
    const id = (await readdir(join(state, "runs")))[0],
      summary = join(state, "runs", id, "summary.json"),
      bytes = await readFile(summary),
      run = JSON.parse(bytes);
    await unlink(marker);
    if (runner !== "node")
      await unlink(join(root, "other-ran")).catch((e) => {
        if (e.code !== "ENOENT") throw e;
      });
    const input =
        runner === "node"
          ? { kind: "failed", fileFallback: true }
          : { kind: "failed" },
      plan = prepareRerun(run, input);
    assert.equal(plan.reason, null, JSON.stringify(plan));
    assert.equal(plan.requiresFileFallback, false);
    const manager = createRerunManager({
      helper: async () => join(plugin, "server/cli.mjs"),
      root: state,
    });
    t.after(() => manager.dispose());
    const [first, duplicate] = await Promise.all([
      manager.start(run, input, root),
      manager.start(run, input, root),
    ]);
    assert.equal(first.id, duplicate.id);
    let job;
    for (let i = 0; i < 400; i++) {
      job = manager.status(first.id, root);
      if (job.status !== "running") break;
      await new Promise((r) => setTimeout(r, 10));
    }
    assert.equal(job.status, "completed", JSON.stringify(job));
    assert.deepEqual(job.exits, [result.status]);
    assert.equal(job.runIds.length, 1);
    const captured = JSON.parse(
      await readFile(
        join(state, "runs", job.runIds[0], "summary.json"),
        "utf8",
      ),
    );
    assert.equal(captured.rerunOf, id);
    assert.ok(!captured.batch);
    assert.deepEqual(await readFile(summary), bytes);
    if (runner === "node") await access(marker);
    else await assert.rejects(access(marker));
    if (runner !== "node")
      await assert.rejects(access(join(root, "other-ran")));
  });

test("owned rerun cancellation preserves the source and records interruption", async (t) => {
  const root = await mkdtemp(join(tmpdir(), "pulse-rerun-cancel-")),
    state = join(root, "state");
  t.after(() => rm(root, { recursive: true, force: true }));
  const file = join(root, "quiet.test.mjs");
  await writeFile(file, "import test from 'node:test';test('quiet',()=>{});");
  let result = spawnSync(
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
      "--",
      "quiet.test.mjs",
    ],
    { encoding: "utf8" },
  );
  assert.equal(result.status, 0, result.stderr);
  const id = (await readdir(join(state, "runs")))[0],
    summary = join(state, "runs", id, "summary.json"),
    bytes = await readFile(summary),
    run = JSON.parse(bytes);
  await writeFile(
    file,
    `import test from 'node:test';import fs from 'node:fs';test('quiet',async()=>{fs.writeFileSync(${JSON.stringify(join(root, "active"))},"active");await new Promise(r=>setTimeout(r,300000))});`,
  );
  const manager = createRerunManager({
    helper: async () => join(plugin, "server/cli.mjs"),
    root: state,
  });
  t.after(() => manager.dispose());
  const job = await manager.start(run, { fileId: run.files[0].id }, root);
  let started = false;
  for (let i = 0; i < 200; i++) {
    const active = await access(join(root, "active")).then(
      () => true,
      () => false,
    );
    if (active) {
      started = true;
      break;
    }
    await new Promise((r) => setTimeout(r, 10));
  }
  assert.ok(started);
  manager.cancel(job.id, root);
  let status;
  for (let i = 0; i < 800; i++) {
    status = manager.status(job.id, root);
    if (status.status !== "running") break;
    await new Promise((r) => setTimeout(r, 10));
  }
  assert.equal(status.status, "cancelled");
  assert.deepEqual(await readFile(summary), bytes);
  assert.equal(status.runIds.length, 1);
  const captured = JSON.parse(
    await readFile(
      join(state, "runs", status.runIds[0], "summary.json"),
      "utf8",
    ),
  );
  assert.notEqual(captured.status, "passed");
});
