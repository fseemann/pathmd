import { SourceError, type Graph, type Edges } from "../model";
import type { Page } from "playwright";
import { launch } from "./browser";
import type { DiagramRenderer } from "../ports";
import { plans, type Presentation } from "../presentation";
import { paint } from "./paint";
import { frame } from "./frame";
declare const PATHS_MERMAID: string;
let embeddedScript: string | undefined;
function mermaidScript() {
  if (typeof PATHS_MERMAID === "undefined")
    return { path: import.meta.dir + "/../../node_modules/mermaid/dist/mermaid.min.js" };
  embeddedScript ??= new TextDecoder().decode(
    Bun.gunzipSync(Buffer.from(PATHS_MERMAID, "base64")),
  );
  return { content: embeddedScript };
}
interface MermaidApi {
  initialize(options: object): void;
  mermaidAPI: {
    getDiagramFromText(code: string): Promise<{
      db: {
        getVertices(): Map<string, unknown>;
        getEdges(): Array<{ id: string; start: string; end: string }>;
      };
    }>;
  };
  render(id: string, code: string): Promise<{ svg: string }>;
}
export const mermaid: DiagramRenderer = {
  async render({ code, mode, flows, presentation }) {
    const ids = new Set<string>();
    const locations: Graph["locations"] = Object.create(null);
    for (const [index, line] of code.split("\n").entries()) {
      if (line.trimStart().startsWith("%%")) continue;
      for (const match of line.matchAll(/\b([\w-]+)@(?=[-.=~])/g)) {
        const id = match[1];
        const column = match.index + 1;
        if (ids.has(id))
          throw new SourceError(
            "P002",
            `duplicate edge: ${id}`,
            index + 1,
            column,
            true,
          );
        locations[id] = { line: index + 1, column };
        ids.add(id);
      }
    }
    const validate = mode === "validate";
    const browser = await launch();

    try {
      const page = await browser.newPage();
      await page.route("**/*", (r) => r.abort());
      await page.addScriptTag(mermaidScript());
      const result = await page.evaluate(
        async ({ code, validate }) => {
          const m = (window as Window & { mermaid?: MermaidApi }).mermaid!;
          m.initialize({
            startOnLoad: false,
            securityLevel: "strict",
            // Static exports strip foreignObject; use native SVG text in every view.
            htmlLabels: false,
            theme: "base",
            themeVariables: {
              fontFamily: "Arial, sans-serif",
              fontSize: "16px",
              primaryColor: "#ffffff",
              primaryTextColor: "#172f3b",
              primaryBorderColor: "#9fb2bb",
              lineColor: "#79939f",
            },
            flowchart: {
              rankSpacing: 74,
              nodeSpacing: 34,
              padding: 14,
              diagramPadding: 16,
            },
          });

          const graph = await m.mermaidAPI.getDiagramFromText(code);
          const nodes = [...graph.db.getVertices().keys()];
          const connections = graph.db
            .getEdges()
            .map((e): [string, string] => [e.start, e.end]);
          if (validate)
            return {
              svg: "",
              nodes,
              connections,
              edges: Object.fromEntries(
                graph.db.getEdges().map((e) => [e.id, [e.start, e.end]]),
              ) as Edges,
            };
          const { svg } = await m.render("map", code);
          document.body.innerHTML = svg;
          const paths = [
            ...document.querySelectorAll<SVGPathElement>("path.flowchart-link"),
          ];
          const edges: Edges = {};
          for (const e of graph.db.getEdges()) {
            const path = paths.find((p) => p.dataset.id === e.id);
            if (!path) continue;
            edges[e.id] = [e.start, e.end];
          }
          for (const n of document.querySelectorAll<SVGGElement>("g.node"))
            n.dataset.node = n.id
              .replace(/^map-flowchart-/, "")
              .replace(/-\d+$/, "");
          return {
            nodes,
            connections,
            svg: document.querySelector("svg")!.outerHTML,
            edges,
          };
        },
        { code, validate },
      );
      const edges = Object.fromEntries(
        Object.entries(result.edges).filter(([id]) => ids.has(id)),
      );
      const images =
        mode === "snapshots"
          ? await snapshots(
              page,
              plans(edges, flows, presentation ?? { all: true }),
            )
          : {};
      return {
        svg: result.svg,
        graph: {
          nodes: result.nodes,
          connections: result.connections,
          locations,
        },
        edges,
        images,
        edgeCount: Object.keys(result.edges).length,
      };
    } finally {
      await browser.close();
    }
  },
};

// Install only trusted adapter code. Document strings cross the browser
// boundary as data, never interpolated into script source.
async function snapshots(page: Page, views: Record<string, Presentation>) {
  await page.addScriptTag({
    content: `globalThis.pathsPaint=(${paint});globalThis.pathsFrame=(${frame});`,
  });
  return page.evaluate((views) => {
    const { pathsPaint, pathsFrame } = window as unknown as {
      pathsPaint: typeof paint;
      pathsFrame: typeof frame;
    };
    const original = document.querySelector("svg")!;
    const images: Record<string, string> = Object.create(null);
    for (const [name, view] of Object.entries(views)) {
      const svg = original.cloneNode(true) as SVGSVGElement;
      svg.querySelectorAll("script,foreignObject").forEach((el) => el.remove());
      document.body.replaceChildren(svg);
      svg.style.maxWidth = "none";
      svg.setAttribute("width", String(svg.viewBox.baseVal.width));
      svg.setAttribute("height", String(svg.viewBox.baseVal.height));
      pathsPaint(svg, view);
      pathsFrame(svg, view);
      images[name] = new XMLSerializer().serializeToString(svg);
    }
    return images;
  }, views);
}
