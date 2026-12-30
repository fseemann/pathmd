import { strict as assert } from "node:assert";
import { existsSync, mkdtempSync, rmSync, mkdirSync, copyFileSync, writeFileSync } from "node:fs";
import { join } from "node:path";
import { tmpdir } from "node:os";
import { execFileSync, spawn } from "node:child_process";
import { once } from "node:events";

// Exercise the real tarball outside this checkout, without dev dependencies.
const dir = mkdtempSync(join(tmpdir(), "paths-npm-"));
const env = { ...process.env, PLAYWRIGHT_BROWSERS_PATH: join(dir, "empty") };
const cwd = join(dir, "wiki");
const cli = join(dir, "node_modules/pathsmd/paths.js");
function run(...args: string[]) {
  return execFileSync("node", [cli, ...args], { cwd, env, encoding: "utf8", stdio: "pipe" });
}
try {
  execFileSync("bun", ["run", "build:npm"], { stdio: "inherit" });
  writeFileSync(join(dir, "package.json"), '{"private":true}');
  const archive = execFileSync("npm", ["pack", "./out/npm", "--silent", "--pack-destination", dir], { encoding: "utf8" }).trim();
  execFileSync("npm", ["install", "--ignore-scripts", "--no-audit", "--no-fund", join(dir, archive)], { cwd: dir, stdio: "inherit" });
  assert(!existsSync(join(dir, "node_modules/playwright")));
  assert.match(execFileSync("npx", ["--offline", "pathsmd", "--help"], { cwd: dir, encoding: "utf8" }), /Usage: paths/);
  mkdirSync(cwd);
  copyFileSync("demo/orders.md", join(cwd, "index.md"));
  assert.match(execFileSync("npx", ["--offline", "paths", "--help"], { cwd: dir, encoding: "utf8" }), /Usage: paths/);
  run("validate", "index.md");
  run("build", ".", "-o", "../site");
  assert(existsSync(join(dir, "site/index.html")));
  run("render", "index.md", "--format", "widget", "-o", "../widget.html");
  assert(existsSync(join(dir, "widget.html")));
  assert.throws(() => run("render", "index.md", "--format", "svg", "-o", "../map.svg"),
    /Playwright is missing[\s\S]*\n  npm install -D pathsmd playwright\n  npx playwright install chromium --only-shell\n/);
  assert(!existsSync(join(dir, "map.svg")));
  const server = spawn("node", [cli], { cwd, env, stdio: ["ignore", "pipe", "inherit"] });
  const exited = once(server, "exit");
  try {
    const [line] = await once(server.stdout, "data", { signal: AbortSignal.timeout(20000) });
    const url = String(line).split("Paths preview: ")[1]!.trim();
    assert((await fetch(url)).ok);
  } finally {
    server.kill();
    await exited;
  }
  console.log("Installed pathsmd: preview, validation, HTML and optional renderer OK");
} finally {
  rmSync(dir, { recursive: true, force: true });
}
