import type { Page } from "playwright";
import type { readModel } from "./model";
import { join, dirname, basename, resolve } from "node:path";
import { statSync } from "node:fs";

type Model = Awaited<ReturnType<typeof readModel>>;
// Use the original Chromium DOM so all outputs have identical geometry.
export async function snapshots(
  page: Page,
  edges: Record<string, string[]>,
  cases: { slug: string; steps: { id: string }[] }[],
) {
  return page.evaluate(
    ({ cases, edges }) => {
      const images: Record<string, string> = {};
      for (const c of [{ slug: "overview", steps: [] }, ...cases]) {
        const svg = document
          .querySelector("svg")!
          .cloneNode(true) as SVGSVGElement;
        svg
          .querySelectorAll("script,foreignObject")
          .forEach((el) => el.remove());
        svg.style.backgroundColor = "#fff";
        svg.style.maxWidth = "none";
        svg.setAttribute("width", String(svg.viewBox.baseVal.width));
        svg.setAttribute("height", String(svg.viewBox.baseVal.height));
        const ids = new Set(c.steps.map((s) => s.id));
        const nodes = new Set([...ids].flatMap((id) => edges[id]));
        for (const el of svg.querySelectorAll<SVGElement>(
          "path.flowchart-link,.node",
        )) {
          if (!ids.size) continue;
          if (
            el.dataset.node
              ? nodes.has(el.dataset.node)
              : ids.has(el.dataset.id!)
          ) {
            const shape =
              el.querySelector<SVGElement>(".label-container,rect") ?? el;
            shape.style.setProperty("stroke", "#00816a", "important");
            shape.style.setProperty(
              "stroke-width",
              el.dataset.node ? "2px" : "3px",
              "important",
            );
            if (el.dataset.node)
              shape.style.setProperty("fill", "#ddf7eb", "important");
          } else el.style.opacity = "0.28";
        }
        images[c.slug] = new XMLSerializer().serializeToString(svg);
      }
      return images;
    },
    { cases, edges },
  );
}

export async function exportStatic(
  model: Model,
  file: string,
  out: string,
  format: string,
  all: boolean,
  slug = "overview",
) {
  const images = model.images;
  const files = new Map<string, string>();
  if (format === "svg" && !all) files.set(out, images[slug]);
  else {
    const folder =
      format === "svg"
        ? out
        : join(dirname(out), basename(out, ".md") + "-assets");
    for (const [id, svg] of Object.entries(images))
      files.set(join(folder, id + ".svg"), svg);
    if (format === "github-markdown")
      files.set(out, wiki(model, basename(folder)));
  }
  const src = statSync(file);
  for (const name of files.keys()) {
    const dst = statSync(name, { throwIfNoEntry: false });
    if (
      resolve(file) === resolve(name) ||
      (dst && src.ino === dst.ino && src.dev === dst.dev)
    )
      throw Error("Refusing to overwrite input");
  }
  for (const [name, body] of files) {
    await Bun.write(name, body);
    console.log(name);
  }
}
export function wiki({ source, tokens, cases, diagrams, md }: Model, folder: string) {
  const lines = source.split(/\r?\n/);
  const [start, end] = diagrams[0].map!;
  const image = (slug: string) =>
    `![${slug}](${encodeURIComponent(folder).replaceAll("(", "%28").replaceAll(")", "%29")}/${slug}.svg)`;
  lines[start] = image("overview");
  lines.fill("", start + 1, end);
  const inserts = new Map<number, string>();
  for (const [i, t] of tokens.entries()) {
    if (t.type !== "heading_open" || t.tag !== "h2") continue;
    const c = cases.find((c) => c.title === tokens[i + 1].content);
    if (!c) continue;
    const stop =
      tokens
        .slice(i + 1)
        .find((x) => x.type === "heading_open" && ["h1", "h2"].includes(x.tag))
        ?.map?.[0] ?? lines.length;
    const [a, b] = t.map!;
    lines[a] =
      `<details>\n<summary>${md.utils.escapeHtml(c.title)}</summary>\n\n${image(c.slug)}\n`;
    lines.fill("", a + 1, b);
    inserts.set(stop, "\n</details>\n");
  }
  lines.push("");
  return lines
    .flatMap((line, i) => (inserts.has(i) ? [inserts.get(i), line] : [line]))
    .join("\n");
}