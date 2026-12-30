import { test, expect, afterAll } from "bun:test";
import { mkdtempSync, rmSync } from "node:fs";
import { tmpdir } from "node:os";
import { launch } from "./browser";
const dir = mkdtempSync(tmpdir() + "/renders-");
afterAll(() => rmSync(dir, { recursive: true, force: true }));
function render(input: string, ...args: string[]) {
  const result = Bun.spawnSync([
    process.execPath,
    "index.ts",
    "render",
    input,
    ...args,
  ]);
  expect(result.exitCode, result.stderr.toString()).toBe(0);
}
test("plain Mermaid cylinders render with visible caps and labels in widgets and SVG", async () => {
  const input = dir + "/stores.md";
  await Bun.write(input, '```mermaid\nflowchart LR\n A[(Orders)] --> B@{ shape: cyl, label: "Archive" }\n```');
  const browser = await launch();
  try {
    const page = await browser.newPage();
    for (const format of ["widget", "svg"]) {
      const file = dir + (format === "svg" ? "/stores.svg" : "/stores.html");
      if (format === "svg") {
        const source = await Bun.file(input).text();
        await Bun.write(input, source.replace("flowchart LR", "---\nconfig:\n  htmlLabels: true\n---\nflowchart LR"));
      }
      render(input, "--format", format, "-o", file);
      await page.goto("file://" + file);
      expect(await page.locator("g.node text").allTextContents()).toEqual(["Orders", "Archive"]);
      const caps = await page.locator("g.node path").evaluateAll(paths => paths.map(path =>
        path.getBoundingClientRect().height > 0 && getComputedStyle(path).stroke !== "none" &&
        (path.getAttribute("d")?.match(/a/gi)?.length ?? 0) >= 3));
      expect(caps).toEqual([true, true]);
    }
  } finally {
    await browser.close();
  }
}, 15000);

test("the bundled Mermaid flowchart shape catalog survives SVG export", async () => {
  const shapes = `rect rounded stadium fr-rect cyl datastore folder bucket console browser
    person circle bang cloud diam hex lean-r lean-l trap-b trap-t dbl-circ text notch-rect
    lin-rect sm-circ fr-circ fork hourglass brace brace-r braces bolt doc delay h-cyl lin-cyl
    curv-trap div-rect tri win-pane f-circ notch-pent flip-tri sl-rect docs st-rect bow-rect
    cross-circ tag-doc tag-rect flag odd lin-doc`.split(/\s+/);
  const input = dir + "/catalog.md";
  const file = dir + "/catalog.svg";
  await Bun.write(input, ["```mermaid", "flowchart TB",
    ...shapes.map((shape, i) => `N${i}@{ shape: ${shape}, label: "${shape}" }`),
    "```"].join("\n"));
  render(input, "--format", "svg", "-o", file);
  const browser = await launch();
  try {
    const page = await browser.newPage();
    await page.goto("file://" + file);
    const visible = await page.locator("g.node[data-node]").evaluateAll(nodes => nodes
      .filter(node => node.getBoundingClientRect().width > 0 && node.getBoundingClientRect().height > 0)
      .map(node => node.getAttribute("data-node")));
    expect(visible.sort()).toEqual(shapes.map((_, i) => `N${i}`).sort());
  } finally {
    await browser.close();
  }
}, 15000);

test("focused flows preserve styled cylinders, solid symbols and thick labeled arrows", async () => {
  const input = dir + "/styled.md";
  const file = dir + "/styled.html";
  await Bun.write(input, [
    "```mermaid", "flowchart LR", " A[(Orders)] sync@<-->|Copy| B@{ shape: f-circ }",
    " B ==> C@{ shape: doc, label: Receipt }", " classDef store fill:#ffcc00,stroke:#990000",
    " class A store", "```", "", '<!-- paths:flow "Copy" -->', "1. `sync` Copy orders.",
  ].join("\n"));
  render(input, "--format", "widget", "--flow", "copy", "-o", file);
  const browser = await launch();
  try {
    const page = await browser.newPage();
    await page.goto("file://" + file);
    await page.locator("path.active[data-id=sync]").waitFor({ state: "attached", timeout: 2000 });
    expect(await page.locator(".edgeLabel.active").textContent()).toBe("Copy");
    const fill = (selector: string) => page.locator(selector).first().evaluate(el => getComputedStyle(el).fill);
    expect(await fill('[data-node="A"] path')).toBe("rgb(255, 204, 0)");
    expect(await fill('[data-node="B"] path')).not.toBe("rgb(221, 247, 235)");
    expect(await page.locator(".edge-thickness-thick").evaluate(el => parseFloat(getComputedStyle(el).strokeWidth))).toBeGreaterThan(3);
    await page.getByRole("button", { name: "Overview" }).click({ timeout: 2000 });
    expect(await page.locator('[data-node="A"] path').evaluate(el => getComputedStyle(el).stroke)).toBe("rgb(153, 0, 0)");
    await page.goto("file://" + file + "?theme=dark&flow=overview");
    expect(await fill('[data-node="C"] path')).toBe("rgb(31, 53, 70)");
  } finally {
    await browser.close();
  }
}, 15000);

test("authored state classes survive overview, focus and return without spreading", async () => {
  const input = dir + "/states.md";
  const file = dir + "/states.html";
  await Bun.write(input, [
    "```mermaid", "flowchart LR", " A:::active --> B:::completed go@--> C:::dim --> D",
    " classDef active fill:#ff0000", " classDef completed fill:#00ff00", " classDef dim fill:#0000ff",
    "```", "", '<!-- paths:flow "Go" -->', "1. `go` Move.",
  ].join("\n"));
  render(input, "--format", "widget", "--flow", "overview", "-o", file);
  const browser = await launch();
  try {
    const page = await browser.newPage();
    page.setDefaultTimeout(2000);
    await page.goto("file://" + file);
    const styles = () => page.locator("g.node").evaluateAll(nodes => nodes.map(node => [
      node.getAttribute("data-node"), ...[...node.classList].filter(c => ["active", "completed", "dim"].includes(c)),
      getComputedStyle(node.querySelector(".label-container")!).fill,
    ]));
    const original = [
      ["A", "active", "rgb(255, 0, 0)"], ["B", "completed", "rgb(0, 255, 0)"],
      ["C", "dim", "rgb(0, 0, 255)"], ["D", "rgb(255, 255, 255)"],
    ];
    expect(await styles()).toEqual(original);
    await page.getByRole("button", { name: "Go", exact: true }).click();
    expect(await page.locator('g.node[data-state="active"]').count()).toBe(2);
    expect(await styles()).toEqual(original);
    await page.getByRole("button", { name: "Overview" }).click();
    expect(await page.locator('g.node[data-state="default"]').count()).toBe(4);
    expect(await styles()).toEqual(original);
  } finally {
    await browser.close();
  }
}, 15000);

test("classDef colors reach the actual glyphs in dark widgets and print SVG", async () => {
  const input = dir + "/classes.md";
  const browser = await launch();
  try {
    const page = await browser.newPage();
    for (const [format, theme, keyword, ext] of [
      ["widget", "dark", "classDef", "html"],
      ["svg", "print", "classdef", "svg"],
    ]) {
      const file = `${dir}/classes.${ext}`;
      await Bun.write(input, [
        "```mermaid", "flowchart LR", "  A[(Orders)]:::db sync@--> B[Archive]",
        `  ${keyword} db fill:#123456,stroke:#ff9900,color:#abcdef,stroke-width:4px`,
        "  class B db", "```", "", '<!-- paths:flow "Copy" -->', "1. `sync` Copy orders.",
      ].join("\n"));
      render(input, "--format", format, "--theme", theme, "--flow", "copy", "-o", file);
      await page.goto("file://" + file);
      const styles = await page.locator("g.node.db.active").evaluateAll(nodes => nodes.map(node => {
        const shape = getComputedStyle(node.querySelector(".label-container")!);
        const label = getComputedStyle(node.querySelector(".text-inner-tspan")!);
        return [shape.fill, shape.stroke, shape.strokeWidth, label.fill];
      }));
      expect(styles).toEqual(Array(2).fill([
        "rgb(18, 52, 86)", "rgb(255, 153, 0)", "4px", "rgb(171, 205, 239)",
      ]));
    }
  } finally {
    await browser.close();
  }
}, 15000);

test("dark widgets and annotated SVG keep the native sequence diagram palette", async () => {
  const input = dir + "/native.md";
  await Bun.write(input, "```mermaid\nsequenceDiagram\n Client->>DB: Save order\n```");
  const browser = await launch();
  try {
    const page = await browser.newPage();
    page.setDefaultTimeout(2000);
    const backgrounds = [];
    for (const format of ["widget", "svg"]) {
      const file = dir + (format === "svg" ? "/native.svg" : "/native.html");
      const args = format === "svg" ? ["--preset", "annotated"] : [];
      render(input, "--format", format, "--theme", "dark", ...args, "-o", file);
      await page.goto("file://" + file);
      expect(await page.getByText("Save order").isVisible()).toBeTrue();
      backgrounds.push(await page.locator("svg[data-mermaid-native]").evaluate(svg => getComputedStyle(svg).backgroundColor));
    }
    expect(backgrounds).toEqual(["rgb(255, 255, 255)", "rgb(255, 255, 255)"]);
    expect(await page.locator("svg > text").last().evaluate(text => getComputedStyle(text).fill)).toBe("rgb(23, 47, 59)");
  } finally {
    await browser.close();
  }
}, 15000);

test("sequence diagrams validate and export without flowchart metadata", async () => {
  const input = dir + "/sequence.md";
  const file = dir + "/sequence.svg";
  await Bun.write(input, "```mermaid\nsequenceDiagram\n accTitle: Persistence\n accDescr: Save to DB\n Client->>DB: Save order\n```");
  const result = Bun.spawnSync([process.execPath, "index.ts", "validate", input]);
  expect(result.exitCode, result.stderr.toString()).toBe(0);
  render(input, "--format", "svg", "-o", file);
  const browser = await launch();
  try {
    const page = await browser.newPage();
    await page.goto("file://" + file);
    expect(await page.getByText("Save order").isVisible()).toBeTrue();
    expect(await page.locator("svg > title").textContent()).toBe("Persistence");
    expect(await page.locator("svg > desc").textContent()).toBe("Save to DB");
    expect(await page.locator("script,parsererror").count()).toBe(0);
  } finally {
    await browser.close();
  }
}, 15000);

test("widget omits wiki and supports CLI focus plus one-based URL override", async () => {
  const file = dir + "/widget.html";
  const input = dir + "/private.md";
  const paragraph = "Private wiki introduction";
  await Bun.write(
    input,
    paragraph + "\n\n" + (await Bun.file("demo/orders.md").text()),
  );
  render(
    input,
    "--format",
    "widget",
    "--flow",
    "track-shipment",
    "-o",
    file,
  );
  const html = await Bun.file(file).text();
  expect(html.includes(paragraph)).toBe(false);
  expect(html).toContain("<title>pathmd diagram</title>");
  const browser = await launch();
  try {
    const p = await browser.newPage();
    p.setDefaultTimeout(2000);
    await p.goto("file://" + file);
    await p.waitForSelector("path.active[data-id=lookup]", {
      state: "attached",
    });
    expect(await p.locator("header,h1,h2").count()).toBe(0);
    await p.goto("file://" + file + "?flow=cancel-order&step=4");
    await p.waitForSelector("path.active[data-id=refund]", {
      state: "attached",
    });
    expect(await p.locator("path.active").count()).toBe(1);
    await p.keyboard.press("Escape");
    await p.waitForSelector("path.active[data-id=release]", {
      state: "attached",
    });
    await p.goto("file://" + file + "?flow=overview");
    await p.waitForSelector("#tabs button");
    expect(await p.locator("path.active").count()).toBe(0);
    await p.goto(
      "file://" +
        file +
        "?theme=dark&mode=compact&controls=false&flow=place-order&step=99",
    );
    await p.waitForSelector("path.active[data-id=capture]", {
      state: "attached",
    });
    expect(await p.locator("aside").isVisible()).toBe(false);
    expect(await p.locator("#tabs").isVisible()).toBe(false);
    expect(await p.locator("body").getAttribute("data-theme")).toBe("dark");
    expect(await p.locator("main").getAttribute("data-mode")).toBe("compact");
  } finally {
    await browser.close();
  }
}, 15000);