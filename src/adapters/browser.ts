import { existsSync, mkdtempSync, rmSync, writeFileSync } from "node:fs";
import { tmpdir, userInfo } from "node:os";
import { join } from "node:path";
import fonts from "./fonts.conf" with { type: "text" };
export async function launch() {
  const { chromium } = await import("playwright").catch((cause) => {
    throw new Error("Static exports require Playwright. Run npm install -D pathsmd playwright && npx playwright install chromium --only-shell, then use npx paths.", { cause });
  });
  const start = async (options?: Parameters<typeof chromium.launch>[0]) => {
    try {
      return await chromium.launch(options);
    } catch (cause) {
      throw new Error(`Could not start Chromium. Run npx playwright install chromium --only-shell. ${(cause as Error).message}`, { cause });
    }
  };
  if (
    userInfo().homedir === "/home/hermes" &&
    existsSync(
      "/home/hermes/libs/usr/share/fonts/truetype/liberation/LiberationSans-Regular.ttf",
    )
  ) {
    // Chromium cannot read files in the executable's virtual filesystem.
    const dir = mkdtempSync(join(tmpdir(), "paths-fonts-"));
    const cleanup = () => rmSync(dir, { recursive: true, force: true });
    try {
      const config = join(dir, "fonts.conf");
      writeFileSync(config, fonts);
      const browser = await start({
        env: {
          ...process.env,
          FONTCONFIG_FILE: config,
          LD_LIBRARY_PATH: "/home/hermes/libs/usr/lib/x86_64-linux-gnu",
        },
      });
      browser.once("disconnected", cleanup);
      return browser;
    } catch (error) {
      cleanup();
      throw error;
    }
  }
  return start();
}