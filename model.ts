import MarkdownIt from "markdown-it";
import { launch } from "./browser";
import { snapshots } from "./static";
export async function readModel(
  file: string,
  validate = false,
  capture = false,
  fragment?: string,
) {
  let images: Record<string, string> = {};
  const source = fragment ?? (await Bun.file(file).text());
  const md = new MarkdownIt({ html: false });
  const tokens = md.parse(source, {});
  const diagrams = tokens.filter(
    (t) => t.type === "fence" && t.info.trim() === "mermaid",
  );
  if (diagrams.length !== 1)
    throw Error("Provide exactly one Mermaid flowchart");
  const cases: {
    slug: string;
    title: string;
    steps: { id: string; text: string }[];
  }[] = [];
  let title = "",
    current: (typeof cases)[number] | undefined;
  const lists = new Map<number, { hasEdge: boolean; missingLine?: number }>();
  for (const [i, t] of tokens.entries()) {
    if (t.type === "ordered_list_open")
      lists.set(t.level + 1, { hasEdge: false });
    if (t.type === "ordered_list_close") lists.delete(t.level + 1);
    if (t.type === "heading_open" && t.tag === "h2") {
      title = tokens[i + 1].content;
      current = undefined;
    }
    if (t.type !== "list_item_open" || !title || t.markup !== ".") continue;
    const list = lists.get(t.level)!;
    const inline = tokens[i + 2];
    const first = inline?.children?.[0];
    if (first?.type === "code_inline") list.hasEdge = true;
    else list.missingLine ??= (t.map?.[0] ?? 0) + 1;
    if (list.hasEdge && list.missingLine)
      throw Error(`${title}: missing edge ID at line ${list.missingLine}`);
    if (first?.type !== "code_inline") continue;
    if (!current) {
      const slug = title
        .toLowerCase()
        .replace(/[^a-z0-9]+/g, "-")
        .replace(/^-|-$/g, "");
      if (!slug || slug === "overview" || cases.some((c) => c.slug === slug))
        throw Error(`invalid or duplicate use case: ${title}`);
      current = { slug, title, steps: [] };
      cases.push(current);
    }
    current.steps.push({
      id: first.content,
      text: inline
        .children!.slice(1)
        .map((x) => x.content)
        .join("")
        .trim(),
    });
  }
  if (!cases.length && fragment === undefined)
    throw Error(
      "Expected ## heading and numbered steps starting with `edgeId`",
    );
  const ids = new Set<string>();
  for (const line of diagrams[0].content.split("\n")) {
    if (line.trimStart().startsWith("%%")) continue;
    for (const [, id] of line.matchAll(/\b([\w-]+)@(?=[-.=~])/g)) {
      if (ids.has(id)) throw Error(`duplicate edge: ${id}`);
      ids.add(id);
    }
  }
  const browser = await launch();
  let result;
  try {
    const page = await browser.newPage();
    await page.route("**/*", (r) => r.abort());
    await page.addScriptTag({
      path: import.meta.dir + "/node_modules/mermaid/dist/mermaid.min.js",
    });
    result = await page.evaluate(
      async ({ code, validate }) => {
        const m = (window as any).mermaid;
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
        if (validate)
          return {
            svg: "",
            edges: Object.fromEntries(
              graph.db.getEdges().map((e: any) => [e.id, [e.start, e.end]]),
            ) as Record<string, string[]>,
          };
        const { svg } = await m.render("map", code);
        document.body.innerHTML = svg;
        const paths = [
          ...document.querySelectorAll<SVGPathElement>("path.flowchart-link"),
        ];
        const edges: Record<string, string[]> = {};
        for (const e of graph.db.getEdges()) {
          const path = paths.find((p) => p.dataset.id === e.id);
          if (!path) continue;
          edges[e.id] = [e.start, e.end];
        }
        for (const n of document.querySelectorAll<SVGGElement>("g.node"))
          n.dataset.node = n.id
            .replace(/^map-flowchart-/, "")
            .replace(/-\d+$/, "");
        return { svg: document.querySelector("svg")!.outerHTML, edges };
      },
      { code: diagrams[0].content, validate },
    );
    if (capture) images = await snapshots(page, result.edges, cases);
  } finally {
    await browser.close();
  }
  for (const c of cases)
    for (const step of c.steps)
      if (!ids.has(step.id) || !Object.hasOwn(result.edges, step.id))
        throw Error(`${c.title}: unknown edge ${step.id}`);
  return { cases, result, md, tokens, source, diagrams, images };
}
