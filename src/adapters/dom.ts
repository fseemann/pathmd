import type { PresentationOptions } from "../presentation";
import { renderMermaid } from "./client-mermaid";
import { paint } from "./paint";
import { mountViewport } from "./viewport";
import { mountStepsPanel } from "./steps-panel";
import { modes, themes, controls, flowSelectors, parseFlowThreshold, parseToolbar } from "../presentation";
import type { ViewerModel, Flow } from "../model";
import type { Selection, Actions } from "../viewer";
type BrowserModel = ViewerModel & { code?: string };
export interface ViewerHost {
  read(): BrowserModel;
  fail(error: unknown): void;
  configure(model: BrowserModel): Promise<{
    tabs: HTMLElement;
    sidebar: HTMLElement;
    highlight(selection: Selection): void;
    slug?: string;
    step: number;
  }>;
  bind(flows: Flow[], actions: Actions): void;
}
function bindDownload(source?: string) {
  const download = document.getElementById("download");
  if (download && source !== undefined)
    download.onclick = () => {
      const a = document.createElement("a");
      a.href = URL.createObjectURL(new Blob([source], { type: "text/markdown" }));
      a.download = "architecture.md";
      a.click();
      setTimeout(() => URL.revokeObjectURL(a.href), 1000);
    };
}

function applyTheme(theme: PresentationOptions["theme"] = "light") {
  const { body } = document;
  if (typeof theme === "string") {
    body.dataset.theme = theme;
    return;
  }
  body.dataset.theme = theme.name;
  body.dataset.palette = "";
  for (const key of ["background", "surface", "text", "line", "fill", "active"] as const)
    body.style.setProperty(`--paths-${key}`, theme[key]);
}

// Keep Mermaid IDs isolated, but ship the viewer bundle only once per file.
export function mountCollection() {
  const collection = document.getElementById("collection");
  if (!collection) return false;
  const { source, theme } = JSON.parse(collection.textContent!);
  bindDownload(source);
  const settings = new URLSearchParams(location.search);
  applyTheme(themes.find(t => t === settings.get("theme")) ?? theme);
  const script = document.getElementById("viewer")!;
  script.dataset.query = settings.toString();
  const frames: HTMLIFrameElement[] = [];
  let current: HTMLIFrameElement | undefined;
  for (const element of document.querySelectorAll("iframe[data-content],button.show-flow")) {
    if (element instanceof HTMLIFrameElement) {
      current = element;
      frames.push(element);
      element.srcdoc = element.dataset.content + script.outerHTML + "</body></html>";
      delete element.dataset.content;
    } else if (current && element instanceof HTMLButtonElement) {
      const frame = current;
      element.onclick = () => {
        frame.contentWindow?.postMessage({ pathsFlow: element.dataset.flow }, "*");
        frame.scrollIntoView();
      };
    }
  }
  window.addEventListener("message", ({ source, data }) => {
    if (!Number.isFinite(data?.pathsHeight) || data.pathsHeight <= 0) return;
    for (const frame of frames)
      if (frame.contentWindow === source) frame.height = String(data.pathsHeight);
  });
  return true;
}

export const dom: ViewerHost = {
  read: () => JSON.parse(document.getElementById("model")!.textContent!),
  fail(error) {
    const alert = document.createElement("pre");
    alert.className = "diagram-error";
    alert.setAttribute("role", "alert");
    alert.textContent = `Unable to render diagram: ${error instanceof Error ? error.message : String(error)}`;
    document.querySelector(".canvas")!.closest("section")!.replaceChildren(alert);
  },
  async configure(model) {
    const opts = (model.presentation ??= {});
    const settings = new URLSearchParams(document.currentScript?.getAttribute("data-query") ?? location.search);
    const main = document.querySelector("main")!;
    opts.theme =
      themes.find((t) => t === settings.get("theme")) ?? opts.theme ?? "light";
    opts.mode = modes.find((m) => m === settings.get("mode")) ?? opts.mode;
    opts.flowSelector = flowSelectors.find(s => s === settings.get("flowSelector")) ?? opts.flowSelector;
    opts.flowSelectorThreshold = parseFlowThreshold(settings.get("flowSelectorThreshold")) ?? opts.flowSelectorThreshold;
    if (settings.has("numbers"))
      opts.numbers = ["true", "1"].includes(settings.get("numbers")!);
    const style = settings.get("controls");
    const layout =
      style === "false"
        ? "none"
        : (controls.find((c) => c === style) ??
          (settings.get("mode") === "compact"
            ? "compact"
            : (opts.controls ?? "full")));
    applyTheme(opts.theme);
    if (layout === "compact" || settings.get("mode") === "compact")
      main.dataset.mode = "compact";
    if (layout === "none") main.dataset.controls = "false";
    if (!model.flows.length) main.dataset.flows = "false";
    const canvas = document.querySelector<HTMLElement>(".canvas")!;
    if (window === window.top && main.querySelector("section[data-widget]"))
      main.classList.add("standalone");
    bindDownload(model.source);
    if (model.code !== undefined) await renderMermaid(canvas, model.code);
    if (model.flows.length && layout !== "none") mountStepsPanel(main);
    const map = canvas.querySelector("svg")!;
    const toolbar = parseToolbar(settings.get("toolbar")) ?? opts.toolbar;
    const viewport = mountViewport(canvas, layout, toolbar);
    return {
      tabs: document.getElementById("tabs")!,
      sidebar: document.querySelector("aside")!,
      highlight({ flow, presentation, step }) {
        const data = document.documentElement.dataset;
        if (data.pathsPreview !== undefined) {
          data.previewFlow = flow?.slug ?? "";
          data.previewStep = String(step + 1);
        }
        paint(map, presentation);
        map.setAttribute("role", "img");
        map.setAttribute("aria-label", presentation.title);
        for (const badge of map.querySelectorAll<SVGElement>("[data-badge]"))
          badge.style.cursor = "pointer";
        const call = flow?.steps[step];
        viewport?.show(
          presentation.fallback === "hidden",
          call && model.edges[call.id]?.[1],
        );
      },
      slug:
        document.documentElement.dataset.previewFlow ??
        settings.get("flow") ??
        undefined,
      step: Number(
        document.documentElement.dataset.previewStep ??
          settings.get("step") ??
          (settings.has("flow") ? 0 : (opts.step ?? 0)),
      ),
    };
  },
  bind(flows, { move, select, choose, interaction }) {
    document
      .querySelector(".canvas svg")!
      .addEventListener("click", (event) => {
        const target = (event.target as Element).closest<SVGElement>(
          "[data-badge],path.flowchart-link",
        );
        const id = target?.dataset.badge ?? target?.dataset.id;
        if (id) interaction(id);
      });
    const key = (e: KeyboardEvent) => {
      if (e.key === "ArrowRight") move(1);
      if (e.key === "ArrowLeft") move(-1);
      if (e.key === "Escape") select(-1);
    };
    window.addEventListener("keydown", key);
    if (location.href === "about:srcdoc")
      window.addEventListener("message", ({ source, data }) => {
        if (source !== parent) return;
        const index = flows.findIndex(f => f.slug === data?.pathsFlow);
        if (index >= 0) choose(index);
      });
    for (const link of document.querySelectorAll<HTMLButtonElement>("button.show-flow")) {
      const i = flows.findIndex((flow) => flow.slug === link.dataset.flow);
      if (i < 0) continue;
      link.onclick = () => {
        choose(i);
        document.querySelector("section")!.scrollIntoView();
      };
    }
  },
};
