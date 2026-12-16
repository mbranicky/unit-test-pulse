import { createHash } from "node:crypto";
import { execFileSync } from "node:child_process";
import { readFileSync, existsSync, statSync } from "node:fs";
import { join, resolve } from "node:path";
// Metadata contains no raw arguments or environment values. This describes captured
// command/configuration scope, not an assertion that the whole environment matches.
function buildContext(
  project,
  runner,
  args,
  executable,
  nodeVersion = process.version,
) {
  const hash = createHash("sha256");
  hash.update(JSON.stringify([runner, executable, args, nodeVersion]));
  const configs = [
    "package.json",
    "package-lock.json",
    "npm-shrinkwrap.json",
    "pnpm-lock.yaml",
    "yarn.lock",
    "vitest.config.ts",
    "vitest.config.js",
    "vitest.config.mts",
    "vitest.config.mjs",
    "jest.config.cjs",
    "jest.config.js",
    "jest.config.ts",
    ".mocharc.json",
    ".mocharc.yml",
    ".mocharc.yaml",
    ".mocharc.cjs",
    "bunfig.toml",
    "spec/support/jasmine.json",
    "spec/support/jasmine.mjs",
  ];
  for (let i = 0; i < args.length; i++)
    if (
      ["--config", "--require", "--import", "--loader", "-r"].includes(
        args[i],
      ) &&
      args[i + 1]
    )
      configs.push(args[i + 1]);
  for (const arg of args) {
    const m = arg.match(/^--(?:config|require|import|loader)=(.+)$/);
    if (m) configs.push(m[1]);
  }
  for (const name of [...new Set(configs)].sort()) {
    const path = resolve(project, name);
    if (existsSync(path) && statSync(path).isFile()) {
      if (statSync(path).size > 32 * 1024 * 1024)
        return {
          fingerprint: null,
          branch: null,
          commit: null,
          dirty: null,
          notice: "Configuration exceeds capture limit.",
        };
      hash.update(name);
      hash.update(readFileSync(path));
    }
  }
  const git = (a) => {
    try {
      return execFileSync("git", ["-C", project, ...a], {
        encoding: "utf8",
        stdio: ["ignore", "pipe", "ignore"],
        timeout: 2000,
      }).trim();
    } catch {
      return null;
    }
  };
  const dirtyStatus = git(["status", "--porcelain"]);
  return {
    fingerprint: hash.digest("hex"),
    branch: git(["branch", "--show-current"]),
    commit: git(["rev-parse", "HEAD"]),
    dirty: dirtyStatus === null ? null : Boolean(dirtyStatus),
    notice:
      "Captured command/configuration scope only; environment values are not recorded.",
  };
}

// Metadata is best-effort: a changing/unreadable config must not change native exit behavior.
export function captureContext(...args) {
  try {
    return buildContext(...args);
  } catch {
    return {
      fingerprint: null,
      branch: null,
      commit: null,
      dirty: null,
      notice: "Configuration context was unavailable while reading.",
    };
  }
}
