import { test, expect } from "bun:test";
import { mkdtempSync, rmSync } from "node:fs";
import { join } from "node:path";
import { tmpdir } from "node:os";
import { launch } from "./browser";
import { previewBuild } from "../src/serve";
import { runtime } from "../src/runtime";
const map = "```mermaid\nflowchart LR\n A first@--> B\n B second@--> C\n```";
const flow =
  "# Buy\n\n[System architecture](map.md)\n\n## Pay\n\n<!-- paths:flow -->\n1. `first` Start\n2. `second` Finish";
async function fixture() {
  const dir = mkdtempSync(join(tmpdir(), "paths-live-"));
  const root = join(dir, "src");
  await Bun.write(join(root, "map.md"), map);
  await Bun.write(join(root, "index.md"), flow);
  await Bun.write(join(root, "other.md"), "# Other");
  return { dir, root };
}
test("serve previews only the selected Markdown file and reloads edits and settings", async () => {
  const { dir, root } = await fixture();
  const file = join(root, "tracking.md");
  const source = `# Tracking\n\n${map}\n\n## Track\n\n<!-- pathmd:flow -->\n1. \`first\` Start`;
  await Bun.write(file, source);
  const browser = await launch();
  const child = Bun.spawn([process.execPath, "index.ts", "serve", file, "--port", "0", "--numbers"],
    { stdout: "pipe", stderr: "inherit" });
  try {
    const first = await child.stdout.getReader().read();
    const url = new TextDecoder().decode(first.value).match(/http:\/\/127\.0\.0\.1:\d+/)?.[0];
    expect(url).toBeTruthy();
    const page = await browser.newPage();
    page.setDefaultTimeout(8000);
    await page.goto(url!);
    await page.locator("button[data-edge=first]").click();
    await page.locator("[data-badge=first]").waitFor();
    expect((await fetch(`${url}/other.html`)).status).toBe(404);
    expect((await fetch(`${url}/other.md`)).status).toBe(404);
    await Bun.write(join(root, "pathmd.json"), JSON.stringify({ presentation: { theme: "dark" } }));
    await page.locator('body[data-theme="dark"]').waitFor();
    await Bun.write(file, "# Draft before adding a diagram");
    await page.getByRole("heading", { name: "Draft before adding a diagram" }).waitFor();
    expect(await page.locator("body").getAttribute("data-theme")).toBe("dark");
    await Bun.write(file, source.replace(" C", " Updated"));
    await page.locator("g.node").filter({ hasText: "Updated" }).waitFor();
    await Bun.write(file, source.replace("`first`", "`typo`"));
    await page.getByText(/unknown edge typo/).first().waitFor();
    await Bun.write(file, source + "\n\nRecovered");
    await page.getByText("Recovered").waitFor();
  } finally {
    child.kill();
    await child.exited;
    await browser.close();
    rmSync(dir, { recursive: true, force: true });
  }
}, 45000);
test("incremental preview reuses shared geometry, invalidates owners and preserves last good output", async () => {
  const { dir, root } = await fixture();
  const output = join(dir, "dist");
  let calls = 0;
  try {
    const build = previewBuild(root, {
      ...runtime,
      diagrams: {
        async render(input) {
          calls++;
          return runtime.diagrams.render(input);
        },
      },
    });
    expect((await build(output)).errors).toEqual([]);
    expect(calls).toBe(1);
    await Bun.write(join(root, "index.md"), flow + "\n\nUpdated");
    expect((await build(output)).changed).toEqual(["index.html"]);
    expect(calls).toBe(1);
    await Bun.write(join(root, "map.md"), map.replace(" C", " D"));
    const change = await build(output);
    expect(change.changed.sort()).toEqual([
      "index.html",
      "index.widget.html",
      "map.html",
      "map.widget.html",
    ]);
    expect(calls).toBe(2);
    const file = Bun.file(join(output, "index.html"));
    const saved = await file.text();
    await Bun.write(join(root, "index.md"), flow.replace("`second`", "`bad`"));
    expect((await build(output)).errors.join(" ")).toContain("P001");
    expect(await file.text()).toBe(saved);
  } finally {
    rmSync(dir, { recursive: true, force: true });
  }
}, 30000);
test("serve CLI reloads affected pages, restores an isolated step, displays errors and recovers", async () => {
  const { dir, root } = await fixture();
  const browser = await launch();
  const child = Bun.spawn(
    [process.execPath, "index.ts", "serve", root, "--port", "0", "--numbers", "--toolbar", "zoom,fit"],
    { stdout: "pipe", stderr: "inherit" },
  );
  try {
    const reader = child.stdout.getReader();
    const first = await reader.read();
    const url = new TextDecoder()
      .decode(first.value)
      .match(/http:\/\/127\.0\.0\.1:\d+/)?.[0];
    expect(url).toBeTruthy();
    const p = await browser.newPage();
    p.setDefaultTimeout(15000);
    const other = await browser.newPage();
    await other.goto(url + "/other.html");
    await other.evaluate(() => {
      (window as any).sentinel = 123;
    });
    await p.goto(url!);
    const widget = p.frameLocator("iframe");
    await widget.locator("button[data-edge=second]").click();
    await widget.getByText("Step 2 of 2").waitFor();
    await Bun.write(join(root, "map.md"), map.replace(" C", " Updated"));
    await widget.locator("g.node").filter({ hasText: "Updated" }).waitFor();
    await widget.getByText("Step 2 of 2").waitFor();
    expect(await other.evaluate(() => (window as any).sentinel)).toBe(123);
    const search = p.locator("aside input");
    const result = p.locator('nav a[href="other.html"]');
    await search.fill("needle");
    expect(await result.isHidden()).toBe(true);
    await Bun.write(join(root, "other.md"), "# Other\n\nNeedle");
    await result.waitFor({ timeout: 5000 });
    expect(await search.inputValue()).toBe("needle");
    expect(await widget.getByText("Step 2 of 2").isVisible()).toBe(true);
    await Bun.write(join(root, "other.md"), "# Other");
    await result.waitFor({ state: "hidden", timeout: 5000 });
    await Bun.write(join(root, "index.md"), flow.replace("`first`", "`typo`"));
    await p
      .getByText(/unknown edge typo/)
      .first()
      .waitFor();
    await Bun.write(join(root, "index.md"), flow + "\n\nRecovered");
    await p.getByText("Recovered").waitFor();
    await widget.getByText("Step 2 of 2").waitFor();
    expect(await p.getByText(/unknown edge typo/).count()).toBe(0);
    await widget.locator("[data-badge=second]").waitFor();
    expect(await widget.locator("select").count()).toBe(0);
    await Bun.write(join(root, "paths.json"), JSON.stringify({
      presentation: { theme: "dark", numbers: false, toolbar: "all" },
    }));
    await widget.locator('body[data-theme="dark"]').waitFor();
    await widget.getByText("Step 2 of 2").waitFor();
    expect(await widget.locator("[data-badge=second]").count()).toBe(1);
    expect(await widget.locator("select").count()).toBe(0);
  } finally {
    child.kill();
    await child.exited;
    await browser.close();
    rmSync(dir, { recursive: true, force: true });
  }
}, 60000);