import { test, expect, afterAll } from "bun:test";
import { mkdtempSync, rmSync } from "node:fs";
import { tmpdir } from "node:os";
import { launch } from "./browser";
const dir = mkdtempSync(tmpdir() + "/paths-");
afterAll(() => rmSync(dir, { recursive: true, force: true }));
function cli(...args: string[]) {
  const result = Bun.spawnSync([process.execPath, "index.ts", ...args]);
  return {
    code: result.exitCode,
    text: result.stdout.toString() + result.stderr.toString(),
  };
}
test("validate checks named edges and rejects ambiguous cases without writing HTML", async () => {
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
test("validate rejects a missing first edge in a numbered use case", async () => {
  const file = dir + "/missing.md";
  await Bun.write(file, "## Example\n\n1. Missing ID\n2. `refund` Refund\n\n" + await Bun.file("demo/orders.md").text());
  const result = cli("validate", file);
  expect(result.code).toBe(1);
  expect(result.text).toContain("Example: missing edge ID at line 3");
});
test("validate ignores separate numbered lists without edges", async () => {
  const file = dir + "/notes.md";
  const source = await Bun.file("demo/orders.md").text();
  await Bun.write(file, source + "\n\n## Example\n\n1. `refund` Refund\n\nNotes:\n\n1. Read this\n2. Read that\n");
  expect(cli("validate", file).code).toBe(0);
});