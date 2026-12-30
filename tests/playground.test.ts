import { test, expect } from "bun:test";
import { launch } from "./browser";
import { pathToFileURL } from "node:url";
test("playground exercises the shipped CLI examples at desktop and mobile widths", async () => {
  const url =
    process.env.PLAYGROUND ??
    pathToFileURL("public/playground/index.html").href;
  if (
    !process.env.PLAYGROUND &&
    !(await Bun.file("public/playground/index.html").exists())
  ) {
    const build = Bun.spawnSync([process.execPath, "scripts/playground.ts"]);
    expect(build.exitCode, build.stderr.toString()).toBe(0);
  }
  const browser = await launch();
  try {
    const p = await browser.newPage();
    p.setDefaultTimeout(3000);
    const errors: string[] = [];
    p.on("pageerror", (e) => errors.push(e.message));
    p.on("response", (r) => {
      if (r.status() >= 400) errors.push(r.url());
    });
    await p.goto(url);
    // The preview should end at the widget, even after its responsive reflow.
    const expectFittedWidget = async () => {
      const preview = p.locator('iframe[title="Widget"]');
      await preview.contentFrame().locator(".canvas svg").first().waitFor();
      await p.waitForFunction(() => {
        const el = document.querySelector<HTMLIFrameElement>('iframe[title="Widget"]');
        return el && el.name.startsWith("paths-fit-") && el.style.height !== "";
      }, undefined, { timeout: 2000 });
      const height = await preview.contentFrame().locator("main").evaluate(el => el.getBoundingClientRect().height);
      expect(Math.abs((await preview.evaluate(el => el.clientHeight)) - height)).toBeLessThan(2);
    };
    const frame = p.frameLocator("iframe");
    await expectFittedWidget();
    await p.selectOption("#flowSelector", "select");
    await frame.getByLabel(/Choose flow:/).waitFor();
    expect(await p.locator("#command").innerText()).toContain("--flow-selector select");
    await p.selectOption("#flowSelector", "auto");
    await p.selectOption("#flowSelectorThreshold", "2");
    await frame.getByLabel(/Choose flow:/).waitFor();
    expect(await p.locator("#command").innerText()).toContain("--flow-selector-threshold 2");
    await p.selectOption("#flowSelectorThreshold", "12");
    await frame.locator("#tabs button").first().waitFor();
    const find = p.getByRole("checkbox", { name: "Find node" });
    expect(await find.isChecked()).toBe(false);
    await frame.getByLabel("Zoom in").waitFor();
    await frame.getByLabel("Fit diagram").waitFor();
    expect(await frame.getByLabel("Find node").count()).toBe(0);
    expect(await p.locator("#command").innerText()).toContain("--toolbar zoom,fit");
    await find.check();
    await frame.getByLabel("Find node").waitFor();
    expect(await p.locator("#command").innerText()).toContain("--toolbar all");
    await p.selectOption("#flow", "cancel-order");
    await p.selectOption("#step", "4");
    await frame
      .locator("path.active[data-id=refund]")
      .waitFor({ state: "attached" });
    expect(await frame.locator("path.active").count()).toBe(1);
    await p.selectOption("#pathMode", "progress");
    await p.selectOption("#numbers", "1");
    await frame.locator("g[data-badge=refund]").waitFor();
    expect(await frame.locator("path.completed").count()).toBe(3);
    expect(await p.locator("#command").innerText()).toContain(
      "--mode progress --step 4",
    );
    await find.uncheck();
    await frame.getByLabel("Fit diagram").waitFor();
    expect(await frame.getByLabel("Find node").count()).toBe(0);
    expect(await p.locator("#command").innerText()).toContain("--toolbar zoom,fit");
    await p.getByRole("checkbox", { name: "Zoom" }).uncheck();
    await frame.getByLabel("Fit diagram").waitFor();
    expect(await frame.getByLabel("Zoom in").count()).toBe(0);
    expect(await p.locator("#command").innerText()).toContain("--toolbar fit");
    await p.getByRole("checkbox", { name: "Fit", exact: true }).uncheck();
    expect(await p.locator("#command").innerText()).toContain("--toolbar none");
    await p.click("[data-mode=html]");
    await frame.locator("h1").waitFor();
    await frame.locator("#tabs button").first().waitFor();
    expect(await frame.getByRole("toolbar").count()).toBe(0);
    await find.check();
    await p.selectOption("#layout", "none");
    await frame.locator('main[data-controls="false"]').waitFor();
    expect(await p.locator("#command").innerText()).toContain("--controls none");
    expect(await p.locator("#command").innerText()).not.toContain("--toolbar");
    expect(await find.count()).toBe(0);
    await p.selectOption("#layout", "compact");
    await frame.getByLabel("Find node").waitFor();
    expect(await frame.getByLabel("Fit diagram").count()).toBe(0);
    expect(await p.locator("#command").innerText()).toContain(
      "--controls compact --toolbar find",
    );
    await p.click("[data-mode=svg]");
    await p.selectOption("#flow", "track-shipment");
    await p.waitForSelector('img[src*="light-diagram/track-shipment/overview.svg"]');
    await p.selectOption("#preset", "standard");
    await p.waitForSelector('img[src*="track-shipment.svg"]');
    await p.selectOption("#preset", "documented");
    await p.selectOption("#theme", "print");
    await p.selectOption("#step", "2");
    await p.waitForSelector(
      'img[src*="print-documented/track-shipment/02-track.svg"]',
    );
    expect(
      await p
        .locator("#output img")
        .evaluate((img) => (img as HTMLImageElement).decode().then(() => true)),
    ).toBe(true);
    await p.click("[data-mode=all]");
    expect(await p.locator("img").count()).toBe(4);
    await p.click("[data-mode=wiki]");
    await frame.locator("summary").first().click();
    await frame.locator("details[open] img").waitFor();
    await p.click("[data-mode=validate]");
    await p.click("#invalid");
    expect(await p.locator("main").innerText()).toContain("unknown edge");
    await p.click("[data-mode=inspect]");
    const model = JSON.parse(await p.locator("#output pre").innerText());
    expect(model.summary.flows).toBe(3);
    await p.click("[data-mode=diagnostics]");
    const report = JSON.parse(await p.locator("#output pre").innerText());
    expect(report.valid).toBe(false);
    expect(report.diagnostics).toEqual(
      expect.arrayContaining([
        expect.objectContaining({ code: "P101", severity: "warning" }),
        expect.objectContaining({
          code: "P001",
          severity: "error",
          message: expect.stringContaining("unknownRefund"),
        }),
      ]),
    );
    await p.setViewportSize({ width: 390, height: 844 });
    for (const mode of [
      "widget",
      "html",
      "svg",
      "all",
      "wiki",
      "validate",
      "inspect",
      "diagnostics",
    ]) {
      await p.click(`[data-mode=${mode}]`);
      if (mode === "widget") await expectFittedWidget();
      expect(
        await p.evaluate(
          () => document.documentElement.scrollWidth <= innerWidth,
        ),
      ).toBe(true);
    }
    for (const file of ["widget.html", "orders.html"]) {
      await p.goto(new URL(file, url).href);
      await p.getByLabel("Zoom in").waitFor();
      await p.getByLabel("Fit diagram").waitFor();
      expect(await p.getByLabel("Find node").count()).toBe(0);
    }
    expect(errors).toEqual([]);
  } finally {
    await browser.close();
  }
}, 30000);
