import { embeddedAssets } from "./assets";
import { version } from "playwright/package.json";
const aot = Bun.argv.includes("--aot");
const outfile = aot ? "out/pathmd-aot" : "out/pathmd";
const result = await Bun.build({
  entrypoints: ["index.ts"],
  target: "bun",
  minify: true,
  compile: {
    outfile,
    aot,
    trim: true,
    autoloadDotenv: false,
    autoloadBunfig: false,
  },
  define: {
    ...await embeddedAssets(),
    PATHS_PLAYWRIGHT_VERSION: JSON.stringify(version),
  },
});
if (!result.success) throw new AggregateError(result.logs);
console.log(`${outfile}: ${Bun.file(outfile).size} bytes`);
