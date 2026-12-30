import { viewerScript } from "../src/adapters/viewer";
import { mermaidSource } from "../src/adapters/mermaid";

// Package browser scripts as data, not modules in the CLI runtime.
function compressed(source: string) {
  return JSON.stringify(Buffer.from(Bun.gzipSync(source)).toString("base64"));
}
export async function embeddedAssets() {
  return {
    PATHS_VIEWER: compressed(await viewerScript()),
    PATHS_MERMAID: compressed(mermaidSource()),
  };
}
