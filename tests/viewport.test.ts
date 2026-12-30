import { expect, test } from "bun:test";
import type { Page } from "playwright";
import { launch } from "./browser";

async function mount(page: Page, controls: "full" | "compact" | "none", toolbar?: readonly "find"[]) {
  const build = await Bun.build({
    entrypoints: ["src/adapters/viewport.ts"],
    target: "browser",
  });
  const css = await Bun.file("src/adapters/style.css").text();
  await page.setContent(`<!doctype html><style>${css}</style>
    <main data-mode="${controls}" data-controls="${controls !== "none"}">
      <section><div class="layout"><div class="canvas">
        <svg id="map" viewBox="0 0 600 300"><rect width="600" height="300"/></svg>
      </div><aside>Steps</aside></div></section>
    </main>`);
  const canvas = page.locator(".canvas");
  const initial = await canvas.boundingBox();
  await page.addScriptTag({
    type: "module",
    content: `${await build.outputs[0]!.text()}
      mountViewport(document.querySelector('.canvas'), '${controls}', ${JSON.stringify(toolbar)});`,
  });
  expect(await canvas.boundingBox()).toEqual(initial);
  expect(await canvas.getAttribute("tabindex")).toBe("0");
  return canvas;
}

test("find-only toolbar is not mounted when there are no nodes to find", async () => {
  const browser = await launch();
  try {
    const canvas = await mount(await browser.newPage(), "full", ["find"]);
    expect(await canvas.locator(".viewport-tools").count()).toBe(0);
  } finally {
    await browser.close();
  }
});

test("zoom, keyboard pan and fit keep the diagram layout stable", async () => {
  const browser = await launch();
  try {
    const page = await browser.newPage();
    const canvas = await mount(page, "full");
    const svg = canvas.locator("svg");
    const initial = await svg.boundingBox();
    const frame = await canvas.boundingBox();
    const toolbar = canvas.getByRole("toolbar");
    expect(await toolbar.count()).toBe(1);
    await toolbar.getByRole("button", { name: /zoom in/i }).click();
    await page.keyboard.press("ArrowLeft");
    expect(
      await toolbar
        .getByRole("button", { name: /fit/i })
        .evaluate((button) => button === document.activeElement),
    ).toBe(true);
    const zoomed = (await svg.boundingBox())!;
    expect(zoomed.width).toBeGreaterThan(initial!.width);
    await canvas.press("ArrowRight");
    expect((await svg.boundingBox())!.x).not.toBe(zoomed.x);
    expect(await canvas.boundingBox()).toEqual(frame);
    await toolbar.getByRole("button", { name: /fit/i }).click();
    expect(await svg.boundingBox()).toEqual(initial);
    await canvas.press("+");
    await toolbar.getByRole("button", { name: /zoom out/i }).click();
    expect(await svg.boundingBox()).toEqual(initial);
    await page
      .locator("main")
      .evaluate((main) => (main.dataset.controls = "false"));
    expect(await toolbar.isVisible()).toBe(false);
  } finally {
    await browser.close();
  }
});

test("wheel zoom follows the pointer only while the diagram has focus", async () => {
  const browser = await launch();
  try {
    const page = await browser.newPage();
    const canvas = await mount(page, "full");
    const svg = canvas.locator("svg");
    const initial = (await svg.boundingBox())!;
    const x = initial.x + initial.width / 4, y = initial.y + initial.height / 2;
    const wheel = (ctrlKey = false) => svg.evaluate((el, args) =>
      el.dispatchEvent(new WheelEvent("wheel", { ...args, deltaY: -120, bubbles: true, cancelable: true })),
      { clientX: x, clientY: y, ctrlKey });
    expect(await wheel()).toBeTrue();
    await page.mouse.click(x, y);
    expect(await wheel(true)).toBeTrue();
    expect(await svg.boundingBox()).toEqual(initial);
    expect(await wheel()).toBeFalse();
    const after = (await svg.boundingBox())!;
    expect(after.width).toBeGreaterThan(initial.width);
    expect(after.x + after.width / 4).toBeCloseTo(x, 0);
    await page.mouse.wheel(0, 120);
    await page.waitForFunction(width => document.querySelector("svg")!.getBoundingClientRect().width < width, after.width, { timeout: 2000 });
    await page.locator("aside").click();
    expect(await wheel()).toBeTrue();
  } finally {
    await browser.close();
  }
});

test("compact mobile view supports pinch, drag and keyboard reset", async () => {
  const browser = await launch();
  try {
    const page = await browser.newPage({
      viewport: { width: 320, height: 640 },
      hasTouch: true,
    });
    const canvas = await mount(page, "compact");
    const svg = canvas.locator("svg");
    const initial = (await svg.boundingBox())!;
    const cdp = await page.context().newCDPSession(page);
    const touches = (distance: number) => [
      { x: 160 - distance, y: 120, id: 1 },
      { x: 160 + distance, y: 120, id: 2 },
    ];
    await cdp.send("Input.dispatchTouchEvent", {
      type: "touchStart",
      touchPoints: touches(40),
    });
    await cdp.send("Input.dispatchTouchEvent", {
      type: "touchMove",
      touchPoints: touches(80),
    });
    await cdp.send("Input.dispatchTouchEvent", {
      type: "touchEnd",
      touchPoints: [],
    });
    const zoomed = (await svg.boundingBox())!;
    expect(zoomed.width).toBeCloseTo(initial.width * 2, 0);
    await page.mouse.move(160, 120);
    await page.mouse.down();
    await page.mouse.move(200, 145);
    await page.mouse.up();
    expect((await svg.boundingBox())!.x).toBeCloseTo(zoomed.x + 40);
    expect(
      await page.evaluate(() => document.documentElement.scrollWidth),
    ).toBe(320);
    await canvas.press("0");
    expect(await svg.boundingBox()).toEqual(initial);
    await mount(page, "none");
    expect(await page.locator("button").count()).toBe(0);
    expect(await page.locator("aside").isVisible()).toBe(false);
  } finally {
    await browser.close();
  }
});
