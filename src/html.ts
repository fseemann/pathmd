import type { DiagramModel, ViewerModel } from "./model";
import type { ParsedDocument, ViewerAssets } from "./ports";
import { escapeHtml } from "./escape";
export async function renderHtml(
  doc: ParsedDocument,
  model: DiagramModel,
  viewer: ViewerAssets,
  widget: boolean,
  flow?: string,
  presentation?: ViewerModel["presentation"],
) {
  const { source, diagrams } = doc;
  const { flows, edges, svg } = model;
  const panel = `<section><div id="tabs"></div><div class="layout"><div class="canvas">${svg}</div><aside></aside></div></section>`;
  const html = widget
    ? panel
    : `<header><b>⌘ &nbsp; PATHS</b> / Architecture wiki <button id="download">↓ Markdown</button></header>` +
      doc.html({
        embeds: new Map([[diagrams[0].slot, panel]]),
        flowLinks: new Map(flows.map((f, i) => [doc.flowBlocks[i].list!.start, f.slug])),
      });
  const data = JSON.stringify({
    flows: flows.map(({ title, slug, steps }) => ({ title, slug, steps })),
    presentation,
    edges,
    source: widget ? undefined : source,
    flow,
  } satisfies ViewerModel).replaceAll("<", "\\u003c");
  const title = widget ? "Paths diagram" : escapeHtml(doc.title);
  const { css, script } = await viewer.load();
  return `<!doctype html><html lang="en"><meta charset="utf-8"><meta name="viewport" content="width=device-width,initial-scale=1"><title>${title}</title><style>${css}${widget ? "main{width:100%;padding:0}body{background:transparent}" : ""}</style><body><main>${html}</main><script type="application/json" id="model">${data}</script><script>${script}</script></body></html>`;
}
