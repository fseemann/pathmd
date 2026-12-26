import { chromium } from "playwright";
import { mkdtempSync, rmSync, writeFileSync } from "node:fs";
import { tmpdir, userInfo } from "node:os";
import { join } from "node:path";
import fonts from "./fonts.conf" with { type: "text" };
export async function launch() {
  if (
    userInfo().homedir === "/home/hermes" &&
    (await Bun.file(
      "/home/hermes/libs/usr/share/fonts/truetype/liberation/LiberationSans-Regular.ttf",
    ).exists())
  ) {
    // Chromium cannot read files in the executable's virtual filesystem.
    const dir = mkdtempSync(join(tmpdir(), "paths-fonts-"));
    const cleanup = () => rmSync(dir, { recursive: true, force: true });
    try {
      const config = join(dir, "fonts.conf");
      writeFileSync(config, fonts);
      const browser = await chromium.launch({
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
  return chromium.launch();
}