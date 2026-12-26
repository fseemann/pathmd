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
        expect(await page.getByText("Large diagram").getAttribute("href")).toBe("parcel/");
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
      await widget.locator("#tabs button").last().click();
      await checkFit();
      await page.setViewportSize({ width: 1440, height: 1200 });
      await checkFit();
    } finally {
      await browser.close();
      rmSync(dir, { recursive: true, force: true });
    }
  }, 30000);
}
