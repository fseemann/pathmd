import { expect, test } from "bun:test";
import { mkdtempSync, rmSync, unlinkSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { previewBuild } from "../src/serve";
import { runtime } from "../src/runtime";
import { inspect } from "../src/inspect";
import { launch } from "./browser";

const diagram = "```mermaid\nflowchart LR\n A send@--> B\n```";
const flow = '\n\n<!-- pathmd:flow "Copy" -->\n1. `send` Copy.';
const project = (presentation: object) => JSON.stringify({ presentation }, null, 2);

function cli(...args: string[]) {
  const result = Bun.spawnSync([process.execPath, "index.ts", ...args]);
  expect(result.exitCode, result.stderr.toString()).toBe(0);
}

test("user palette and presentation defaults are overridden per project field", async () => {
  const dir = mkdtempSync(join(tmpdir(), "paths-user-"));
  const browser = await launch();
  try {
    const config = join(dir, "pathmd", "pathmd.json"), file = join(dir, "guide.md");
    await Bun.write(config, JSON.stringify({
      themes: { ocean: { extends: "dark", background: "#123456", active: "#abcd12" } },
      presentation: { theme: "ocean", numbers: true, toolbar: "none" },
    }));
    await Bun.write(file, diagram + flow);
    const render = (format: string) => {
      const out = join(dir, format === "svg" ? "out.svg" : "out.html");
      const result = Bun.spawnSync([process.execPath, "index.ts", "render", file, "--format", format, "--flow", "copy", "-o", out],
        { env: { ...process.env, XDG_CONFIG_HOME: dir } });
      expect(result.exitCode, result.stderr.toString()).toBe(0);
      return out;
    };
    const p = await browser.newPage();
    await p.goto("file://" + render("widget"));
    expect(await p.locator("body").evaluate(el => getComputedStyle(el).backgroundColor)).toBe("rgb(18, 52, 86)");
    expect(await p.locator("[data-badge]").count()).toBe(1);
    expect(await p.getByRole("toolbar").count()).toBe(0);
    await Bun.write(join(dir, "paths.json"), project({ numbers: false }));
    expect(await Bun.file(render("svg")).text()).toMatch(/#abcd12|171, 205, 18/i);
    await Bun.write(join(dir, "paths.json"), project({ theme: "print", numbers: false }));
    await p.goto("file://" + render("widget") + "?project");
    expect(await p.locator("body").getAttribute("data-theme")).toBe("print");
    expect(await p.locator("[data-badge]").count()).toBe(0);
    expect(await p.getByRole("toolbar").count()).toBe(0);
  } finally {
    await browser.close();
    rmSync(dir, { recursive: true, force: true });
  }
}, 20000);

test("flow selector switches at the configured count and keeps narrow tabs on one row", async () => {
  const dir = mkdtempSync(join(tmpdir(), "paths-selector-"));
  const browser = await launch();
  try {
    const file = join(dir, "guide.md"), output = join(dir, "guide.html");
    await Bun.write(join(dir, "paths.json"), project({ flowSelector: "wrap", flowSelectorThreshold: 4 }));
    await Bun.write(file, "<!-- paths:diagram flowSelector=auto -->\n" + diagram + flow +
      flow.replace("Copy", "Retry delivery") + flow.replace("Copy", "Cancel delivery"));
    cli("render", file, "--format", "widget", "--flow-selector-threshold", "3", "-o", output);
    const p = await browser.newPage({ viewport: { width: 360, height: 640 } });
    p.setDefaultTimeout(2500);
    const url = "file://" + output;
    await p.goto(url);
    const picker = p.getByRole("button", { name: /Choose flow/ });
    await picker.click();
    await p.getByRole("searchbox").fill("CANCEL");
    await p.keyboard.press("Enter");
    await picker.filter({ hasText: "Cancel delivery" }).waitFor();
    expect(await p.getByLabel("Next flow").isDisabled()).toBe(true);
    await p.getByLabel("Previous flow").click();
    await picker.filter({ hasText: "Retry delivery" }).waitFor();
    await p.goto(url + "?flowSelectorThreshold=4&flow=cancel-delivery");
    const tabs = p.locator('#tabs [aria-pressed]');
    await tabs.last().waitFor();
    const rows = () => tabs.evaluateAll(items => new Set(items.map(item => item.getBoundingClientRect().top)).size);
    expect(await rows()).toBe(1);
    const left = p.getByLabel("Scroll flows left");
    await left.waitFor();
    expect(await tabs.last().getAttribute("aria-pressed")).toBe("true");
    expect(await tabs.last().evaluate(el => el.getBoundingClientRect().right <= document.querySelector('#tabs')!.getBoundingClientRect().right)).toBe(true);
    await left.click();
    await p.getByLabel("Scroll flows right").click();
    await p.setViewportSize({ width: 1080, height: 640 });
    await left.waitFor({ state: "hidden" });
    await p.setViewportSize({ width: 360, height: 640 });
    await left.waitFor();
    await p.goto(url + "?flowSelector=wrap");
    await tabs.last().waitFor();
    expect(await rows()).toBeGreaterThan(1);
  } finally {
    await browser.close();
    rmSync(dir, { recursive: true, force: true });
  }
});

test("render merges settings per diagram and honors temporary URL overrides", async () => {
  const dir = mkdtempSync(join(tmpdir(), "paths-render-config-"));
  const browser = await launch();
  try {
    const file = join(dir, "guide.md"), output = join(dir, "guide.html");
    await Bun.write(join(dir, "paths.json"), project({ theme: "dark", toolbar: "none", numbers: false }));
    await Bun.write(file, ["<!-- paths:diagram numbers=false toolbar=all -->", diagram + flow, "", diagram + flow].join("\n"));
    cli("render", file, "--numbers", "--toolbar", "zoom,fit", "-o", output);
    const p = await browser.newPage();
    p.setDefaultTimeout(3000);
    await p.goto("file://" + output);
    const first = p.frameLocator("iframe").first(), second = p.frameLocator("iframe").last();
    await first.getByRole("toolbar").waitFor();
    await second.getByRole("toolbar").waitFor();
    expect(await first.locator("body").getAttribute("data-theme")).toBe("dark");
    expect(await first.locator("select").count()).toBe(1);
    expect(await first.locator("[data-badge]").count()).toBe(0);
    expect(await second.locator("select").count()).toBe(0);
    expect(await second.locator("[data-badge]").count()).toBe(1);
    await p.goto("file://" + output + "?numbers=true&toolbar=none");
    await first.locator("[data-badge]").waitFor();
    expect(await first.getByRole("toolbar").count()).toBe(0);
  } finally {
    await browser.close();
    rmSync(dir, { recursive: true, force: true });
  }
}, 20000);

test("shared diagrams inherit source settings, then local settings and wiki URL overrides", async () => {
  const dir = mkdtempSync(join(tmpdir(), "paths-shared-options-"));
  const root = join(dir, "wiki"), out = join(dir, "site");
  const browser = await launch();
  try {
    await Bun.write(join(root, "map.md"), "<!-- paths:diagram numbers=true toolbar=none -->\n" + diagram);
    await Bun.write(join(root, "paths.json"), project({ theme: "dark", numbers: false }));
    await Bun.write(join(root, "index.md"), "<!-- paths:diagram toolbar=zoom,fit -->\n[System architecture](map.md)" + flow);
    cli("build", root, "--theme", "print", "-o", out);
    const p = await browser.newPage();
    p.setDefaultTimeout(3000);
    const frame = p.frameLocator("iframe");
    await p.goto(`file://${out}/index.html`);
    await frame.locator("[data-badge]").waitFor();
    expect(await frame.locator("body").getAttribute("data-theme")).toBe("print");
    expect(await frame.getByRole("toolbar").count()).toBe(1);
    expect(await frame.locator("select").count()).toBe(0);
    await p.goto(`file://${out}/index.html?toolbar=all&numbers=0&theme=light`);
    await frame.locator("select").waitFor();
    expect(await frame.locator("[data-badge]").count()).toBe(0);
    expect(await frame.locator("body").getAttribute("data-theme")).toBe("light");
    cli("build", root, "--format", "github-markdown", "-o", out);
    expect(await Bun.file(join(out, "index-assets/copy.svg")).text()).toContain('data-badge="send"');
  } finally {
    await browser.close();
    rmSync(dir, { recursive: true, force: true });
  }
}, 20000);

test("validate locates settings errors in project and Markdown together", async () => {
  const root = mkdtempSync(join(tmpdir(), "paths-diagnostics-"));
  try {
    await Bun.write(join(root, "pathmd.json"), project({ toolbar: ["zoom", "zoom"] }));
    await Bun.write(join(root, "guide.md"), "# Guide\n\n<!-- paths:diagram theme=night -->\n" + diagram);
    const result = await inspect(["validate", root, "--format", "json"], runtime);
    expect(result.exitCode).toBe(1);
    expect(JSON.parse(result.stdout).diagnostics).toEqual(expect.arrayContaining([
      expect.objectContaining({ code: "P009", path: "guide.md", line: 3 }),
      expect.objectContaining({ code: "P009", path: "pathmd.json", line: 3 }),
    ]));
  } finally {
    rmSync(root, { recursive: true, force: true });
  }
}, 10000);

test("preview loads, edits and removes project defaults without rerendering Mermaid", async () => {
  const dir = mkdtempSync(join(tmpdir(), "paths-settings-"));
  const root = join(dir, "wiki"), out = join(dir, "site");
  const config = join(root, "paths.json");
  const previous = process.env.XDG_CONFIG_HOME;
  process.env.XDG_CONFIG_HOME = dir;
  const user = join(dir, "paths", "paths.json");
  const canonicalProject = join(root, "pathmd.json");
  const canonicalUser = join(dir, "pathmd", "pathmd.json");
  let calls = 0;
  try {
    await Bun.write(join(root, "index.md"), diagram + flow);
    await Bun.write(config, project({ numbers: true, toolbar: ["zoom", "fit"] }));
    const build = previewBuild(root, {
      ...runtime,
      diagrams: { async render() {
        calls++;
        return { svg: "<svg/>", edges: { send: ["A", "B"] }, edgeCount: 1, images: {} };
      } },
    });
    const widget = () => Bun.file(join(out, "index.widget.html")).text();
    expect((await build(out)).errors).toEqual([]);
    expect(await widget()).toContain('"numbers":true');
    expect(await widget()).toContain('"toolbar":["zoom","fit"]');
    await Bun.write(canonicalProject, project({ numbers: false }));
    expect((await build(out)).changed).toContain("index.html");
    expect(await widget()).toContain('"numbers":false');
    expect(await widget()).not.toContain('"toolbar":["zoom","fit"]');
    unlinkSync(canonicalProject);
    expect((await build(out)).changed).toContain("index.html");
    expect(await widget()).toContain('"numbers":true');
    await Bun.write(config, project({ numbers: false }));
    expect((await build(out)).changed).toContain("index.html");
    const good = await widget();
    expect(good).toContain('"numbers":false');
    await Bun.write(config, project({ numbers: "false" }));
    expect((await build(out)).errors.join(" ")).toContain("P009 3:5 paths.json");
    expect(await widget()).toBe(good);
    unlinkSync(config);
    expect((await build(out)).changed).toContain("index.html");
    expect(await widget()).not.toContain('"numbers":false');
    await Bun.write(user, project({ numbers: true }));
    expect((await build(out)).changed).toContain("index.html");
    expect(await widget()).toContain('"numbers":true');
    await Bun.write(user, JSON.stringify({ themes: { unsafe: { active: "url(example)" } } }));
    expect((await build(out)).errors.join(" ")).toContain(user);
    await Bun.write(canonicalUser, project({ numbers: false }));
    expect((await build(out)).errors).toEqual([]);
    expect(await widget()).toContain('"numbers":false');
    unlinkSync(canonicalUser);
    expect((await build(out)).errors.join(" ")).toContain(user);
    unlinkSync(user);
    expect((await build(out)).changed).toContain("index.html");
    expect(calls).toBe(1);
  } finally {
    if (previous === undefined) delete process.env.XDG_CONFIG_HOME;
    else process.env.XDG_CONFIG_HOME = previous;
    rmSync(dir, { recursive: true, force: true });
  }
});
