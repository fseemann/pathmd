import { SourceError, type Graph } from "../model";
import type { Page } from "playwright";
import { launch } from "./browser";
import type { DiagramRenderer } from "../ports";
import type { Edges, UseCase } from "../model";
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
  async render({ code, mode, cases }) {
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
      await page.addScriptTag({
        path: import.meta.dir + "/../../node_modules/mermaid/dist/mermaid.min.js",
      });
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
      const images =
        mode === "snapshots" ? await snapshots(page, result.edges, cases) : {};
      const edges = Object.fromEntries(
        Object.entries(result.edges).filter(([id]) => ids.has(id)),
      );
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
// Use the original Chromium DOM so all outputs have identical geometry.
async function snapshots(page: Page, edges: Edges, cases: UseCase[]) {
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