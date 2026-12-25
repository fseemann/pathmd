import { expect, test } from "bun:test";
import { mkdtempSync, rmSync } from "node:fs";
import { tmpdir } from "node:os";
import { pathToFileURL } from "node:url";
import { launch } from "./browser";

test("model and download edges keep Mermaid IDs and highlight independently", async () => {
  const dir = mkdtempSync(tmpdir() + "/paths-collision-");
  const input = dir + "/input.md";
  const output = dir + "/output.html";
  try {
    await Bun.write(input, `# Example

\`\`\`mermaid
flowchart LR
  A model@--> B
  B download@--> C
\`\`\`

## Example path
<!-- paths:flow -->
1. \`model\` Load
2. \`download\` Save
`);
    const render = Bun.spawnSync([
      process.execPath, "index.ts", "render", input, output,
    ]);
    expect(render.exitCode, render.stderr.toString()).toBe(0);
    const browser = await launch();
    try {
      const page = await browser.newPage();
      page.setDefaultTimeout(3000);
      await page.goto(pathToFileURL(output).href);
      for (const id of ["model", "download"]) {
        expect(await page.locator(`#${id}`).count()).toBe(1);
        await page.locator(`[data-edge="${id}"]`).click();
        await page.locator("path.dim").waitFor({ state: "attached" });
        expect(await page.locator("path.active").getAttribute("id")).toBe(
          `map-${id}`,
        );
      }
    } finally {
      await browser.close();
    }
  } finally {
    rmSync(dir, { recursive: true, force: true });
  }
}, 20000);
