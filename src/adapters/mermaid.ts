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
    getConfig(): { secure: string[] };
    getDiagramFromText(code: string): Promise<{
      type: string;
      db: {
        getVertices(): Map<string, unknown>;
        getEdges(): Array<{ id: string; start: string; end: string; isUserDefinedId: boolean }>;
      };
    }>;
  };
  render(id: string, code: string): Promise<{ svg: string }>;
}
export const mermaid: DiagramRenderer = {
  async render({ code, mode, flows, presentation }) {
    const validate = mode === "validate";
    const browser = await launch();

    try {
      const page = await browser.newPage();
      await page.route("**/*", (r) => r.abort());
      await page.addScriptTag(mermaidScript());
      const result = await page.evaluate(
        async ({ code, validate, snapshots }) => {
          const m = (window as Window & { mermaid?: MermaidApi }).mermaid!;
          m.initialize({
            startOnLoad: false,
            securityLevel: "strict",
            // Static exports strip foreignObject. Don't let front matter
            // switch labels back to HTML and silently erase their text.
            htmlLabels: false,
            ...(snapshots && { secure: [...m.mermaidAPI.getConfig().secure, "htmlLabels"] }),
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

          // Prefer the original input so valid labels and node IDs are never
          // rewritten. Accept lowercase classdef declarations as a fallback.
          const graph = await m.mermaidAPI.getDiagramFromText(code).catch(error => {
            const normalized = code.replace(/^([ \t]*)classdef(?=[ \t]+[\w,-]+[ \t]+[\w-]+:)/gm, "$1classDef");
            if (normalized === code) throw error;
            code = normalized;
            return m.mermaidAPI.getDiagramFromText(code);
          });
          // Only Mermaid flowcharts expose the graph API used by Paths.
          const flowchart = graph.type.startsWith("flowchart");
          const nodes = flowchart ? [...graph.db.getVertices().keys()] : [];
          const links = flowchart ? graph.db.getEdges() : [];
          const connections = links.map((e): [string, string] => [e.start, e.end]);
          const edges: Edges = Object.fromEntries(links
            .filter(e => e.isUserDefinedId)
            .map(e => [e.id, [e.start, e.end]]));
          if (validate) return { svg: "", nodes, connections, edges };
          document.body.innerHTML = (await m.render("map", code)).svg;
          const svg = document.querySelector("svg")!;
          if (!flowchart) {
            svg.dataset.mermaidNative = "";
            return { nodes, connections, svg: svg.outerHTML, edges };
          }
          const paths = new Set(Array.from(svg.querySelectorAll<SVGPathElement>(
            "path.flowchart-link"), path => path.dataset.id));
          for (const id of Object.keys(edges)) if (!paths.has(id)) delete edges[id];
          for (const n of svg.querySelectorAll<SVGGElement>("g.node")) {
            n.dataset.node = n.id
              .replace(/^map-flowchart-/, "")
              .replace(/-\d+$/, "");
          }
          return {
            nodes,
            connections,
            svg: svg.outerHTML,
            edges,
          };
        },
        { code, validate, snapshots: mode === "snapshots" },
      );
      const { edges } = result;
      const locations = edgeLocations(code, edges);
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
        edgeCount: result.connections.length,
      };
    } finally {
      await browser.close();
    }
  },
};

// Mermaid silently renames duplicate edge IDs. Scan for source positions only
// for IDs the parser actually identified as named edges, not shape metadata.
function edgeLocations(code: string, edges: Edges) {
  const locations: Graph["locations"] = Object.create(null);
  for (const [index, line] of code.split("\n").entries()) {
    if (line.trimStart().startsWith("%%")) continue;
    for (const match of line.matchAll(/"[^"]*"|\b([\w-]+)@(?=[<ox]?[-.=~])/g)) {
      const id = match[1];
      if (!id || !Object.hasOwn(edges, id)) continue;
      const column = match.index + 1;
      if (locations[id])
        throw new SourceError("P002", `duplicate edge: ${id}`, index + 1, column, true);
      locations[id] = { line: index + 1, column };
    }
  }
  return locations;
}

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
