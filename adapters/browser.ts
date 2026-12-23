import { chromium } from "playwright";
export async function launch() {
  if (
    await Bun.file(
      "/home/hermes/libs/usr/share/fonts/truetype/liberation/LiberationSans-Regular.ttf",
    ).exists()
  ) {
    process.env.FONTCONFIG_FILE = import.meta.dir + "/../fonts.conf";
    process.env.LD_LIBRARY_PATH = "/home/hermes/libs/usr/lib/x86_64-linux-gnu";
  }
  return chromium.launch();
}
