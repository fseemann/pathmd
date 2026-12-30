import { existsSync, mkdtempSync, rmSync, writeFileSync } from "node:fs";
import { tmpdir, userInfo } from "node:os";
import { join } from "node:path";
import fonts from "./fonts.conf" with { type: "text" };
import { RendererUnavailable } from "../ports";

// The native binary embeds Playwright, so its browser must match that build.
declare const PATHS_PLAYWRIGHT_VERSION: string;
const installer = typeof PATHS_PLAYWRIGHT_VERSION === "undefined"
  ? "npx playwright"
  : `npx playwright@${PATHS_PLAYWRIGHT_VERSION}`;
const installShell = `${installer} install chromium --only-shell`;
const alternative = "HTML and widget exports do not require Chromium.";

export async function launch() {
  const { chromium } = await import("playwright").catch((cause) => {
    if (!/Cannot find (?:package|module) ['"]playwright['"]/.test(cause.message)) throw cause;
    throw new RendererUnavailable(`Playwright is missing. For SVG and GitHub Markdown exports, run in your project:

  npm install -D @pathmd/cli playwright
  ${installShell}

Then retry your original arguments with npx pathmd.
${alternative}`, { cause });
  });
  const start = async (options?: Parameters<typeof chromium.launch>[0]) => {
    try {
      return await chromium.launch(options);
    } catch (cause) {
      // executablePath() points at full Chrome, not the headless shell.
      // Let Playwright resolve its own revision and custom browser cache.
      const message = cause instanceof Error ? cause.message : String(cause);
      if (message.includes("Executable doesn't exist")) {
        throw new RendererUnavailable(`Chromium headless shell is missing. Install it for the user running pathmd:

  ${installShell}

${alternative}`, { cause });
      }
      if (process.platform === "linux" && /missing dependencies|error while loading shared libraries|missing libraries/i.test(message)) {
        const library = /error while loading shared libraries: ([^:\n]+)/i.exec(message)?.[1];
        throw new RendererUnavailable(`Chromium is missing ${library ?? "system libraries"}. On supported Linux distributions, run:

  ${installer} install-deps chromium

On other systems, install the missing libraries with your system package manager.
${alternative}`, { cause });
      }
      throw new RendererUnavailable(`Could not start Chromium: ${message}`, { cause });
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