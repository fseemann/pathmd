import { resolve } from "node:path";
import { runtime } from "../src/runtime";
import { buildWiki } from "../src/wiki";

// The handbook uses small diagrams. Leave node search on the large parcel map.
await buildWiki({
  root: "demo/wiki",
  output: resolve("public/wiki"),
  format: "html",
  check: false,
  presentation: { numbers: true, toolbar: ["zoom", "fit"] },
}, runtime);