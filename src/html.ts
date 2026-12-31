import { createHash } from "node:crypto";
import type { CompiledSection, DiagramModel, ViewerModel } from "./model";
import type { ParsedDocument, ViewerAssets } from "./ports";
import type { PresentationOptions } from "./presentation";
import { escapeHtml } from "./escape";
const header = `<header><b>⌘ &nbsp; pathmd</b> <button id="download">↓ Markdown</button></header>`;

function page(title: string, css: string, widget: boolean, body: string, id: string, data: object) {
  const json = JSON.stringify(data).replaceAll("<", "\\u003c");
  const style = widget ? "main{width:100%;padding:0}body{background:transparent}" : "";
  return `<!doctype html><html lang="en"><meta charset="utf-8"><meta name="viewport" content="width=device-width,initial-scale=1"><title>${widget ? "pathmd diagram" : escapeHtml(title)}</title><style>${css}${style}</style><body><main>${body}</main><script type="application/json" id="${id}">${json}</script>`;
}

// Only the trusted offline bundle can run. srcdoc children inherit this policy.
// Local preview polls its own origin; block remote resources even during layout.
function finish(html: string, script: string, widget: boolean) {
  const hash = createHash("sha256").update(script).digest("base64");
  const images = widget ? "'none'" : "'self'";
  const policy = `default-src 'none'; img-src ${images}; script-src 'sha256-${hash}'; style-src 'unsafe-inline'; connect-src 'self'; base-uri 'none'; form-action 'none'`;
  return html.replace('<meta charset="utf-8">', `$&<meta http-equiv="Content-Security-Policy" content="${policy}">`) +
    `<script id="viewer">${script}</script></body></html>`;
}

export async function renderDocument(
  doc: ParsedDocument,
  sections: CompiledSection[],
  viewer: ViewerAssets,
  widget: boolean,
  fallbackTheme?: PresentationOptions["theme"],
) {
  if (sections.length === 1) {
    const { model, presentation } = sections[0];
    return renderHtml(doc, model, viewer, widget, presentation.flow, presentation);
  }
  const { css, script } = await viewer.load();
  const embeds = new Map<number, string>();
  const flowLinks = new Map<number, string>();
  for (const [i, part] of sections.entries()) {
    const { model, presentation } = part;
    const content = diagramPage(doc, model, css, true, presentation.flow, presentation);
    embeds.set(part.doc.diagrams[0].slot, `<iframe title="Diagram ${i + 1}" name="paths-fit-${i + 1}" height="520" data-content="${escapeHtml(content)}"></iframe>`);
    model.flows.forEach((f, j) => flowLinks.set(part.doc.flowBlocks[j].list!.start, f.slug));
  }
  const body = widget ? [...embeds.values()].join("") : header + doc.html({ embeds, flowLinks });
  const data = { source: widget ? undefined : doc.source, theme: sections[0]?.presentation.theme ?? fallbackTheme };
  return finish(page(doc.title, css + "iframe{display:block;width:100%;border:0}", widget, body, "collection", data), script, widget);
}
export async function renderHtml(
  doc: ParsedDocument,
  model: DiagramModel,
  viewer: ViewerAssets,
  widget: boolean,
  flow?: string,
  presentation?: ViewerModel["presentation"],
) {
  const { css, script } = await viewer.load();
  return finish(diagramPage(doc, model, css, widget, flow, presentation), script, widget);
}

function diagramPage(
  doc: ParsedDocument,
  model: DiagramModel,
  css: string,
  widget: boolean,
  flow?: string,
  presentation?: ViewerModel["presentation"],
) {
  const { source, diagrams } = doc;
  const { flows, edges, svg } = model;
  const panel = `<section${widget ? ' data-widget' : ''}><div class="flow-tools"><div id="tabs"></div></div><div class="layout"><div class="canvas">${svg}</div><aside id="paths-steps"></aside></div></section>`;
  const html = widget
    ? panel
    : header +
      doc.html({
        embeds: new Map([[diagrams[0].slot, panel]]),
        flowLinks: new Map(flows.map((f, i) => [doc.flowBlocks[i].list!.start, f.slug])),
      });
  return page(doc.title, css, widget, html, "model", {
    flows: flows.map(({ title, slug, steps }) => ({ title, slug, steps })),
    presentation,
    code: model.code,
    edges,
    source: widget ? undefined : source,
    flow,
  } satisfies ViewerModel & Pick<DiagramModel, "code">);
}
