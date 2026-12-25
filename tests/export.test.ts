import { test, expect, afterAll } from "bun:test";
import { mkdtempSync, rmSync } from "node:fs";
import { join } from "node:path";
import { tmpdir } from "node:os";
import { pathToFileURL } from "node:url";
import { launch } from "./browser";
const dir = mkdtempSync(join(tmpdir(), "paths-export-"));
afterAll(() => rmSync(dir, { recursive: true, force: true }));
function render(out: string, ...args: string[]) {
  return renderSource("demo/orders.md", out, ...args);
}
function renderSource(source: string, out: string, ...args: string[]) {
  return Bun.spawnSync([
    process.execPath,
    "index.ts",
    "render",
    source,
    ...args,
    "-o",
    join(dir, out),
  ]);
}
function ok(out: string, ...args: string[]) {
  const result = render(out, ...args);
  expect(result.exitCode, result.stderr.toString()).toBe(0);
}
const url = (name: string) => pathToFileURL(join(dir, name)).href;
for (const format of ["svg", "widget"]) {
  test(`${format} isolates Mermaid edge labels with their paths`, async () => {
    const source = join(dir, `${format}.md`);
    await Bun.write(
      source,
      `# Labels

\`\`\`mermaid
flowchart LR
    A one@-->|First| B
    B two@-->|Second| C
\`\`\`

## Start

<!-- paths:flow -->
1. \`one\` Begin.
`,
    );
    const out = format === "svg" ? "labels.svg" : "labels.html";
    const result = renderSource(
      source,
      out,
      "--format",
      format,
      "--flow",
      "start",
      "--mode",
      "isolate",
    );
    expect(result.exitCode, result.stderr.toString()).toBe(0);
    const browser = await launch();
    try {
      const page = await browser.newPage();
      page.setDefaultTimeout(4000);
      await page.goto(url(out));
      await page
        .locator("path[data-id=two][data-state=hidden]")
        .waitFor({ state: "attached" });
      const labels = page.locator("g.edgeLabel");
      const first = labels.filter({ hasText: "First" });
      const second = labels.filter({ hasText: "Second" });
      expect(await first.isVisible()).toBe(true);
      expect(await second.getAttribute("data-state")).toBe("hidden");
      expect(await second.isVisible()).toBe(false);
      if (format === "widget") {
        await page.getByRole("button", { name: "Overview" }).click();
        await page.locator("path[data-id=two][data-state=default]").waitFor({
          state: "attached",
        });
        expect(await second.getAttribute("data-state")).toBe("default");
        expect(await first.isVisible()).toBe(true);
        expect(await second.isVisible()).toBe(true);
      }
    } finally {
      await browser.close();
    }
  }, 15000);
}
test("CLI rejects ambiguous presentation requests before publishing", async () => {
  for (const args of [
    ["--step", "0"],
    ["--mode", "progress"],
    ["--flow", "place-order", "--step", "6"],
    ["--controls", "none"],
    ["--steps"],
    ["--theme", "bogus"],
    ["--all", "--step", "3"],
  ]) {
    expect(render("bad.svg", "--format", "svg", ...args).exitCode).toBe(1);
  }
  expect(await Bun.file(join(dir, "bad.svg")).exists()).toBe(false);
}, 15000);
test("real widget and standalone SVG share numbered progress, clicking a badge changes step", async () => {
  const args = [
    "--flow",
    "cancel-order",
    "--mode",
    "progress",
    "--step",
    "4",
    "--numbers",
    "--theme",
    "dark",
  ];
  ok("progress.svg", "--format", "svg", ...args);
  ok("widget.html", "--format", "widget", ...args);
  const browser = await launch();
  try {
    const p = await browser.newPage();
    p.setDefaultTimeout(4000);
    for (const file of ["progress.svg", "widget.html"]) {
      await p.goto(url(file));
      await p.locator("[data-badge=refund]").waitFor();
      expect(
        await p
          .locator("path.flowchart-link[data-state=active]")
          .getAttribute("data-id"),
      ).toBe("refund");
      expect(
        await p.locator("path.flowchart-link[data-state=completed]").count(),
      ).toBe(3);
      expect(await p.locator("g[data-badge]").count()).toBe(4);
    }
    const badge = p.locator("[data-badge=route]");
    const box = (await badge.boundingBox())!;
    await p.mouse.move(box.x + box.width / 2, box.y + box.height / 2);
    await p.mouse.down();
    await p.mouse.move(box.x + 40, box.y + 30, { steps: 5 });
    await p.mouse.up();
    expect(await p.locator("path.active").getAttribute("data-id")).toBe(
      "refund",
    );
    await badge.click();
    await p.getByText("Step 2 of 5").waitFor();
    expect(await p.locator("path.active").getAttribute("data-id")).toBe(
      "route",
    );
    await p.goto(
      url("widget.html") +
        "?flow=place-order&mode=isolate&theme=print&numbers=1",
    );
    await p.locator("[data-badge=capture]").waitFor();
    expect(await p.locator("path[data-id=refund]").isVisible()).toBe(false);
    expect(await p.locator("body").getAttribute("data-theme")).toBe("print");
  } finally {
    await browser.close();
  }
}, 20000);
test("documented batch has a usable manifest, complete frames, accessible SVG and legend", async () => {
  ok(
    "batch",
    "--format",
    "svg",
    "--all",
    "--steps",
    "--mode",
    "progress",
    "--preset",
    "documented",
    "--theme",
    "print",
  );
  const manifest = await Bun.file(join(dir, "batch/manifest.json")).json();
  expect(manifest.files.length).toBe(17);
  for (const file of manifest.files)
    expect(await Bun.file(join(dir, "batch", file)).exists()).toBe(true);
  const b = await launch();
  try {
    const p = await b.newPage();
    await p.goto(url("batch/cancel-order/04-refund.svg"));
    expect(await p.locator("svg > title").textContent()).toContain(
      "Cancel order",
    );
    expect(await p.locator("svg > desc").count()).toBe(1);
    expect(await p.locator("script,foreignObject,parsererror").count()).toBe(0);
    expect(await p.locator("svg").textContent()).toContain(
      "A shopper can cancel",
    );
    expect(await p.locator("svg").textContent()).toContain(
      "Reverse the original charge",
    );
    expect(await p.locator("path.active").getAttribute("data-id")).toBe(
      "refund",
    );
  } finally {
    await b.close();
  }
}, 20000);
