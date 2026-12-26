import { viewer } from "../src/adapters/viewer";

// Package browser scripts as data, not modules in the CLI runtime.
function compressed(source: string) {
  return JSON.stringify(Buffer.from(Bun.gzipSync(source)).toString("base64"));
}
const { script } = await viewer.load();
const mermaid = await Bun.file("node_modules/mermaid/dist/mermaid.min.js").text();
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
  define: {
    PATHS_VIEWER: compressed(script),
    PATHS_MERMAID: compressed(mermaid),
  },
});
if (!result.success) throw new AggregateError(result.logs);
console.log(`${outfile}: ${Bun.file(outfile).size} bytes`);
