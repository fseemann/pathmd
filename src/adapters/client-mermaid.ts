import type { Mermaid } from "mermaid";

declare const mermaid: Mermaid;

export async function renderMermaid(canvas: HTMLElement, code: string) {
  mermaid.initialize({
    startOnLoad: false,
    securityLevel: "strict",
    htmlLabels: false,
    secure: [
      ...(mermaid.mermaidAPI.getConfig().secure ?? []),
      "securityLevel", "htmlLabels", "dompurifyConfig", "startOnLoad",
    ],
    suppressErrorRendering: true,
    theme: "base",
    themeVariables: {
      fontFamily: "Arial, sans-serif",
      fontSize: "16px",
      primaryColor: "#ffffff",
      primaryTextColor: "#172f3b",
      primaryBorderColor: "#9fb2bb",
      lineColor: "#79939f",
    },
    flowchart: { rankSpacing: 74, nodeSpacing: 34, padding: 14, diagramPadding: 16 },
  });
  // Use Mermaid's strict-mode SVG only, never its optional click handlers.
  const result = await mermaid.render("map", code, canvas);
  const template = document.createElement("template");
  template.innerHTML = result.svg;
  const map = template.content.querySelector("svg");
  if (!map) throw Error("Mermaid did not return a diagram");
  map.querySelectorAll("script,foreignObject").forEach(el => el.remove());
  for (const link of map.querySelectorAll("a")) {
    link.removeAttribute("href");
    link.removeAttribute("xlink:href");
  }
  if (map.getAttribute("aria-roledescription")?.startsWith("flowchart")) {
    for (const node of map.querySelectorAll<SVGGElement>("g.node"))
      node.dataset.node = node.id.replace(/^map-flowchart-/, "").replace(/-\d+$/, "");
  } else {
    map.dataset.mermaidNative = "";
  }
  canvas.replaceChildren(map);
}
