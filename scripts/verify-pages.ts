import { launch } from "../src/adapters/browser";
import { pathToFileURL } from "node:url";
import assert from "node:assert/strict";

const base = process.argv[2] ?? pathToFileURL("public/").href;
const browser = await launch();
try {
  const p = await browser.newPage();
  p.setDefaultTimeout(5000);
  const errors: string[] = [];
  p.on("pageerror", e => errors.push(e.message));
  const bar = p.locator("paths-bar");
  for (const width of [1280, 390]) {
    await p.setViewportSize({ width, height: 820 });
    for (const file of ["index.html", "playground/index.html", "wiki/flows/receipt.html", "parcel/index.html", "parcel/parcel.html", "playground/widget.html", "playground/wiki.html"]) {
      await p.goto(new URL(file, base).href);
      assert.equal(await bar.count(), 1, file);
      assert.equal(await bar.locator("[aria-current=page]").count(), 1, file);
      assert.ok(await p.evaluate(() => document.documentElement.scrollWidth <= innerWidth), file);
      await p.evaluate(() => window.scrollTo(0, 500));
      assert.equal((await bar.boundingBox())!.y, 0, file);
      if (file === "playground/index.html" || file === "wiki/flows/receipt.html") {
        const frame = p.frameLocator("iframe");
        await frame.locator("g[data-badge]").first().waitFor({ state: "attached" });
        assert.equal(await frame.locator("paths-bar").count(), 0);
      }
    }
    await bar.locator("summary").click();
    await bar.getByText("All SVGs", { exact: true }).click();
    await p.locator(".gallery img").first().waitFor();
    assert.equal(await p.locator(".gallery img").count(), 4);
  }
  assert.deepEqual(errors, []);
  console.log("Showcase navigation and numbered previews passed on desktop and mobile");
} finally { await browser.close(); }
