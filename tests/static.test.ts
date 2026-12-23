import { test, expect, afterAll } from "bun:test";
import { mkdtempSync, rmSync, readdirSync } from "node:fs";
import { tmpdir } from "node:os";
import { launch } from "./browser";
const dir = mkdtempSync(tmpdir() + "/static-");
afterAll(() => rmSync(dir, { recursive: true, force: true }));
function cli(...args: string[]) {
  return Bun.spawnSync([
    process.execPath,
    "index.ts",
    "render",
    "demo/orders.md",
    ...args,
  ]);
}
test("static export produces XML with the same geometry and distinct highlighted edges", async () => {
  const batch = cli("--format", "svg", "--all", "-o", dir + "/all");
  expect(batch.exitCode, batch.stderr.toString()).toBe(0);
  expect(readdirSync(dir + "/all").sort()).toEqual([
    "cancel-order.svg",
    "overview.svg",
    "place-order.svg",
    "track-shipment.svg",
  ]);
  expect(
    cli("--format", "svg", "--usecase", "cancel-order", "-o", dir + "/one.svg")
      .exitCode,
  ).toBe(0);
  const browser = await launch();
  try {
    const p = await browser.newPage();
    let box = "";
    for (const name of [
      "all/overview",
      "all/place-order",
      "all/cancel-order",
      "all/track-shipment",
      "one",
    ]) {
      await p.goto(`file://${dir}/${name}.svg`);
      expect(await p.locator("parsererror,script,foreignObject").count()).toBe(
        0,
      );
      expect(await p.locator("path.flowchart-link").count()).toBe(9);
      const labels = await p.locator("g.node").evaluateAll((nodes) =>
        nodes
          .map((node) => {
            const shape = node
              .querySelector(".label-container, rect, path")!
              .getBoundingClientRect();
            return [...node.querySelectorAll("text")]
              .filter((text) => {
                const box = text.getBoundingClientRect();
                const x = box.x + box.width / 2,
                  y = box.y + box.height / 2;
                return (
                  text.checkVisibility({
                    opacityProperty: true,
                    visibilityProperty: true,
                  }) &&
                  getComputedStyle(text).fill !== "none" &&
                  box.width > 0 &&
                  box.height > 0 &&
                  x >= shape.left &&
                  x <= shape.right &&
                  y >= shape.top &&
                  y <= shape.bottom
                );
              })
              .map((text) => text.textContent?.trim())
              .join(" ");
          })
          .sort(),
      );
      expect(labels, `${name}: visible labels inside their nodes`).toEqual([
        "Carrier API",
        "Inventory",
        "Order API",
        "Order store",
        "Orders",
        "Payments",
        "Shipping",
        "Storefront",
      ]);
      const v = await p.locator("svg").first().getAttribute("viewBox");
      box ||= v!;
      expect(v).toBe(box);
      const selected = await p
        .locator("path.flowchart-link")
        .evaluateAll((ps) =>
          ps
            .filter((e) => getComputedStyle(e).stroke === "rgb(0, 129, 106)")
            .map((e) => e.getAttribute("data-id"))
            .sort(),
        );
      expect(selected).toEqual(
        name.includes("overview")
          ? []
          : name.includes("track")
            ? ["lookup", "request", "track"]
            : name.includes("place")
              ? ["capture", "request", "reserve", "route", "save"]
              : ["refund", "release", "request", "route", "save"],
      );
    }
  } finally {
    await browser.close();
  }
}, 20000);
test("GitHub Markdown references portable SVG assets and retains prose", async () => {
  const out = dir + "/wiki.md";
  const exportWiki = cli("--format", "github-markdown", "-o", out);
  expect(exportWiki.exitCode, exportWiki.stderr.toString()).toBe(0);
  const text = await Bun.file(out).text();
  expect(text).not.toContain("```mermaid");
  expect(text).toContain("## Ownership and failure handling");
  expect(text.match(/<details>/g)).toHaveLength(3);
  expect(text).toContain("`refund` Reverse the original charge");
  const refs = [...text.matchAll(/!\[.*?\]\((.*?)\)/g)];
  expect(refs).toHaveLength(4);
  for (const [, ref] of refs)
    expect(await Bun.file(dir + "/" + ref).exists()).toBe(true);
}, 10000);