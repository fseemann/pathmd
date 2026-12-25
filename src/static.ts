import type { DiagramModel, DocumentModel, Span } from "./model";
import { join, dirname, basename } from "node:path";
import { escapeHtml } from "./escape";
export function staticFiles(
  doc: DocumentModel,
  model: DiagramModel,
  out: string,
  format: string,
  all: boolean,
  slug = "overview",
  steps = false,
) {
  const images = model.images;
  const files = new Map<string, string>();
  if (format === "svg" && !all && !steps) files.set(out, images[slug]);
  else {
    const folder =
      format === "svg"
        ? out
        : join(dirname(out), basename(out, ".md") + "-assets");
    for (const [id, svg] of Object.entries(images))
      files.set(join(folder, id + ".svg"), svg);
    if (steps)
      files.set(
        join(folder, "manifest.json"),
        JSON.stringify(
          { version: 1, files: Object.keys(images).map((id) => id + ".svg") },
          null,
          2,
        ) + "\n",
      );
    if (format === "github-markdown")
      files.set(out, wiki(doc, model, basename(folder)));
  }
  return files;
}
export function wiki(
  { source, flowBlocks, diagrams }: DocumentModel,
  { flows }: DiagramModel,
  folder: string,
  range?: Span,
  shared = false,
) {
  const lines = source.split(/\r?\n/);
  const { start, end } = range ?? { start: 0, end: lines.length };
  const image = (slug: string) =>
    `![${slug}](${encodeURIComponent(folder).replaceAll("(", "%28").replaceAll(")", "%29")}/${slug}.svg)`;
  const edits: { span: Span; text: string[] }[] = [];
  if (!shared) edits.push({ span: diagrams[0], text: ["", image("overview"), ""] });
  for (const [i, flow] of flows.entries()) {
    const { marker, list } = flowBlocks[i];
    edits.push({ span: marker, text: [] });
    edits.push({
      span: list!,
      text: [
        "", "<details>", `<summary>${escapeHtml(flow.title)}</summary>`, "",
        image(flow.slug), "", ...lines.slice(list!.start, list!.end), "", "</details>", "",
      ],
    });
  }
  const output = shared ? [image("overview"), ""] : [];
  let at = start;
  for (const { span, text } of edits.sort((a, b) => a.span.start - b.span.start)) {
    output.push(...lines.slice(at, span.start), ...text);
    at = span.end;
  }
  return output.concat(lines.slice(at, end)).join("\n");
}
