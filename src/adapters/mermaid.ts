import { SourceError, type Graph, type Edges } from "../model";
import type { Page } from "playwright";
import { readFileSync } from "node:fs";
import { gunzipSync } from "node:zlib";
import { runInContext } from "node:vm";
import type { DiagramRenderer } from "../ports";
import { plans, type Presentation } from "../presentation";
import { paint } from "./paint";
import { frame } from "./frame";
declare const PATHS_MERMAID: string;
let embeddedScript: string | undefined;
export function mermaidSource(): string {
  return embeddedScript ??= typeof PATHS_MERMAID === "undefined"
    ? readFileSync(new URL(import.meta.resolve("mermaid/dist/mermaid.min.js")), "utf8")
    : gunzipSync(Buffer.from(PATHS_MERMAID, "base64")).toString("utf8");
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
const options = {
  startOnLoad: false,
  securityLevel: "strict",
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
};

async function loadParser() {
  const { JSDOM } = await import("jsdom");
  // No subresource loading or page scripts. Only the bundled library is
  // executed as a script; diagram source is always passed as data.
  const dom = new JSDOM("", { runScripts: "outside-only" });
  runInContext(mermaidSource(), dom.getInternalVMContext());
  const m: MermaidApi = dom.window.mermaid;
  m.initialize(options);
  return m.mermaidAPI;
}

let parser: ReturnType<typeof loadParser> | undefined;
async function parse(code: string) {
  const api = await (parser ??= loadParser());
  const graph = await api.getDiagramFromText(code).catch(error => {
    // Retry only declarations outside quoted labels, preserving valid IDs.
    const normalized = code.replace(/"[^"]*"|^([ \t]*)classdef(?=[ \t]+[\w,-]+[ \t]+[\w-]+:)/gm,
      (match, indent) => indent === undefined ? match : `${indent}classDef`);
    if (normalized === code) throw error;
    code = normalized;
    return api.getDiagramFromText(code);
  });
  const flowchart = graph.type.startsWith("flowchart");
  const nodes = flowchart ? [...graph.db.getVertices().keys()] : [];
  const links = flowchart ? graph.db.getEdges() : [];
  const connections: Graph["connections"] = Array.from(links, e => [e.start, e.end]);
  const edges: Edges = Object.fromEntries(links
    .filter(e => e.isUserDefinedId)
    .map(e => [e.id, [e.start, e.end]]));
  return { code, flowchart, nodes, connections, edges };
}

export const mermaid: DiagramRenderer = {
  async render({ code, mode, flows, presentation }) {
    const parsed = await parse(code).catch(error => {
      // Errors from the jsdom realm aren't instances of the host Error.
      if (error instanceof Error) throw error;
      throw new Error(error?.message ?? String(error));
    });
    const { nodes, connections, edges } = parsed;
    const graph = { nodes, connections, locations: edgeLocations(code, edges) };
    const metadata = { graph, edges, edgeCount: connections.length };
    if (mode !== "snapshots") {
      return { ...metadata, svg: "", images: {}, ...(mode === "interactive" && { code: parsed.code }) };
    }

    const { launch } = await import("./browser");
    const browser = await launch();
    try {
      const page = await browser.newPage();
      await page.route("**/*", (r) => r.abort());
      await page.addScriptTag({ content: mermaidSource() });
      const result = await page.evaluate(
        async ({ code, flowchart, edges, options }) => {
          const m = (window as Window & { mermaid?: MermaidApi }).mermaid!;
          m.initialize({
            ...options,
            // Static exports strip foreignObject. Don't let front matter
            // switch labels back to HTML and silently erase their text.
            secure: [...m.mermaidAPI.getConfig().secure, "htmlLabels"],
          });
          document.body.innerHTML = (await m.render("map", code)).svg;
          const svg = document.querySelector("svg")!;
          if (!flowchart) {
            svg.dataset.mermaidNative = "";
            return { svg: svg.outerHTML, edges };
          }
          const paths = new Set(Array.from(svg.querySelectorAll<SVGPathElement>(
            "path.flowchart-link"), path => path.dataset.id));
          for (const id of Object.keys(edges)) if (!paths.has(id)) delete edges[id];
          for (const n of svg.querySelectorAll<SVGGElement>("g.node")) {
            n.dataset.node = n.id
              .replace(/^map-flowchart-/, "")
              .replace(/-\d+$/, "");
          }
          return { svg: svg.outerHTML, edges };
        },
        { code: parsed.code, flowchart: parsed.flowchart, edges, options },
      );
      const images = await snapshots(page, plans(result.edges, flows, presentation ?? { all: true }));
      return { ...metadata, ...result, images };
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