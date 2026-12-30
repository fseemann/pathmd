import { basename, dirname, join, relative } from "node:path";
import { RendererUnavailable, type Services, type SiteWriter, type ParsedDocument } from "./ports";
import { diagramSection, readDiagram, readFlows, SourceError, type Graph } from "./model";
import {
  addDiagram,
  diagramError,
  InvalidWiki,
  lint,
  type Architecture,
} from "./architecture";
import { diagnostic, type Diagnostic } from "./diagnostics";
import { renderHtml } from "./html";
import { resolvePresentation, type PresentationOptions } from "./presentation";
import { ProjectConfigError, projectOptions } from "./config";
import { wiki } from "./static";
import { layout } from "./layout";
import { escapeHtml as esc } from "./escape";
const url = (path: string) => path.split("/").map(encodeURIComponent).join("/");
interface WikiRequest {
  root: string;
  output: string;
  format: "html" | "widgets" | "github-markdown";
  check: boolean;
  single?: boolean;
  presentation?: PresentationOptions;
}
interface WikiPage {
  doc: ParsedDocument;
  path: string;
  pageTitle: string;
}
export async function buildWiki(
  { root, output, format, check, single = false, presentation }: WikiRequest,
  { documents, markdown, diagrams, viewer, navigation }: Services,
) {
  if (single && !check) throw Error("Single-file analysis does not publish");
  const input = root;
  root = single ? dirname(input) : documents.canonicalRoot(input);
  const paths = new Set(single ? [basename(input)] : documents.list(root));
  const architecture: Architecture = {
    documents: [],
    diagrams: [],
    dependencies: [],
  };
  const diagnostics: Diagnostic[] = [];
  let project: PresentationOptions = {};
  try {
    project = await projectOptions(documents, root, single ? undefined : paths);
  } catch (error) {
    if (!(error instanceof ProjectConfigError)) throw error;
    diagnostics.push(diagnostic(error.code, error.file, error.message, error.line, error.column));
  }
  const defaults = resolvePresentation(project, presentation);
  const locations = new Map<string, Graph["locations"]>();
  const pages = new Map<string, WikiPage>();
  for (const path of paths)
    if (single || /\.md$/i.test(path)) {
      const doc = markdown.parse(await documents.read(join(root, path)));
      for (const error of doc.diagramErrors ?? [])
        diagnostics.push(diagnostic(error.code, path, error.message, error.line, error.column));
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
  architecture.documents = [...pages.values()].map(({ path, pageTitle }) => ({
    path,
    title: pageTitle,
    output: htmlPath(path),
  }));
  const referencedAssets = new Set<string>();
  let count = 0;
  async function generate(site?: SiteWriter) {
    for (const { doc, path, pageTitle } of pages.values()) {
      try {
        const { source } = doc;
        const lines = source.split(/\r?\n/);
        const blocks = doc.diagrams.map((diagram) => ({
          at: single && doc.diagrams.length === 1 ? 0 : diagram.start,
          sourcePath: path,
          line: diagram.start + 1,
          diagram,
          presentation: resolvePresentation(defaults, diagram.presentation),
          slot: diagram.slot,
          shared: false,
        }));
        if (single && !blocks.length)
          diagnostics.push(
            diagnostic("P005", path, "Provide at least one Mermaid diagram"),
          );
        const links = new Map<number, string>();
        for (const [index, link] of doc.links.entries()) {
          if (single) continue;
          const { href } = link;
          try {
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
            architecture.dependencies.push({
              from: path,
              to: target,
              kind: link.architecture
                ? "architecture"
                : other
                  ? "page"
                  : "asset",
            });
            if (link.architecture) {
              if (other?.diagrams.length !== 1)
                throw Error("Architecture link requires one diagram: " + href);
              blocks.push({
                at: link.after,
                sourcePath: target,
                line: link.line,
                diagram: other.diagrams[0],
                presentation: resolvePresentation(defaults, other.diagrams[0].presentation, link.presentation),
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
          } catch (e) {
            diagnostics.push(
              diagnostic(
                "P007",
                path,
                (e as Error).message,
                link.line,
                link.column,
              ),
            );
          }
        }
        // A shared insertion can sit exactly at the next fence's start.
        blocks.sort(
          (a, b) => a.at - b.at || Number(b.shared) - Number(a.shared),
        );
        const first = blocks[0]?.at ?? lines.length;
        for (const flow of doc.flowBlocks) {
          if (flow.marker.start >= first) break;
          try {
            readFlows([flow]);
            diagnostics.push(diagnostic("P005", path, "Flow has no preceding diagram or architecture reference", flow.line ?? flow.marker.start + 1, flow.column));
          } catch (error) {
            if (!(error instanceof SourceError)) throw error;
            diagnostics.push(diagnostic(error.code, path, error.message, error.line, error.column));
          }
        }
        const embeds = new Map<number, string>();
        const chunks: string[] = [
          lines.slice(0, first).join("\n"),
        ];
        for (const [i, block] of blocks.entries()) {
          const end = blocks[i + 1]?.at ?? lines.length;
          const parsed = diagramSection(doc, block.diagram, block.at, end);
          const fenceLine = block.diagram.start + 1;
          const origin = {
            path,
            line: block.line,
            sourcePath: block.sourcePath,
            fenceLine,
            definition: `${block.sourcePath}#L${fenceLine}`,
          };
          let model;
          try {
            model = await readDiagram(
              parsed,
              diagrams,
              !site
                ? "validate"
                : format === "github-markdown"
                  ? "snapshots"
                  : "interactive",
              { ...block.presentation, all: true },
            );
          } catch (error) {
            if (error instanceof RendererUnavailable) throw error;
            diagnostics.push(diagramError(error, origin));
            continue;
          }
          addDiagram(architecture, diagnostics, origin, parsed, model);
          if (model.graph)
            locations.set(origin.definition, model.graph.locations);
          count++;
          if (!site) continue;
          const stem = path.replace(/\.md$/i, "") + (i ? `-${i + 1}` : "");
          if (format === "github-markdown") {
            const folder = stem + "-assets";
            for (const [key, svg] of Object.entries(model.images))
              await site.write(join(folder, key + ".svg"), svg);
            chunks.push(wiki(parsed, model, basename(folder), { start: block.at, end }, block.shared));
            continue;
          }
          const widget =
            stem + (format === "widgets" ? ".html" : ".widget.html");
          await site.write(
            widget,
            await renderHtml(parsed, model, viewer, true, undefined, block.presentation),
          );
          const rel = url(relative(dirname(htmlPath(path)), widget));
          embeds.set(
            block.slot,
            `<div class="chart"><a target="_blank" rel="noopener" href="${esc(rel)}">Open diagram ↗</a><iframe name="paths-fit-${i + 1}" title="${esc(pageTitle)} diagram ${i + 1}" src="${esc(rel)}" height="520"></iframe></div>`,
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
          layout(entries, htmlPath(path), pageTitle, body, navigation.script(), defaults.theme),
        );
      } catch (err) {
        if (err instanceof RendererUnavailable) throw err;
        throw Error(`${path}: ${(err as Error).message}`);
      }
    }
    lint(architecture, locations, diagnostics);
    const seen = new Set<string>();
    const unique = diagnostics.filter((d) => {
      const key = JSON.stringify(d);
      if (seen.has(key)) return false;
      seen.add(key);
      return true;
    });
    diagnostics.splice(
      0,
      diagnostics.length,
      ...unique.sort(
        (a, b) =>
          a.path.localeCompare(b.path) ||
          a.line - b.line ||
          a.column - b.column,
      ),
    );
    if (site && diagnostics.some((d) => d.severity === "error"))
      throw new InvalidWiki(diagnostics);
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
  return { pages: pages.size, count, architecture, diagnostics };
}
