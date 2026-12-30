import { chmod, copyFile, mkdir } from "node:fs/promises";
import { embeddedAssets } from "./assets";
import { dependencies, devDependencies } from "../package.json";

// Stage a separate, allowlisted package. The Bun development project stays private.
const dir = "out/npm";
const result = await Bun.build({
  entrypoints: ["index.ts"],
  target: "node",
  format: "esm",
  packages: "external",
  define: await embeddedAssets(),
});
if (!result.success) throw new AggregateError(result.logs);
const source = await result.outputs[0].text();
await mkdir(dir, { recursive: true });
await Bun.write(`${dir}/paths.js`, source.replace(/^#![^\n]*/, "#!/usr/bin/env node"));
await chmod(`${dir}/paths.js`, 0o755);
await copyFile("LICENSE", `${dir}/LICENSE`);
await copyFile("npm/README.md", `${dir}/README.md`);
const manifest = {
  name: "pathsmd",
  version: "0.1.0",
  description: "Preview Markdown wikis and explore named paths through Mermaid diagrams",
  license: "MIT",
  repository: "github:fseemann/paths",
  type: "module",
  engines: { node: ">=22" },
  bin: { paths: "paths.js" },
  files: ["paths.js"],
  dependencies: {
    jsdom: dependencies.jsdom,
    "jsonc-parser": dependencies["jsonc-parser"],
    "markdown-it": dependencies["markdown-it"],
  },
  peerDependencies: { playwright: devDependencies.playwright },
  peerDependenciesMeta: { playwright: { optional: true } },
};
await Bun.write(`${dir}/package.json`, JSON.stringify(manifest, null, 2) + "\n");
