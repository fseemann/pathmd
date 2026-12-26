import type { ViewerAssets } from "../ports";
import css from "./style.css" with { type: "text" };
declare const PATHS_VIEWER: string;
async function bundleViewer() {
  if (typeof PATHS_VIEWER !== "undefined") {
    const bytes = Bun.gunzipSync(Buffer.from(PATHS_VIEWER, "base64"));
    return { css, script: new TextDecoder().decode(bytes) };
  }
  const bundle = await Bun.build({
    entrypoints: [import.meta.dir + "/react.tsx"],
    target: "browser",
    format: "iife",
    minify: true,
    define: { "process.env.NODE_ENV": '"production"' },
  });
  if (!bundle.success) throw Error(String(bundle.logs));
  return { css, script: await bundle.outputs[0].text() };
}
let bundled: ReturnType<typeof bundleViewer> | undefined;
export const viewer: ViewerAssets = {
  load: () => (bundled ??= bundleViewer()),
};