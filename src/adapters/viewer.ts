import { gunzipSync } from "node:zlib";
import { mermaidSource } from "./mermaid";
import type { ViewerAssets } from "../ports";
import css from "./style.css" with { type: "text" };
declare const PATHS_VIEWER: string;
// Serialized for standalone files as well as HTTP: file:// hosts cannot read
// the child DOM. Only the wiki and showcase opt in to content sizing.
function fitWidget() {
  if (window.parent === window || !window.name.startsWith("paths-fit-")) return;
  const main = document.querySelector("main")!;
  // Size the canvas from width, not the height we report to the parent.
  main.style.setProperty("--paths-viewport", "clamp(640px, 75vw, 800px)");
  let previous = 0;
  new ResizeObserver(() => {
    const height = Math.ceil(main.getBoundingClientRect().height);
    if (height === previous) return;
    previous = height;
    parent.postMessage(
      { pathsHeight: height },
      location.origin === "null" || location.protocol === "file:" ? "*" : location.origin,
    );
  }).observe(main);
}
export async function viewerScript() {
  if (typeof PATHS_VIEWER !== "undefined") {
    const bytes = gunzipSync(Buffer.from(PATHS_VIEWER, "base64"));
    return new TextDecoder().decode(bytes);
  }
  const bundle = await Bun.build({
    entrypoints: [import.meta.dir + "/react.tsx"],
    target: "browser",
    format: "iife",
    minify: true,
    define: { "process.env.NODE_ENV": '"production"' },
  });
  if (!bundle.success) throw Error(String(bundle.logs));
  return `${await bundle.outputs[0].text()};(${fitWidget})();`;
}
async function bundleViewer() {
  const script = `${mermaidSource()}\n;globalThis.mermaid.startOnLoad=false;${await viewerScript()}`;
  return { css, script: script.replace(/<\/script/gi, "<\\/script").replace(/\r\n?/g, "\n") };
}
let bundled: ReturnType<typeof bundleViewer> | undefined;
export const viewer: ViewerAssets = {
  load: () => (bundled ??= bundleViewer()),
};