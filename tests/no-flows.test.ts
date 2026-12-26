import { expect, test } from "bun:test";
import { mkdtempSync, rmSync } from "node:fs";
import { tmpdir } from "node:os";
import { pathToFileURL } from "node:url";
import { launch } from "./browser";

test("a diagram without flows uses the full canvas without flow controls", async () => {
  const browser = await launch();
  const dir = mkdtempSync(tmpdir() + "/no-flows-");
  try {
    const input = dir + "/src";
    const output = dir + "/widgets";
    await Bun.write(input + "/plain.md", "```mermaid\nflowchart LR\n  A call@--> B\n```\n");
    const result = Bun.spawnSync([
      process.execPath,
      "index.ts",
      "build",
      input,
      "--format",
      "widgets",
      "--out",
      output,
    ]);
    expect(result.exitCode, result.stderr.toString()).toBe(0);
    const page = await browser.newPage();
    await page.goto(pathToFileURL(output + "/plain.html").href);
    await page.getByRole("toolbar").waitFor({ timeout: 2000 });
    for (const width of [1280, 390]) {
      await page.setViewportSize({ width, height: 800 });
      expect(await page.locator("aside").isVisible()).toBe(false);
      expect(await page.locator("#tabs").isVisible()).toBe(false);
      expect((await page.locator(".canvas").boundingBox())!.width).toBe(
        (await page.locator(".layout").boundingBox())!.width,
      );
    }
  } finally {
    await browser.close();
    rmSync(dir, { recursive: true, force: true });
  }
}, 15000);