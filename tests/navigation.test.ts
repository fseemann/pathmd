import { expect, test } from "bun:test";
import { mkdtempSync, rmSync } from "node:fs";
import { tmpdir } from "node:os";
import { pathToFileURL } from "node:url";
import { launch } from "./browser";
import { options } from "../src/options";

// A wide map with a short path at one end and a list taller than the screen.
const calls = Array.from({ length: 16 }, (_, i) => `N${i} call${i}@--> N${i + 1}`);
const source = [
  "# Navigation", "", "```mermaid", "flowchart LR", ...calls, "```", "",
  "## Short", "", "<!-- paths:flow -->", "1. `call15` Finish.", "", "## Long", "", "<!-- paths:flow -->",
  ...calls.map((_, i) => `${i + 1}. \`call${i}\` Forward the request.`),
].join("\n");

test("path switches keep the canvas still; keyboard steps reveal readable detail", async () => {
  const dir = mkdtempSync(tmpdir() + "/navigation-");
  const browser = await launch();
  try {
    const input = dir + "/map.md", file = dir + "/map.html";
    await Bun.write(input, source);
    const result = Bun.spawnSync([
      process.execPath, "index.ts", "render", input, "--numbers", "-o", file,
    ]);
    expect(result.exitCode, result.stderr.toString()).toBe(0);
    const page = await browser.newPage();
    const canvas = page.locator(".canvas");
    const svg = canvas.locator("svg");
    const choose = (name: string) =>
      page.locator("#tabs").getByRole("button", { name, exact: true }).click();
    for (const [width, height] of [[1440, 900], [390, 844]]) {
      await page.setViewportSize({ width, height });
      await page.goto(pathToFileURL(file).href);
      await choose("Short");
      const frame = (await canvas.boundingBox())!;
      const initial = (await svg.boundingBox())!;
      await choose("Long");
      for (const key of ["y", "height"] as const) {
        expect(Math.abs((await canvas.boundingBox())![key] - frame[key])).toBeLessThanOrEqual(2);
      }
      expect(Math.abs((await svg.boundingBox())!.y - initial.y)).toBeLessThanOrEqual(2);
      for (const _ of calls) await page.keyboard.press("ArrowRight");
      const row = page.locator('.row[data-edge="call15"][aria-pressed=true]');
      await row.waitFor();
      expect(await row.evaluate((el) => {
        const box = el.getBoundingClientRect(), list = el.parentElement!.getBoundingClientRect();
        return box.top >= Math.max(0, list.top) - 1 &&
          box.bottom <= Math.min(innerHeight, list.bottom) + 1;
      })).toBe(true);
      const label = svg.locator('g[data-node="N16"] text').first();
      expect(await label.evaluate((el) =>
        parseFloat(getComputedStyle(el).fontSize) * (el as SVGTextElement).getScreenCTM()!.a,
      )).toBeGreaterThanOrEqual(14);
      const box = (await label.boundingBox())!;
      expect(box.x).toBeGreaterThan(frame.x);
      expect(box.x + box.width).toBeLessThan(frame.x + frame.width);
      const focused = (await svg.boundingBox())!;
      await canvas.press("+");
      const zoomed = (await svg.boundingBox())!;
      expect(zoomed.width).toBeGreaterThan(focused.width);
      await canvas.press("ArrowLeft");
      expect((await svg.boundingBox())!.x).toBeCloseTo(zoomed.x + 32, 1);
      await page.keyboard.press("Escape");
      expect(await svg.boundingBox()).toEqual(initial);
      await page.goto(pathToFileURL(file).href + "?mode=isolate");
      await choose("Short");
      expect((await svg.boundingBox())!.width).toBeGreaterThan(initial.width * 2);
      const bounds = await svg.locator("g.node.active,path.active,g[data-badge]").evaluateAll(
        (els) => els.map((el) => el.getBoundingClientRect().toJSON()),
      );
      expect(bounds).toHaveLength(4);
      for (const b of bounds) {
        expect(b.left).toBeGreaterThan(frame.x);
        expect(b.right).toBeLessThan(frame.x + frame.width);
        expect(b.top).toBeGreaterThan(frame.y);
        expect(b.bottom).toBeLessThan(frame.y + frame.height);
      }
      await choose("Overview");
      expect(await svg.boundingBox()).toEqual(initial);
      const picker = page.getByRole("combobox", { name: "Find node" });
      expect(await picker.count()).toBe(1);
      await picker.selectOption("N16");
      expect(await label.evaluate((el) => {
        const text = el as SVGTextElement;
        return parseFloat(getComputedStyle(text).fontSize) * text.getScreenCTM()!.a;
      })).toBeGreaterThanOrEqual(14);
      const found = (await label.boundingBox())!;
      expect(found.x + found.width / 2).toBeCloseTo(frame.x + frame.width / 2, -1);
      expect(await svg.locator("path.active").count()).toBe(0);
      await canvas.press("0");
      expect(await svg.boundingBox()).toEqual(initial);
      await choose("Short");
      expect(await picker.locator('option[value="N1"]').count()).toBe(0);
    }
  } finally {
    await browser.close();
    rmSync(dir, { recursive: true, force: true });
  }
}, 15000);

test("render accepts toolbar selections only for HTML and widgets", () => {
  for (const format of ["html", "widget"]) {
    for (const value of ["all", "none", "find", "zoom,fit", "fit,find,zoom"]) {
      expect(() => options(["render", "input.md", "--format", format, `--toolbar=${value}`])).not.toThrow();
    }
  }
  for (const value of ["", "bogus", "all,find", "none,zoom", "find,zoom,", ",fit", "find,,fit", "fit,fit", "find, zoom", "Zoom"]) {
    expect(() => options(["render", "input.md", `--toolbar=${value}`])).toThrow("Expected --toolbar");
  }
  expect(() => options(["render", "input.md", "--toolbar"])).toThrow("--toolbar");
  for (const format of ["svg", "github-markdown"]) {
    expect(() => options(["render", "input.md", "--format", format, "--toolbar", "none"]))
      .toThrow("--toolbar requires widget or html");
  }
});

test("URL toolbar subsets keep only the chosen controls and preserve navigation", async () => {
  const dir = mkdtempSync(tmpdir() + "/navigation-toolbar-");
  const browser = await launch();
  try {
    const input = dir + "/map.md", file = dir + "/map.html";
    await Bun.write(input, source);
    const result = Bun.spawnSync([process.execPath, "index.ts", "render", input, "-o", file]);
    expect(result.exitCode, result.stderr.toString()).toBe(0);
    const page = await browser.newPage({ hasTouch: true });
    const url = pathToFileURL(file).href;
    const canvas = page.locator(".canvas");
    const svg = canvas.locator("svg");
    const toolbar = canvas.locator(".viewport-tools");
    const picker = toolbar.getByRole("combobox", { name: "Find node" });
    const buttons = toolbar.getByRole("button");
    const all = ["Zoom out", "Fit diagram", "Zoom in"];
    for (const [query, find, labels] of [
      ["", true, all],
      ["?toolbar=find", true, []],
      ["?toolbar=zoom", false, ["Zoom out", "Zoom in"]],
      ["?toolbar=fit", false, ["Fit diagram"]],
      ["?toolbar=fit%2Cfind&controls=compact", true, ["Fit diagram"]],
      ["?toolbar=none", false, []],
      ["?toolbar=all&controls=none", false, []],
    ] as const) {
      await page.goto(url + query);
      expect(await toolbar.count()).toBe(find || labels.length ? 1 : 0);
      expect(await picker.count()).toBe(find ? 1 : 0);
      expect(await buttons.evaluateAll((els) => els.map((el) => el.getAttribute("aria-label")))).toEqual([...labels]);
      if (labels.length) {
        const first = buttons.first();
        const last = buttons.last();
        expect(await first.getAttribute("tabindex")).toBe("0");
        await first.press("ArrowLeft");
        expect(await last.evaluate((el) => el === document.activeElement)).toBe(true);
        await last.press("ArrowRight");
        expect(await first.evaluate((el) => el === document.activeElement)).toBe(true);
      } else if (find) {
        await picker.selectOption("N16");
        expect(await picker.inputValue()).toBe("N16");
      }
      if (query.includes("controls=none")) {
        expect(await page.locator("#tabs").isVisible()).toBe(false);
      } else {
        expect(await page.locator("#tabs").getByRole("button", { name: "Short" }).isVisible()).toBe(true);
      }
    }

    await page.goto(url + "?toolbar=none&flow=short&step=1");
    const label = svg.locator('g[data-node="N16"] text').first();
    expect(await label.evaluate((el) =>
      parseFloat(getComputedStyle(el).fontSize) * (el as SVGTextElement).getScreenCTM()!.a,
    )).toBeGreaterThanOrEqual(14);
    await page.locator("#tabs").getByRole("button", { name: "Overview" }).click();
    const initial = (await svg.boundingBox())!;
    await canvas.press("+");
    expect((await svg.boundingBox())!.width).toBeGreaterThan(initial.width);
    await canvas.press("0");
    expect(await svg.boundingBox()).toEqual(initial);
    const frame = (await canvas.boundingBox())!;
    const cdp = await page.context().newCDPSession(page);
    const touches = (distance: number) => [-distance, distance].map((dx, id) => ({
      x: frame.x + frame.width / 2 + dx, y: frame.y + frame.height / 2, id,
    }));
    await cdp.send("Input.dispatchTouchEvent", { type: "touchStart", touchPoints: touches(40) });
    await cdp.send("Input.dispatchTouchEvent", { type: "touchMove", touchPoints: touches(80) });
    await cdp.send("Input.dispatchTouchEvent", { type: "touchEnd", touchPoints: [] });
    expect((await svg.boundingBox())!.width).toBeCloseTo(initial.width * 2, 0);
  } finally {
    await browser.close();
    rmSync(dir, { recursive: true, force: true });
  }
}, 15000);

test("widget falls back to its CLI toolbar selection when the URL is invalid", async () => {
  const dir = mkdtempSync(tmpdir() + "/navigation-toolbar-");
  const browser = await launch();
  try {
    const input = dir + "/map.md", file = dir + "/map.html";
    await Bun.write(input, source);
    const result = Bun.spawnSync([
      process.execPath, "index.ts", "render", input, "--format", "widget", "--toolbar", "fit", "-o", file,
    ]);
    expect(result.exitCode, result.stderr.toString()).toBe(0);
    const page = await browser.newPage();
    const url = pathToFileURL(file).href;
    const toolbar = page.getByRole("toolbar", { name: "Diagram view" });
    for (const query of ["", "?toolbar=", "?toolbar=zoom,bogus", "?toolbar=all,find"]) {
      await page.goto(url + query);
      expect(await toolbar.getByRole("button").count()).toBe(1);
      expect(await toolbar.getByRole("button", { name: "Fit diagram" }).count()).toBe(1);
      expect(await toolbar.getByRole("combobox").count()).toBe(0);
    }
    await page.goto(url + "?toolbar=all");
    expect(await toolbar.getByRole("button").count()).toBe(3);
    expect(await toolbar.getByRole("combobox").count()).toBe(1);
  } finally {
    await browser.close();
    rmSync(dir, { recursive: true, force: true });
  }
}, 15000);
