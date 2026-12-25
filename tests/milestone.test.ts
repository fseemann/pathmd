import { test, expect, afterAll } from "bun:test";
import { mkdtempSync, rmSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
const dir = mkdtempSync(join(tmpdir(), "paths-milestone-"));
afterAll(() => rmSync(dir, { recursive: true, force: true }));
function json(code: number, ...args: string[]) {
  const result = Bun.spawnSync([
    process.execPath,
    "index.ts",
    ...args,
    "--format",
    "json",
  ]);
  expect(result.exitCode, result.stderr.toString()).toBe(code);
  expect(result.stderr.toString()).toBe("");
  return JSON.parse(result.stdout.toString());
}
const graph = [
  "```mermaid",
  "flowchart LR",
  " A authorize@--> B",
  " B save@--> C",
  "```",
].join("\n");
const flow = [
  "# Buy",
  "",
  "### Checkout",
  "",
  "[System architecture](map.md)",
  "",
  "<!-- paths:flow -->",
  "1. `authorize` Pay",
  "2. `save` Store",
].join("\n");
test("inspect tracks shared definitions, separate identical IDs and scoped node queries", async () => {
  const root = dir + "/wiki";
  await Bun.write(root + "/map.md", graph);
  await Bun.write(root + "/buy.md", flow);
  await Bun.write(
    root + "/local.md",
    graph.replace("A authorize", "X authorize") +
      "\n\n## Checkout\n\n<!-- paths:flow -->\n1. `authorize` Other",
  );
  const result = json(0, "inspect", root);
  expect(result.version).toBe(1);
  expect(result.summary).toMatchObject({ pages: 3, diagrams: 3, flows: 2 });
  expect(result.architecture.dependencies).toContainEqual({
    from: "buy.md",
    to: "map.md",
    kind: "architecture",
  });
  const [buy, local, map] = result.architecture.diagrams;
  expect(buy.definition).toEqual(map.id);
  expect(buy.id).not.toEqual(map.id);
  expect(local.definition).not.toEqual(map.id);
  expect(buy.edges.authorize).toEqual(["A", "B"]);
  expect(local.edges.authorize).toEqual(["X", "B"]);
  expect(buy.flows[0]).toMatchObject({ slug: "checkout", steps: [{ line: 8, column: 5 }, { line: 9, column: 5 }] });
  expect(JSON.stringify(result)).not.toContain("<svg");
  expect(
    json(0, "inspect", root, "--node", "X").matches.map(
      (m: { path: string }) => m.path,
    ),
  ).toEqual(["local.md"]);
}, 30000);
test("collects independent diagnostics with original locations, suggestions and JSON-only stdout", async () => {
  const root = dir + "/bad";
  await Bun.write(root + "/map.md", graph);
  await Bun.write(
    root + "/buy.md",
    flow.replace("authorize", "authorise").replace("`save`", "`lost`"),
  );
  await Bun.write(
    root + "/links.md",
    "Intro\n\n[Broken](missing.md)\n\n[Other](other.md)",
  );
  const { diagnostics, valid } = json(1, "validate", root);
  expect(valid).toBe(false);
  expect(diagnostics).toContainEqual(
    expect.objectContaining({
      code: "P001",
      severity: "error",
      path: "buy.md",
      line: 8,
      column: 5,
      suggestion: "authorize",
    }),
  );
  expect(
    diagnostics
      .filter((d: { severity: string }) => d.severity === "error")
      .map((d: { line: number }) => d.line)
      .sort(),
  ).toEqual([3, 5, 8, 9]);
}, 15000);
test("only standalone validation rejects multiple diagrams", async () => {
  const root = dir + "/multiple";
  const file = root + "/pair.md";
  await Bun.write(file, graph + "\n\n" + graph);
  expect(json(0, "inspect", file).summary.diagrams).toBe(2);
  expect(json(0, "validate", root).summary.diagrams).toBe(2);
  expect(json(1, "validate", file).diagnostics).toContainEqual(
    expect.objectContaining({ code: "P005", severity: "error" }),
  );
}, 15000);
test("strict promotes warnings but not info; warnings can be disabled", async () => {
  const file = dir + "/flow.md";
  await Bun.write(file, graph + "\n\n## Buy\n\n<!-- paths:flow -->\n1. `authorize` Pay");
  expect(json(0, "validate", file).diagnostics).toContainEqual(
    expect.objectContaining({ code: "P101", line: 4 }),
  );
  expect(json(1, "validate", file, "--strict").valid).toBe(false);
  expect(
    json(0, "validate", file, "--strict", "--ignore", "P101").diagnostics,
  ).toEqual([]);
}, 15000);
test("flags unreachable and disconnected interactions, reports malformed files without aborting the wiki", async () => {
  const root = dir + "/lint";
  await Bun.write(
    root + "/graph.md",
    graph.replace("B save", "X save") +
      "\n\n## Pay\n\n<!-- paths:flow -->\n1. `authorize` Go\n2. `save` Store",
  );
  await Bun.write(root + "/broken.md", graph.replace("save@", "authorize@"));
  await Bun.write(root + "/plain.md", graph);
  const codes = json(1, "validate", root).diagnostics.map(
    (d: { code: string }) => d.code,
  );
  expect(codes).toEqual(
    expect.arrayContaining(["P002", "P102", "P103", "P201"]),
  );
}, 15000);
