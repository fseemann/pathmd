import { expect, test } from "bun:test";
import { mkdtempSync, rmSync } from "node:fs";
import { tmpdir } from "node:os";
import { pathToFileURL } from "node:url";
import { launch } from "./browser";

for (const host of ["wiki", "showcase"]) {
  test(`${host} fits the widget after reflow and flow changes without resize churn`, async () => {
    const dir = mkdtempSync(tmpdir() + "/paths-embed-");
    const browser = await launch();
    try {
      await Bun.write(dir + "/src/index.md", Bun.file("demo/orders.md"));
      const args = host === "wiki"
        ? ["build", dir + "/src", "-o", dir + "/site"]
        : ["render", "demo/orders.md", "--format", "widget", "-o", dir + "/site/playground/widget.html"];
      const result = Bun.spawnSync([process.execPath, "index.ts", ...args]);
      expect(result.exitCode, result.stderr.toString()).toBe(0);
      const index = dir + "/site/index.html";
      if (host === "showcase") await Bun.write(index, Bun.file("pages/index.html"));
      const page = await browser.newPage({ viewport: { width: 1440, height: 1200 } });
      if (host === "showcase") {
        await page.route("https://paths.test/**", (route) => {
          const { pathname } = new URL(route.request().url());
          return route.fulfill({ path: dir + "/site" + pathname });
        });
        await page.goto("https://paths.test/index.html");
        expect(await page.getByText("Delivery map").getAttribute("href")).toBe("parcel/");
      } else {
        await page.goto(pathToFileURL(index).href);
      }
      const widget = page.frameLocator("iframe");
      await widget.locator("#tabs button").first().waitFor({ timeout: 3000 });
      async function checkFit() {
        const sizes = await widget.locator("main").evaluate(async (main) => {
          const sizes = [];
          for (let i = 0; i < 10; i++) {
            await new Promise(requestAnimationFrame);
            sizes.push([innerHeight, Math.ceil(main.getBoundingClientRect().height)]);
          }
          return sizes;
        });
        const height = sizes.at(-1)![1];
        expect(height).toBeGreaterThan(0);
        expect(sizes.slice(4)).toEqual(Array(6).fill([height, height]));
      }
      await checkFit();
      await page.setViewportSize({ width: 390, height: 844 });
      await checkFit();
      await widget.locator("#tabs button[aria-pressed]").last().click();
      await checkFit();
      await page.setViewportSize({ width: 1440, height: 1200 });
      await checkFit();
      if (host === "wiki") {
        const [popup] = await Promise.all([
          page.waitForEvent("popup", { timeout: 3000 }),
          page.getByText("Open diagram", { exact: false }).click(),
        ]);
        popup.setDefaultTimeout(3000);
        await popup.setViewportSize({ width: 1440, height: 1000 });
        await popup.locator("aside button.row").first().click();
        const canvas = popup.locator(".canvas"), panel = popup.locator("aside");
        expect((await canvas.boundingBox())!.height).toBeGreaterThan(850);
        const divider = popup.getByRole("separator", { name: "Resize steps" });
        const width = (await panel.boundingBox())!.width;
        await divider.press("ArrowLeft");
        expect((await panel.boundingBox())!.width).toBeGreaterThan(width);
        await divider.hover();
        await popup.mouse.down();
        await popup.mouse.move(960, 400);
        await popup.mouse.up();
        expect((await panel.boundingBox())!.width).toBeCloseTo(480, -1);
        await popup.getByRole("button", { name: "Hide steps" }).click();
        expect(await panel.isVisible()).toBeFalse();
        expect((await canvas.boundingBox())!.width).toBeGreaterThan(1435);
        await popup.getByRole("button", { name: "Show steps" }).click();
        expect(await panel.getByText(/Step 1 of/).isVisible()).toBeTrue();
        await popup.setViewportSize({ width: 390, height: 844 });
        expect(await divider.isVisible()).toBeFalse();
        const height = (await canvas.boundingBox())!.height;
        await popup.getByRole("button", { name: "Hide steps" }).click();
        expect((await canvas.boundingBox())!.height).toBeGreaterThan(height + 100);
        expect(await popup.evaluate(() => [document.documentElement.scrollWidth, document.documentElement.scrollHeight])).toEqual([390, 844]);
      }
    } finally {
      await browser.close();
      rmSync(dir, { recursive: true, force: true });
    }
  }, 30000);
}
