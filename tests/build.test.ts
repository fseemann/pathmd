import { test, expect } from "bun:test";
import { mkdtempSync, rmSync } from "node:fs";
import { tmpdir } from "node:os";
import { launch } from "./browser";
test("build a linked wiki, search prose, explore shared diagrams and reject broken references", async () => {
  const root = mkdtempSync(tmpdir() + "/paths-wiki-"),
    src = root + "/wiki";
  const cli = (...args: string[]) =>
    Bun.spawnSync([process.execPath, "index.ts", ...args]);
  const build = (format: string) => {
    const r = cli(
      "build",
      src,
      "--format",
      format,
      "--out",
      root + "/" + format,
    );
    expect(r.exitCode, r.stderr.toString()).toBe(0);
  };
  const graph = "```mermaid\nflowchart LR\n A pay@--> B\n```";
  const flow =
    "[System architecture](../map.md)\n\n## Pay now\n\n<!-- paths:flow -->\n1. `pay` Authorize the cart.";
  try {
    await Bun.write(
      src + "/Home.md",
      "# Store\n\n[Checkout](flows/pay.md#pay-now)\n\n![Logo](logo.svg)",
    );
    await Bun.write(
      src + "/logo.svg",
      '<svg xmlns="http://www.w3.org/2000/svg"/>',
    );
    await Bun.write(src + "/map.md", "# Map\n\n" + graph);
    await Bun.write(src + "/flows/pay.md", "# Checkout\n\n" + flow);
    await Bun.write(src + "/two.md", "# Two maps\n\n" + graph + "\n\n" + graph);
    build("html");
    expect(await Bun.file(root + "/html/logo.svg").exists()).toBe(true);
    const b = await launch();
    try {
      const p = await b.newPage();
      p.setDefaultTimeout(2500);
      await p.goto("file://" + root + "/html/index.html");
      await p.fill("input[type=search]", "authorize");
      expect(await p.locator("nav a:visible").allTextContents()).toEqual([
        "Checkout",
      ]);
      await p.locator("article a").first().click();
      expect(p.url()).toEndWith("/flows/pay.html#pay-now");
      await p.frameLocator("iframe").locator("button[data-edge=pay]").click();
      await p
        .frameLocator("iframe")
        .locator("path.active[data-id=pay]")
        .waitFor({ state: "attached" });
      await p.goto("file://" + root + "/html/two.html");
      expect(await p.locator("iframe").count()).toBe(2);
    } finally {
      await b.close();
    }
    build("github-markdown");
    expect(
      await Bun.file(root + "/github-markdown/flows/pay.md").text(),
    ).toContain("pay-now.svg");
    build("widgets");
    expect(await Bun.file(root + "/widgets/flows/pay.html").exists()).toBe(
      true,
    );
    await Bun.write(src + "/flows/pay.md", flow.replace("`pay`", "`oops`"));
    expect(cli("validate", src).stderr.toString()).toContain(
      "unknown edge oops",
    );
    await Bun.write(src + "/Home.md", "[missing](absent.md)");
    expect(cli("build", src, "-o", root + "/html").stderr.toString()).toContain(
      "absent.md",
    );
    expect(await Bun.file(root + "/html/index.html").exists()).toBe(true);
  } finally {
    rmSync(root, { recursive: true, force: true });
  }
}, 60000);
