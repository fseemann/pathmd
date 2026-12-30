import { test, expect, afterAll } from "bun:test";
import { mkdtempSync, rmSync } from "node:fs";
import { tmpdir } from "node:os";
const dir = mkdtempSync(tmpdir() + "/paths-");
afterAll(() => rmSync(dir, { recursive: true, force: true }));
function cli(...args: string[]) {
  const result = Bun.spawnSync([process.execPath, "index.ts", ...args]);
  return {
    code: result.exitCode,
    text: result.stdout.toString() + result.stderr.toString(),
  };
}
test("help lists commands and explains each without requiring input", () => {
  const overview = cli("--help");
  expect(overview.code).toBe(0);
  expect(overview.text).toContain("--help");
  expect(cli("-h")).toEqual(overview);
  for (const [command, flag] of Object.entries({
    render: "--toolbar", build: "--out", validate: "--strict",
    inspect: "--node", serve: "--port",
  })) {
    expect(overview.text).toContain(command);
    const help = cli(command, "--help");
    expect(help.code).toBe(0);
    expect(help.text).toContain(`Usage: pathmd ${command} `);
    expect(help.text).toContain(flag);
    expect(help.text).toContain(`Example: pathmd ${command} `);
  }
});
test("validate checks named edges and rejects ambiguous flows without writing HTML", async () => {
  const source = await Bun.file("demo/orders.md").text();
  const file = dir + "/bad.md";
  expect(cli("validate", "demo/orders.md").code).toBe(0);
  for (const [a, b, message] of [
    ["`refund`", "`typo`", "unknown edge typo"],
    ["## Cancel order", "## Place order", "duplicate"],
    ["refund@", "capture@", "duplicate"],
    ["`refund`", "refund", "missing edge"],
  ]) {
    await Bun.write(file, source.replace(a, b));
    const result = cli("validate", file);
    expect(result.code).toBe(1);
    expect(result.text).toContain(message);
  }
}, 20000);
test("validate rejects a missing first edge in a marked flow", async () => {
  const file = dir + "/missing.md";
  await Bun.write(file, "## Example\n\n<!-- paths:flow -->\n1. Missing ID\n2. `refund` Refund\n\n" + await Bun.file("demo/orders.md").text());
  const result = cli("validate", file);
  expect(result.code).toBe(1);
  expect(result.text).toContain("Example: missing edge ID at line 4");
});
test("validate ignores unmarked numbered lists even when they start with edge IDs", async () => {
  const file = dir + "/notes.md";
  const source = await Bun.file("demo/orders.md").text();
  await Bun.write(file, source + "\n\n## Example\n\n<!-- paths:flow -->\n1. `refund` Refund\n\nNotes:\n\n1. `notAnEdge` Read this\n2. Read that\n");
  expect(cli("validate", file).code).toBe(0);
});
test("the legacy render flag is not an alias", () => {
  const result = cli("render", "demo/orders.md", "--usecase", "place-order", "-o", dir + "/legacy.html");
  expect(result.code).toBe(1);
  expect(result.text).toContain("--usecase");
});