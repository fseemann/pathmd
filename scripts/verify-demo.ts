import { launch } from "../src/adapters/browser";
import { pathToFileURL } from "node:url";
import { readdirSync } from "node:fs";
import assert from "node:assert/strict";
const base = process.argv[2] ?? pathToFileURL("public/wiki/index.html").href;
const files = readdirSync("demo/wiki", { recursive: true, encoding: "utf8" }).filter(
  (f) => f.endsWith(".md"),
);
assert.ok(files.length >= 20);
const b = await launch();
try {
  const p = await b.newPage({ viewport: { width: 1440, height: 950 } });
  p.setDefaultTimeout(4500);
  const errors: string[] = [];
  p.on("pageerror", (e) => errors.push(e.message));
  p.on("response", (r) => {
    if (r.status() >= 400) errors.push(r.url());
  });
  const titles = new Set<string>();
  let diagrams = 0,
    flows = 0;
  for (const file of files) {
    const url = new URL(file.replace(/\.md$/, ".html"), base);
    await p.goto(url.href);
    titles.add(await p.locator(".site-title h1, article h1").first().innerText());
    assert.equal(await p.locator("nav a").count(), files.length);
    assert.equal(await p.locator("nav [aria-current]").count(), 1);
    for (const frame of p.frames().slice(1)) {
      await frame.getByRole("toolbar").waitFor();
      if (file.startsWith("systems/")) {
        assert.equal(await frame.locator("aside").isVisible(), false, file);
        assert.equal(await frame.locator("#tabs").isVisible(), false, file);
      }
      assert.equal(await frame.getByLabel("Find node").isVisible(), false, file);
      assert.ok(await frame.getByLabel("Fit diagram").isVisible(), file);
      diagrams++;
      const buttons = frame.locator("#tabs button[aria-pressed]");
      for (let i = 1; i < (await buttons.count()); i++) {
        await buttons.nth(i).click();
        await frame.locator("button[data-edge]").first().click();
        await frame.locator("path.active").waitFor({ state: "attached" });
        flows++;
      }
    }
  }
  assert.equal(titles.size, files.length);
  assert.ok(diagrams >= 13 && flows >= 14);
  await p.goto(base);
  await p.setViewportSize({ width: 390, height: 844 });
  await p.locator("aside button").click();
  await p.fill("input[type=search]", "checkout");
  assert.ok((await p.locator("nav a:visible").count()) > 0);
  assert.ok(
    await p.evaluate(() => document.documentElement.scrollWidth <= innerWidth),
  );
  assert.deepEqual(errors, []);
  console.log({ base, pages: titles.size, diagrams, flows, errors });
} finally {
  await b.close();
}