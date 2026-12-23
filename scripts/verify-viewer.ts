import { launch } from "../src/adapters/browser";
import assert from "node:assert/strict";
import { pathToFileURL } from "node:url";
const url = process.argv[2] || pathToFileURL("public/index.html").href;
if (!process.argv[2])
  assert.ok(
    await Bun.file("public/index.html").exists(),
    "Missing compiled order platform",
  );
const browser = await launch();
try {
  const page = await browser.newPage();
  page.setDefaultTimeout(3000);
  page.on("pageerror", console.error);
  await page.goto(url);
  await page.getByRole("button", { name: "Cancel order", exact: true }).click();
  assert.equal(await page.locator("path[data-id=refund].active").count(), 1);
  assert.equal(await page.locator("path[data-id=capture].active").count(), 0);
  await page.locator("[data-edge=refund]").click();
  assert.equal(await page.locator("path.active").count(), 1);
  await page.keyboard.press("ArrowRight");
  assert.equal(await page.locator("path[data-id=save].active").count(), 1);
  await page.getByRole("button", { name: "Overview" }).click();
  assert.equal(await page.locator(".dim").count(), 0);
  await page.setViewportSize({ width: 390, height: 844 });
  await page.getByText("Track shipment", { exact: true }).first().click();
  assert.equal(await page.locator("path[data-id=lookup].active").count(), 1);
  assert.ok(
    await page.evaluate(
      () => document.documentElement.scrollWidth <= innerWidth,
    ),
  );
  console.log("Passed desktop and mobile", url);
} finally {
  await browser.close();
}