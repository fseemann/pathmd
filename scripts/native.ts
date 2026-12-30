import { embeddedAssets } from "./assets";
const aot = Bun.argv.includes("--aot");
const outfile = aot ? "out/paths-aot" : "out/paths";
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
  define: await embeddedAssets(),
});
if (!result.success) throw new AggregateError(result.logs);
console.log(`${outfile}: ${Bun.file(outfile).size} bytes`);
