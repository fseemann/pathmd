import type { DiagramModel, DocumentModel } from "./model";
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
  { source, headings, diagrams }: DocumentModel,
  { cases }: DiagramModel,
  folder: string,
) {
  const lines = source.split(/\r?\n/);
  const { start, end } = diagrams[0];
  const image = (slug: string) =>
    `![${slug}](${encodeURIComponent(folder).replaceAll("(", "%28").replaceAll(")", "%29")}/${slug}.svg)`;
  lines[start] = image("overview");
  lines.fill("", start + 1, end);
  const inserts = new Map<number, string>();
  for (const [i, heading] of headings.entries()) {
    if (heading.level !== 2) continue;
    const c = cases.find((c) => c.title === heading.title);
    if (!c) continue;
    const stop =
      headings.slice(i + 1).find((h) => h.level <= 2)?.start ?? lines.length;
    const { start: a, end: b } = heading;
    lines[a] =
      `<details>\n<summary>${escapeHtml(c.title)}</summary>\n\n${image(c.slug)}\n`;
    lines.fill("", a + 1, b);
    inserts.set(stop, "\n</details>\n");
  }
  lines.push("");
  return lines
    .flatMap((line, i) => (inserts.has(i) ? [inserts.get(i), line] : [line]))
    .join("\n");
}
