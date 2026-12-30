import { launch } from "../src/adapters/browser";
import assert from "node:assert/strict";

// Chromium cannot verify script integrity over file://. Serve the built files
// from one origin, as GitHub Pages does.
const server = process.argv[2] ? undefined : Bun.serve({
  hostname: "127.0.0.1",
  port: 0,
  fetch(request) {
    const path = new URL(request.url).pathname;
    return new Response(Bun.file(`public${path}`));
  },
});
server?.unref();
const base = process.argv[2] ?? server!.url.href;
const browser = await launch();
try {
  const p = await browser.newPage();
  p.setDefaultTimeout(5000);
  const errors: string[] = [];
  p.on("pageerror", e => errors.push(e.message));
  const bar = p.locator("paths-bar");
  for (const width of [1280, 390, 320]) {
    await p.setViewportSize({ width, height: 820 });
    let heading: (string | number)[] | undefined;
    for (const file of ["index.html", "playground/index.html", "wiki/index.html", "wiki/flows/receipt.html", "parcel/index.html", "parcel/parcel.html", "parcel/vertical.html", "parcel/isolate.html", "playground/orders.html", "playground/widget.html", "playground/wiki.html"]) {
      await p.goto(new URL(file, base).href);
      assert.equal(await bar.count(), 1, file);
      assert.ok((await bar.boundingBox())!.height <= 70, file);
      assert.equal(await p.locator('script[src*="navigation.js?v="]').count(), 1, file);
      assert.deepEqual(await bar.locator(".menu a").allTextContents(), ["Order widget", "Delivery map", "Parcel handbook"], file);
      const title = await p.locator("h1").first().evaluate(el => {
        const { x, y } = el.getBoundingClientRect();
        return [Math.round(x), Math.round(y), getComputedStyle(el).font];
      });
      heading ??= title;
      assert.deepEqual(title, heading, file);
      assert.equal(await p.getByText(/Architecture wiki/).count(), 0, file);
      assert.equal(await bar.locator("[aria-current=page]").count(), 1, file);
      assert.ok(await p.evaluate(() => document.documentElement.scrollWidth <= innerWidth), file);
      await p.evaluate(() => window.scrollTo(0, 500));
      assert.equal((await bar.boundingBox())!.y, 0, file);
      if (file === "index.html") {
        await p.evaluate(() => window.scrollTo(0, 0));
        const start = p.getByRole("link", { name: "Create your first diagram" });
        assert.ok(await start.isVisible());
        assert.ok((await start.boundingBox())!.y < 820);
        const demo = p.frameLocator("iframe");
        await demo.getByRole("button", { name: "Cancel order" }).click();
        await demo.locator("button[data-edge=refund]").click();
        await demo.locator("path.active[data-id=refund]").waitFor({ state: "attached" });
        await start.click();
        assert.equal(new URL(p.url()).hash, "#start");
        assert.ok(await p.locator("#start").isVisible());
        assert.match(await p.locator("#commands").innerText(), /npm install -D @pathmd\/cli playwright/);
        assert.match(await p.locator("#commands").innerText(), /--format svg --flow place-order --numbers/);
        assert.equal(await p.locator("#start a[download]").getAttribute("href"), "playground/orders.md");
        await p.getByRole("button", { name: "Copy commands" }).click();
        await p.getByRole("button", { name: /Copied|Selected/ }).waitFor();
      }
      if (file === "playground/index.html" || file === "wiki/flows/receipt.html") {
        const frame = p.frameLocator("iframe");
        await frame.locator("g[data-badge]").first().waitFor({ state: "attached" });
        assert.equal(await frame.locator("paths-bar").count(), 0);
      }
    }
    await bar.locator("summary").click();
    await bar.getByText("Delivery map", { exact: true }).click();
    await p.getByRole("heading", { name: "Delivery map" }).waitFor();
    await bar.getByText("Playground", { exact: true }).click();
    await p.getByRole("button", { name: "All SVGs" }).click();
    await p.locator(".gallery img").first().waitFor();
    assert.equal(await p.locator(".gallery img").count(), 4);
  }
  assert.deepEqual(errors, []);
  console.log("Showcase navigation and numbered previews passed on desktop and mobile");
} finally {
  server?.stop(true);
  await browser.close();
}
