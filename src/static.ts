import type { CompiledSection, DiagramModel, DocumentModel, Span } from "./model";
import type { ExportOptions } from "./presentation";
import { join, dirname, basename, extname } from "node:path";
import { escapeHtml } from "./escape";
export function staticFiles(
  sections: CompiledSection[],
  out: string,
  format: string,
  { all, flow: slug = "overview", steps }: ExportOptions,
) {
  const files = new Map<string, string>();
  const chunks: string[] = [];
  const manifest: string[] = [];
  const matches = sections.filter(s => slug === "overview" || s.presentation.flow === slug);
  for (const [i, { doc, model, range }] of matches.entries()) {
    const suffix = i ? `-${i + 1}` : "";
    if (format === "svg" && !all && !steps) {
      const ext = extname(out);
      const path = i ? join(dirname(out), basename(out, ext) + suffix + ext) : out;
      files.set(path, model.images[slug]);
      continue;
    }
    const markdown = format === "github-markdown";
    const folder = markdown ? join(dirname(out), basename(out, ".md") + suffix + "-assets") : out;
    const prefix = !markdown && matches.length > 1 ? `diagram-${i + 1}/` : "";
    for (const [id, svg] of Object.entries(model.images)) {
      const name = `${prefix}${id}.svg`;
      files.set(join(folder, name), svg);
      if (steps) manifest.push(name);
    }
    if (markdown) chunks.push(wiki(doc, model, basename(folder), range));
  }
  if (steps) files.set(join(out, "manifest.json"), JSON.stringify({ version: 1, files: manifest }, null, 2) + "\n");
  if (chunks.length) files.set(out, chunks.join("\n"));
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
