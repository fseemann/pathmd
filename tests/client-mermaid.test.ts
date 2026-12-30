import { expect, test } from "bun:test";
import { mkdtempSync, rmSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { pathToFileURL } from "node:url";
import { launch } from "./browser";
import { renderHtml } from "../src/html";
import { markdown } from "../src/adapters/markdown";
import { compile } from "../src/model";
import { mermaid } from "../src/adapters/mermaid";
import { viewer } from "../src/adapters/viewer";

async function widget(code: string) {
  const doc = markdown.parse(`\`\`\`mermaid
${code}
\`\`\`

<!-- paths:flow "Send" -->
1. \`send\` Run`);
  const model = await compile(doc, mermaid, "interactive");
  return renderHtml(doc, model, viewer, true, "send");
}

test("standalone HTML loads relative Markdown images but blocks remote Mermaid images", async () => {
  const doc = markdown.parse(`![Logo](./logo.svg)

\`\`\`mermaid
flowchart LR
  A@{ img: "https://example.invalid/test.png", w: 60, h: 60 }
  A send@--> B
\`\`\`

<!-- paths:flow "Send" -->
1. \`send\` Run`);
  const model = await compile(doc, mermaid, "interactive");
  const browser = await launch();
  const dir = mkdtempSync(join(tmpdir(), "paths-images-"));
  try {
    const file = join(dir, "index.html");
    writeFileSync(file, await renderHtml(doc, model, viewer, false));
    writeFileSync(join(dir, "logo.svg"), '<svg xmlns="http://www.w3.org/2000/svg" width="12" height="12"/>');
    const page = await browser.newPage();
    const requests: string[] = [];
    await page.route(/^https?:/, route => {
      requests.push(route.request().url());
      return route.abort();
    });
    await page.goto(pathToFileURL(file).href);
    expect(await page.getByAltText("Logo").evaluate(img => (img as HTMLImageElement).naturalWidth)).toBe(12);
    expect(await page.getByRole("alert").textContent({ timeout: 5000 })).toContain("Unable to render diagram");
    expect(requests).toEqual([]);
  } finally {
    await browser.close();
    rmSync(dir, { recursive: true, force: true });
  }
}, 15000);

test("offline browser renders Mermaid source before mounting pathmd controls", async () => {
  const browser = await launch();
  try {
    const context = await browser.newContext();
    const page = await context.newPage();
    const requests: string[] = [];
    await context.route("**/*", route => {
      requests.push(route.request().url());
      return route.abort();
    });
    await page.setContent(await widget(`---
config:
  themeCSS: '.node { background-image: url(https://example.invalid/tile.png); }'
---
flowchart LR
      %% </script><script>window.pathsProbeExecuted = true</script>
      A{Ready?} send@-->|Yes| B[(Store)]
      classdef store fill:#fff
      class B store`));
    await page.locator("[data-edge=send]").click({ timeout: 5000 });
    expect(await page.locator("[data-node=A] polygon").count()).toBe(1);
    expect(await page.locator("[data-node=B] path").count()).toBeGreaterThan(0);
    expect(await page.locator(".edgeLabel[data-state=active]").textContent()).toContain("Yes");
    expect(await page.evaluate(() => "pathsProbeExecuted" in window)).toBe(false);
    // A remote image is requested by Mermaid during layout, before we see
    // the returned SVG. Block that request and surface the decoding error.
    const blocked = await context.newPage();
    await blocked.setContent(await widget(`flowchart LR
      A@{ img: "https://example.invalid/test.png", w: 60, h: 60 }
      A send@--> B`));
    const alert = blocked.getByRole("alert");
    expect(await alert.textContent({ timeout: 5000 })).toContain("Unable to render diagram");
    expect(await blocked.locator(".canvas svg").count()).toBe(0);
    expect(requests).toEqual([]);
  } finally {
    await browser.close();
  }
}, 15000);
