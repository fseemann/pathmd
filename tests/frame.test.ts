import { afterAll, beforeAll, expect, test } from "bun:test";
import type { Browser, Page } from "playwright";
import { frame } from "../src/adapters/frame";
import type { Presentation } from "../src/presentation";
import { launch } from "./browser";

let browser: Browser, page: Page;
beforeAll(async () => {
  browser = await launch();
  page = await browser.newPage();
});
afterAll(() => browser.close());

const sample: Pick<
  Presentation,
  "theme" | "title" | "description" | "legend" | "preset"
> = {
  title: "Orders & <returns>",
  description: "Route the shipment.",
  preset: "diagram",
  legend: [],
  theme: {
    name: "light",
    background: "#ffffff",
    surface: "#eeeeee",
    text: "#111111",
    line: "#555555",
    active: "#00816a",
    completed: "#123456",
    fill: "#ddf7eb",
    badgeText: "#ffffff",
    dim: 0.3,
  },
};

async function render(options: Partial<Presentation> = {}) {
  await page.goto("about:blank");
  await page.setContent(`<svg viewBox="-40 20 240 80" width="100%" style="max-width:240px" aria-labelledby="old">
    <title id="old">Old</title><desc>Old description</desc>
    <g transform="translate(-20 40)"><title>Node</title><rect width="50" height="30"/></g>
  </svg>`);
  const xml = await page.evaluate(
    ({ source, model }) => {
      const svg = document.querySelector("svg")!;
      eval(`(${source})`)(svg, model);
      return new XMLSerializer().serializeToString(svg);
    },
    { source: frame.toString(), model: { ...sample, ...options } },
  );
  await page.goto("data:image/svg+xml," + encodeURIComponent(xml));
  expect(await page.locator("parsererror,script,foreignObject").count()).toBe(
    0,
  );
}

test("diagram keeps its viewport and node metadata with no visible labels", async () => {
  await render();
  const svg = page.locator("svg");
  expect(await svg.getAttribute("viewBox")).toBe("-40 20 240 80");
  expect(await svg.getAttribute("width")).toBe("240");
  expect(await svg.getAttribute("height")).toBe("80");
  expect(await svg.getAttribute("role")).toBe("img");
  expect(await svg.evaluate((el) => getComputedStyle(el).backgroundColor)).toBe(
    "rgb(255, 255, 255)",
  );
  expect(await page.locator("svg > title").allTextContents()).toEqual([
    sample.title,
  ]);
  expect(await page.locator("svg > desc").allTextContents()).toEqual([
    sample.description,
  ]);
  expect(await page.locator("g > title").textContent()).toBe("Node");
  expect(await page.locator("text").count()).toBe(0);
});

async function checkBounds() {
  expect(
    await page.evaluate(() => {
      const svg = document.querySelector("svg")!;
      const box = svg.viewBox.baseVal;
      return (
        svg.width.baseVal.value === box.width &&
        svg.height.baseVal.value === box.height &&
        [...svg.querySelectorAll("text")].every((text) => {
          const r = text.getBoundingClientRect();
          return (
            r.left >= 0 &&
            r.top >= 0 &&
            r.right <= box.width &&
            r.bottom <= box.height
          );
        })
      );
    }),
  ).toBe(true);
  expect(await page.locator("g > rect").first().boundingBox()).toMatchObject({
    width: 50,
    height: 30,
  });
}

test("annotated displays only a wrapped heading above the graph", async () => {
  const title = "Orders".repeat(30);
  await render({ preset: "annotated", title });
  expect((await page.locator("text").allTextContents()).join("")).toBe(title);
  expect(
    await page.evaluate(() =>
      [...document.querySelectorAll("text")].every(
        (line) => line.getBBox().y + line.getBBox().height < 20,
      ),
    ),
  ).toBe(true);
  await checkBounds();
});

test("documented wraps prose and preserves repeated interactions in progress order", async () => {
  const description = "Review the order and confirm delivery. "
    .repeat(12)
    .trim();
  const long = "Shipment".repeat(50);
  await render({
    preset: "documented",
    description,
    legend: [
      { number: 1, id: "send", text: long, state: "completed" },
      { number: 2, id: "send", text: "Retry", state: "active" },
    ],
  });
  const lines = await page.locator("text").allTextContents();
  expect(lines.join(" ")).toContain(description);
  expect(lines.join("")).toEndWith(`1${long}2Retry`);
  expect(
    await page
      .locator("text")
      .evaluateAll((nodes) =>
        nodes.slice(-2).map((node) => getComputedStyle(node).fill),
      ),
  ).toContain("rgb(0, 129, 106)");
  expect(
    await page
      .locator("text")
      .evaluateAll((nodes) => nodes.map((node) => getComputedStyle(node).fill)),
  ).toContain("rgb(18, 52, 86)");
  await checkBounds();
});
