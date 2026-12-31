import { strict as assert } from "node:assert";
import { existsSync, mkdtempSync, rmSync, mkdirSync, copyFileSync, readFileSync, readdirSync, writeFileSync } from "node:fs";
import { join } from "node:path";
import { tmpdir } from "node:os";
import { execFileSync, spawn } from "node:child_process";
import { once } from "node:events";

// Exercise the real tarball outside this checkout, without dev dependencies.
const dir = mkdtempSync(join(tmpdir(), "pathmd-npm-"));
const env = { ...process.env, XDG_CONFIG_HOME: join(dir, "config"), PLAYWRIGHT_BROWSERS_PATH: join(dir, "empty") };
const cwd = join(dir, "wiki");
const cli = join(dir, "node_modules/.bin/pathmd");
function run(...args: string[]) {
  return execFileSync(cli, args, { cwd, env, encoding: "utf8", stdio: "pipe" });
}
try {
  execFileSync("bun", ["run", "build:npm"], { stdio: "inherit" });
  writeFileSync(join(dir, "package.json"), '{"private":true}');
  const archive = execFileSync("npm", ["pack", "./out/npm", "--silent", "--pack-destination", dir], { encoding: "utf8" }).trim();
  execFileSync("npm", ["install", "--ignore-scripts", "--no-audit", "--no-fund", join(dir, archive)], { cwd: dir, stdio: "inherit" });
  assert(!existsSync(join(dir, "node_modules/playwright")));
  const packageName = "@pathmd/cli";
  const manifest = JSON.parse(readFileSync(join(dir, "node_modules", packageName, "package.json"), "utf8"));
  assert.equal(manifest.name, packageName);
  assert.equal(manifest.version, JSON.parse(readFileSync("package.json", "utf8")).version);
  assert.deepEqual(manifest.bin, { pathmd: "pathmd.js" });
  assert(readdirSync(join(dir, "node_modules/.bin")).includes("pathmd"));
  assert(!existsSync(join(dir, "node_modules/.bin/paths")));
  assert(!existsSync(join(dir, "node_modules/.bin/pathsmd")));
  for (const command of [packageName, "pathmd"]) {
    assert.match(execFileSync("npx", ["--offline", command, "--help"], { cwd: dir, encoding: "utf8" }), /Usage: pathmd\b/);
  }
  mkdirSync(cwd);
  copyFileSync("demo/orders.md", join(cwd, "index.md"));
  run("validate", "index.md");
  run("build", ".", "-o", "../site");
  assert(existsSync(join(dir, "site/index.html")));
  run("render", "index.md", "--format", "widget", "-o", "../widget.html");
  assert(existsSync(join(dir, "widget.html")));
  assert.throws(() => run("render", "index.md", "--format", "svg", "-o", "../map.svg"),
    /Playwright is missing[\s\S]*\n  npm install -D @pathmd\/cli playwright\n  npx playwright install chromium --only-shell\n/);
  assert(!existsSync(join(dir, "map.svg")));
  for (const [workingDir, args] of [[cwd, ["serve", "index.md", "--port", "0"]], [cwd, ["serve", "--port", "0"]], [dir, ["serve", "wiki", "--port", "0"]], [cwd, []]] as const) {
    const server = spawn(cli, args, { cwd: workingDir, env, stdio: ["ignore", "pipe", "inherit"] });
    const exited = once(server, "exit");
    try {
      const [line] = await once(server.stdout, "data", { signal: AbortSignal.timeout(20000) });
      const url = String(line).match(/pathmd preview: (http:\/\/\S+)/)?.[1];
      assert(url, String(line));
      const response = await fetch(url, { signal: AbortSignal.timeout(5000) });
      assert(response.ok);
      assert.match(await response.text(), /Place order/i);
    } finally {
      server.kill();
      assert.deepEqual(await exited, [0, null], "preview should shut down cleanly on SIGTERM");
    }
  }
  if (process.argv.includes("--keep-tarball")) copyFileSync(join(dir, archive), "out/pathmd-cli.tgz");
  console.log("Installed pathmd: preview, validation, HTML and optional renderer OK");
} finally {
  rmSync(dir, { recursive: true, force: true });
}
