import { basename, dirname, join, relative } from "node:path";
import type { Services, SiteWriter, ParsedDocument } from "./ports";
import { compile } from "./model";
import { renderHtml } from "./html";
import { wiki } from "./static";
import { layout } from "./layout";
import { escapeHtml as esc } from "./escape";
const url = (path: string) => path.split("/").map(encodeURIComponent).join("/");
interface WikiRequest {
  root: string;
  output: string;
  format: "html" | "widgets" | "github-markdown";
  check: boolean;
}
interface WikiPage {
  doc: ParsedDocument;
  path: string;
  pageTitle: string;
}
export async function buildWiki(
  { root, output, format, check }: WikiRequest,
  { documents, markdown, diagrams, viewer, navigation }: Services,
) {
  root = documents.canonicalRoot(root);
  const paths = new Set(documents.list(root));
  const pages = new Map<string, WikiPage>();
  for (const path of paths)
    if (/\.md$/i.test(path)) {
      const doc = markdown.parse(await documents.read(join(root, path)));
      pages.set(path, {
        doc,
        path,
        pageTitle:
          doc.headings.find((h) => h.level === 1)?.title ||
          basename(path, ".md"),
      });
    }
  if (!pages.size) throw Error("No Markdown pages");
  const home =
    ["index.md", "Home.md", "README.md"].find((f) => pages.has(f)) ??
    pages.keys().next().value!;
  const htmlPath = (key: string) =>
    key === home ? "index.html" : key.replace(/\.md$/i, ".html");
  const entries = [...pages.values()].map(
    ({ path, pageTitle: title, doc: { source } }) => ({
      path: htmlPath(path),
      title,
      text: source.replace(/\s+/g, " ").toLowerCase(),
    }),
  );
  const referencedAssets = new Set<string>();
  let count = 0;
  async function generate(site?: SiteWriter) {
    for (const { doc, path, pageTitle } of pages.values()) {
      try {
        const { source } = doc;
        const lines = source.split(/\r?\n/);
        const blocks = doc.diagrams.map((diagram) => ({
          at: diagram.start,
          diagram,
          slot: diagram.slot,
          shared: false,
        }));
        const links = new Map<number, string>();
        for (const [index, link] of doc.links.entries()) {
          const { href } = link;
          if (/^(?:[a-z][a-z\d+.-]*:|\/)/i.test(href)) continue;
          const raw = href.split(/[?#]/)[0];
          const target = raw
            ? join(dirname(path), decodeURIComponent(raw))
            : path;
          const other = pages.get(target)?.doc;
          if (!paths.has(target)) throw Error("Broken link: " + href);
          if (!other) referencedAssets.add(target);
          const hash = href.split("#")[1];
          if (
            hash &&
            other &&
            !other.headings.some((h) => h.anchor === decodeURIComponent(hash))
          )
            throw Error("Missing heading: " + href);
          if (link.architecture) {
            if (other?.diagrams.length !== 1)
              throw Error("Architecture link requires one diagram: " + href);
            blocks.push({
              at: link.after,
              diagram: other.diagrams[0],
              slot: link.slot,
              shared: true,
            });
          }
          if (raw) {
            const destination = other ? htmlPath(target) : target;
            links.set(
              index,
              url(relative(dirname(htmlPath(path)), destination)) +
                href.slice(raw.length),
            );
          }
        }
        // A shared insertion can sit exactly at the next fence's start.
        blocks.sort(
          (a, b) => a.at - b.at || Number(b.shared) - Number(a.shared),
        );
        const embeds = new Map<number, string>();
        const chunks: string[] = [
          lines.slice(0, blocks[0]?.at ?? lines.length).join("\n"),
        ];
        for (const [i, block] of blocks.entries()) {
          const end = blocks[i + 1]?.at ?? lines.length;
          const body = lines.slice(block.at, end).join("\n");
          const fragment = block.shared
            ? "```mermaid\n" + block.diagram.code + "```\n\n" + body
            : body;
          const parsed = markdown.parse(fragment);
          const model = await compile(
            parsed,
            diagrams,
            !site
              ? "validate"
              : format === "github-markdown"
                ? "snapshots"
                : "interactive",
            "fragment",
          );
          count++;
          if (!site) continue;
          const stem = path.replace(/\.md$/i, "") + (i ? `-${i + 1}` : "");
          if (format === "github-markdown") {
            const folder = stem + "-assets";
            for (const [key, svg] of Object.entries(model.images))
              await site.write(join(folder, key + ".svg"), svg);
            chunks.push(wiki(parsed, model, basename(folder)));
            continue;
          }
          const widget =
            stem + (format === "widgets" ? ".html" : ".widget.html");
          await site.write(
            widget,
            await renderHtml(parsed, model, viewer, true),
          );
          const rel = url(relative(dirname(htmlPath(path)), widget));
          embeds.set(
            block.slot,
            `<div class="chart"><a target="_blank" rel="noopener" href="${esc(rel)}">Open diagram ↗</a><iframe title="${esc(pageTitle)} diagram ${i + 1}" src="${esc(rel)}" height="${model.cases.length ? Math.max(560, 200 + Math.max(...model.cases.map((c) => c.steps.length)) * 82) : 400}"></iframe></div>`,
          );
        }
        if (!site || format === "widgets") continue;
        if (format === "github-markdown") {
          await site.write(path, blocks.length ? chunks.join("\n\n") : source);
          continue;
        }
        const body = doc.html({ links, embeds, anchors: true });
        await site.write(
          htmlPath(path),
          layout(entries, htmlPath(path), pageTitle, body, navigation.script()),
        );
      } catch (err) {
        throw Error(`${path}: ${(err as Error).message}`);
      }
    }
    if (site) {
      if (format !== "widgets")
        for (const path of paths)
          if (
            referencedAssets.has(path) ||
            /\.(png|jpe?g|gif|webp|svg|pdf|txt|avif|ico|mp4|webm|csv)$/i.test(
              path,
            )
          )
            await site.copy(path);
    }
  }
  if (check) await generate();
  else await documents.publish(root, output, generate);
  return { pages: pages.size, count };
}
