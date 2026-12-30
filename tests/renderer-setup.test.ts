import { expect, test } from "bun:test";
import { mkdtempSync, rmSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";

test("missing Chromium gives one setup instruction, not a diagram error per wiki page", () => {
  const dir = mkdtempSync(join(tmpdir(), "paths-no-browser-"));
  try {
    for (const [command, input, format] of [
      ["render", "demo/orders.md", "svg"],
      ["build", "demo/wiki", "github-markdown"],
    ]) {
      const output = join(dir, "export.svg");
      const result = Bun.spawnSync([process.execPath, "index.ts", command, input, "--format", format, "-o", output], {
        env: { ...process.env, PLAYWRIGHT_BROWSERS_PATH: dir },
      });
      const message = result.stderr.toString();
      expect(result.exitCode).toBe(1);
      expect(message).toStartWith("pathmd: Chromium headless shell is missing");
      expect(message.match(/npx playwright install chromium --only-shell/g)).toHaveLength(1);
      expect(message).not.toMatch(/P006|Executable doesn't exist|Playwright Team|npm install/);
      expect(result.stdout.toString()).toBe("");
    }
  } finally {
    rmSync(dir, { recursive: true, force: true });
  }
}, 15000);
