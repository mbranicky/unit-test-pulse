import assert from "node:assert/strict";
import { test } from "node:test";
import { mkdtemp, writeFile, readFile, mkdir, rm } from "node:fs/promises";
import { homedir, tmpdir } from "node:os";
import { join, resolve, dirname } from "node:path";
import { fileURLToPath } from "node:url";
import { execFile } from "node:child_process";
import { promisify } from "node:util";
import { helperDirectory } from "./runtime.ts";
const exec = promisify(execFile);
const source = resolve(dirname(fileURLToPath(import.meta.url)), "..");

test("helper location preserves the default and rejects relative overrides", () => {
  const expected = join(homedir(), ".local/share/unit-test-pulse");
  assert.equal(helperDirectory({}), expected);
  assert.equal(helperDirectory({ UNIT_TEST_PULSE_HELPER_DIR: "  " }), expected);
  assert.equal(helperDirectory({ UNIT_TEST_PULSE_HELPER_DIR: join(tmpdir(), "private", "..", "helper") }), resolve(tmpdir(), "helper"));
  assert.throws(() => helperDirectory({ UNIT_TEST_PULSE_HELPER_DIR: "relative/helper" }), /absolute path/);
});

test("isolated helper installs keep launchers separate and bundle the locked WebSocket runtime", async () => {
  const root = await mkdtemp(join(tmpdir(), "pulse-helper-install-"));
  try {
    const cli = join(root, "paseo-test.mjs");
    await writeFile(cli, `#!/usr/bin/env node\nconsole.log(${JSON.stringify(JSON.stringify([{ id: "unit-test-pulse", path: source }]))});\n`, { mode: 0o700 });
    async function install(folder) {
      const { stdout } = await exec(process.execPath, ["--input-type=module", "-e", 'import {installHelper} from "./server/runtime.ts"; console.log(await installHelper());'], {
        cwd: source, env: { ...process.env, PASEO_BIN: cli, UNIT_TEST_PULSE_HELPER_DIR: folder },
      });
      return stdout.trim();
    }
    const first = await install(join(root, "one"));
    const before = await readFile(first, "utf8");
    const second = await install(join(root, "two"));
    assert.equal(first, join(root, "one/cli.mjs"));
    assert.equal(second, join(root, "two/cli.mjs"));
    assert.equal(await readFile(first, "utf8"), before);
    assert.match(before, /Managed by the unit-test-pulse/);
    const target = new URL(JSON.parse(before.match(/from ("[^"\n]+")/)[1]));
    const ws = JSON.parse(await readFile(new URL("node_modules/ws/package.json", target), "utf8"));
    const locked = JSON.parse(await readFile(join(source, "npm-shrinkwrap.json"), "utf8"));
    assert.equal(ws.version, locked.packages["node_modules/ws"].version);
    const foreign = join(root, "foreign");
    await mkdir(foreign);
    await writeFile(join(foreign, "cli.mjs"), "user-owned launcher\n");
    await assert.rejects(install(foreign), /does not own/);
    assert.equal(await readFile(join(foreign, "cli.mjs"), "utf8"), "user-owned launcher\n");
  } finally { await rm(root, { recursive: true, force: true }); }
});
