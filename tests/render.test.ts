import { test, expect, afterAll } from "bun:test";
import { mkdtempSync, rmSync } from "node:fs";
import { tmpdir } from "node:os";
import { launch } from "./browser";
const dir = mkdtempSync(tmpdir() + "/renders-");
afterAll(() => rmSync(dir, { recursive: true, force: true }));
function render(input: string, ...args: string[]) {
  const result = Bun.spawnSync([
    process.execPath,
    "index.ts",
    "render",
    input,
    ...args,
  ]);
  expect(result.exitCode, result.stderr.toString()).toBe(0);
}
test("widget omits wiki and supports CLI focus plus one-based URL override", async () => {
  const file = dir + "/widget.html";
  const input = dir + "/private.md";
  const paragraph = "Private wiki introduction";
  await Bun.write(
    input,
    paragraph + "\n\n" + (await Bun.file("demo/orders.md").text()),
  );
  render(
    input,
    "--format",
    "widget",
    "--usecase",
    "track-shipment",
    "-o",
    file,
  );
  const html = await Bun.file(file).text();
  expect(html.includes(paragraph)).toBe(false);
  expect(html).toContain("<title>Paths diagram</title>");
  const browser = await launch();
  try {
    const p = await browser.newPage();
    p.setDefaultTimeout(2000);
    await p.goto("file://" + file);
    await p.waitForSelector("path.active[data-id=lookup]", {
      state: "attached",
    });
    expect(await p.locator("header,h1,h2").count()).toBe(0);
    await p.goto("file://" + file + "?usecase=cancel-order&step=4");
    await p.waitForSelector("path.active[data-id=refund]", {
      state: "attached",
    });
    expect(await p.locator("path.active").count()).toBe(1);
    await p.keyboard.press("Escape");
    await p.waitForSelector("path.active[data-id=release]", {
      state: "attached",
    });
    await p.goto("file://" + file + "?usecase=overview");
    await p.waitForSelector("#tabs button");
    expect(await p.locator("path.active").count()).toBe(0);
    await p.goto(
      "file://" +
        file +
        "?theme=dark&mode=compact&controls=false&usecase=place-order&step=99",
    );
    await p.waitForSelector("path.active[data-id=capture]", {
      state: "attached",
    });
    expect(await p.locator("aside").isVisible()).toBe(false);
    expect(await p.locator("#tabs").isVisible()).toBe(false);
    expect(await p.locator("body").getAttribute("data-theme")).toBe("dark");
    expect(await p.locator("main").getAttribute("data-mode")).toBe("compact");
  } finally {
    await browser.close();
  }
}, 15000);