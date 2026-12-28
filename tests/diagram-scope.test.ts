import { afterAll, beforeAll, expect, test } from "bun:test";
import { mkdtempSync, rmSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { pathToFileURL } from "node:url";
import type { FrameLocator } from "playwright";
import { launch } from "./browser";

// Both diagrams deliberately reuse two IDs and a flow title. The same
// flow slug must select different edges and endpoints in the two graphs.
const source = [
  "# Order platform",
  "",
  "```mermaid",
  "flowchart LR",
  "Customer submit@--> Orders",
  "Orders process@--> Payment",
  "Orders cancel@--> Ledger",
  "```",
  "",
  "## Place order",
  "",
  "<!-- paths:flow -->",
  "1. `submit` Submit the order.",
  "2. `process` Capture payment.",
  "",
  "## Retry",
  "",
  "<!-- paths:flow -->",
  "1. `submit` Resubmit the order.",
  "",
  "```mermaid",
  "flowchart LR",
  "Warehouse submit@--> Shipping",
  "Shipping process@--> Carrier",
  "Shipping label@--> Printer",
  "```",
  "",
  "## Dispatch order",
  "",
  "<!-- paths:flow -->",
  "1. `submit` Submit the shipment.",
  "2. `process` Notify the carrier.",
  "",
  "## Retry",
  "",
  "<!-- paths:flow -->",
  "1. `process` Retry the carrier notification.",
].join("\n");
const root = mkdtempSync(join(tmpdir(), "paths-scope-"));
const input = join(root, "src");
const url = (file: string) => pathToFileURL(join(root, file)).href;
function cli(...args: string[]) {
  return Bun.spawnSync([process.execPath, "index.ts", ...args]);
}
function build(format: string) {
  const r = cli(
    "build",
    input,
    "--format",
    format,
    "--out",
    join(root, format),
  );
  expect(r.exitCode, r.stderr.toString()).toBe(0);
}
beforeAll(async () => {
  await Bun.write(join(input, "index.md"), source);
});
afterAll(() => rmSync(root, { recursive: true, force: true }));

async function active(frame: FrameLocator, edges: string[], nodes: string[]) {
  await frame.locator("path.active").first().waitFor({ state: "attached" });
  expect(
    await frame
      .locator("path.active")
      .evaluateAll((ps) => ps.map((p) => p.getAttribute("data-id")).sort()),
  ).toEqual([...edges].sort());
  expect(
    await frame
      .locator(".node.active")
      .evaluateAll((ns) => ns.map((n) => n.getAttribute("data-node")).sort()),
  ).toEqual([...nodes].sort());
}

test("standalone render keeps both diagrams and routes repeated flow names locally", async () => {
  const file = join(input, "index.md");
  for (const args of [["validate", file], ["render", file, "-o", join(root, "page.html")]]) {
    const result = cli(...args);
    expect(result.exitCode, result.stderr.toString()).toBe(0);
  }
  const browser = await launch();
  try {
    const page = await browser.newPage();
    page.setDefaultTimeout(4000);
    await page.goto(url("page.html"));
    const first = page.frameLocator("iframe").first();
    const second = page.frameLocator("iframe").nth(1);
    await first.locator("button[data-edge=process]").click();
    await page.locator("button.show-flow").last().click();
    await second.getByRole("button", { name: "Retry", pressed: true }).waitFor();
    await active(second, ["process"], ["Shipping", "Carrier"]);
    await active(first, ["process"], ["Orders", "Payment"]);
  } finally {
    await browser.close();
  }
}, 30000);

test("multi-chart widgets honor URL selection and fit their content", async () => {
  const result = cli("render", join(input, "index.md"), "--format", "widget", "-o", join(root, "widget.html"));
  expect(result.exitCode, result.stderr.toString()).toBe(0);
  const browser = await launch();
  try {
    const page = await browser.newPage();
    page.setDefaultTimeout(4000);
    await page.goto(url("widget.html") + "?flow=retry");
    expect(await page.locator("header,h1,button.show-flow").count()).toBe(0);
    await active(page.frameLocator("iframe").first(), ["submit"], ["Customer", "Orders"]);
    await active(page.frameLocator("iframe").nth(1), ["process"], ["Shipping", "Carrier"]);
    await page.waitForFunction(() => Array.from(document.querySelectorAll("iframe")).every(frame =>
      Math.abs(frame.clientHeight - frame.contentDocument!.querySelector("main")!.getBoundingClientRect().height) <= 1));
  } finally {
    await browser.close();
  }
}, 30000);

test("standalone exports never overwrite another chart's snapshots", async () => {
  const file = join(input, "index.md");
  for (const [format, target] of [["github-markdown", "export.md"], ["svg", "map.svg"]]) {
    const r = cli("render", file, "--format", format, "-o", join(root, target));
    expect(r.exitCode, r.stderr.toString()).toBe(0);
  }
  const text = await Bun.file(join(root, "export.md")).text();
  expect(text).not.toContain("```mermaid");
  for (const [suffix, node] of [["", "Customer"], ["-2", "Warehouse"]]) {
    const ref = `export${suffix}-assets/retry.svg`;
    expect(text).toContain(`(${ref})`);
    for (const path of [ref, `map${suffix}.svg`])
      expect(await Bun.file(join(root, path)).text()).toContain(node);
  }
  const batch = cli("render", file, "--format", "svg", "--all", "--steps", "-o", join(root, "steps"));
  expect(batch.exitCode, batch.stderr.toString()).toBe(0);
  const manifest = await Bun.file(join(root, "steps/manifest.json")).json();
  expect(manifest.files).toContain("diagram-1/retry/01-submit.svg");
  expect(manifest.files).toContain("diagram-2/retry/01-process.svg");
  for (const path of manifest.files) expect(await Bun.file(join(root, "steps", path)).exists()).toBe(true);
}, 30000);

test("two inline diagrams isolate tabs, reused edge IDs, selections and resets", async () => {
  const valid = cli("validate", input);
  expect(valid.exitCode, valid.stderr.toString()).toBe(0);
  build("html");
  const browser = await launch();
  try {
    const page = await browser.newPage();
    page.setDefaultTimeout(3000);
    await page.goto(url("html/index.html"));
    expect(await page.locator("iframe").count()).toBe(2);
    const first = page.frameLocator("iframe").nth(0),
      second = page.frameLocator("iframe").nth(1);
    for (const [frame, name] of [
      [first, "Place order"],
      [second, "Dispatch order"],
    ] as const) {
      await frame.getByRole("button", { name, exact: true }).waitFor();
      expect(await frame.locator("#tabs button").allTextContents()).toEqual([
        "Overview",
        name,
        "Retry",
      ]);
    }
    await first.locator("button[data-edge=submit]").click();
    await active(first, ["submit"], ["Customer", "Orders"]);
    await active(
      second,
      ["submit", "process"],
      ["Warehouse", "Shipping", "Carrier"],
    );
    await second.locator("button[data-edge=process]").click();
    await active(second, ["process"], ["Shipping", "Carrier"]);
    await active(first, ["submit"], ["Customer", "Orders"]);
    await first.getByRole("button", { name: "Overview", exact: true }).click();
    expect(await first.locator("path.active,.node.active").count()).toBe(0);
    await active(second, ["process"], ["Shipping", "Carrier"]);
    for (const frame of [first, second])
      await frame.getByRole("button", { name: "Retry", exact: true }).click();
    await active(first, ["submit"], ["Customer", "Orders"]);
    await active(second, ["process"], ["Shipping", "Carrier"]);
  } finally {
    await browser.close();
  }
}, 30000);

test("standalone widgets resolve the same URL slug against their own diagrams", async () => {
  build("widgets");
  const browser = await launch();
  try {
    const page = await browser.newPage();
    page.setDefaultTimeout(3000);
    for (const [file, edge, description] of [
      ["index", "submit", "Resubmit the order."],
      ["index-2", "process", "Retry the carrier notification."],
    ]) {
      await page.goto(url(`widgets/${file}.html`) + "?flow=retry");
      await page.locator("button[data-edge]").first().waitFor();
      expect(await page.locator("button[data-edge]").innerText()).toContain(
        description,
      );
      expect(await page.locator("path.active").getAttribute("data-id")).toBe(
        edge,
      );
    }
  } finally {
    await browser.close();
  }
}, 20000);

test("GitHub Markdown links each flow to its own SVG, including both retry.svg files", async () => {
  build("github-markdown");
  const markdown = await Bun.file(
    join(root, "github-markdown/index.md"),
  ).text();
  const refs = [...markdown.matchAll(/!\[[^\]]*\]\(([^)]+\.svg)\)/g)].map(
    (m) => m[1],
  );
  expect(refs).toEqual([
    "index-assets/overview.svg",
    "index-assets/place-order.svg",
    "index-assets/retry.svg",
    "index-2-assets/overview.svg",
    "index-2-assets/dispatch-order.svg",
    "index-2-assets/retry.svg",
  ]);
  const browser = await launch();
  try {
    const page = await browser.newPage();
    for (const [i, ref] of refs.entries()) {
      await page.goto(url("github-markdown/" + ref));
      const shipment = i >= 3;
      expect(
        await page
          .locator("g.node text")
          .allTextContents()
          .then((xs) => xs.sort()),
      ).toEqual(
        shipment
          ? ["Carrier", "Printer", "Shipping", "Warehouse"]
          : ["Customer", "Ledger", "Orders", "Payment"],
      );
      const highlighted = await page
        .locator("path.flowchart-link")
        .evaluateAll((paths) =>
          paths
            .filter((p) => getComputedStyle(p).stroke === "rgb(0, 129, 106)")
            .map((p) => p.getAttribute("data-id"))
            .sort(),
        );
      expect(highlighted, ref).toEqual(
        ref.endsWith("overview.svg")
          ? []
          : ref.endsWith("retry.svg")
            ? [shipment ? "process" : "submit"]
            : ["process", "submit"],
      );
    }
  } finally {
    await browser.close();
  }
}, 20000);

for (const [flow, foreign] of [
  ["Place order", "label"],
  ["Dispatch order", "cancel"],
]) {
  test(`${flow} cannot resolve ${foreign} from the other diagram`, async () => {
    const bad = join(root, foreign);
    await Bun.write(
      join(bad, "invalid.md"),
      source.replace(
        `## ${flow}\n\n<!-- paths:flow -->\n1. \`submit\``,
        `## ${flow}\n\n<!-- paths:flow -->\n1. \`${foreign}\``,
      ),
    );
    for (const args of [
      ["validate", bad],
      ["validate", join(bad, "invalid.md")],
      ["build", bad, "--out", join(root, foreign + "-site")],
    ]) {
      const r = cli(...args);
      expect(r.exitCode).toBe(1);
      expect(r.stderr.toString()).toContain(
        `invalid.md: ${flow}: unknown edge ${foreign}`,
      );
    }
    const render = cli("render", join(bad, "invalid.md"), "-o", join(root, foreign + ".html"));
    expect(render.exitCode).toBe(1);
    expect(render.stderr.toString()).toContain(`${flow}: unknown edge ${foreign}`);
  }, 20000);
}
