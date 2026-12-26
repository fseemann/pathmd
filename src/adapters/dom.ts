import { paint } from "./paint";
import { mountViewport } from "./viewport";
import { modes, themes, controls, parseToolbar } from "../presentation";
import type { ViewerModel, Flow } from "../model";
import type { Selection, Actions } from "../viewer";
export interface ViewerHost {
  read(): ViewerModel;
  configure(model: ViewerModel): {
    tabs: HTMLElement;
    sidebar: HTMLElement;
    highlight(selection: Selection): void;
    slug?: string;
    step: number;
  };
  bind(flows: Flow[], actions: Actions): void;
}
export const dom: ViewerHost = {
  read: () => JSON.parse(document.getElementById("model")!.textContent!),
  configure(model) {
    const { source } = model;
    const opts = (model.presentation ??= {});
    const settings = new URLSearchParams(location.search);
    const main = document.querySelector("main")!;
    opts.theme =
      themes.find((t) => t === settings.get("theme")) ?? opts.theme ?? "light";
    opts.mode = modes.find((m) => m === settings.get("mode")) ?? opts.mode;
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
    document.body.dataset.theme = opts.theme;
    if (layout === "compact" || settings.get("mode") === "compact")
      main.dataset.mode = "compact";
    if (layout === "none") main.dataset.controls = "false";
    if (!model.flows.length) main.dataset.flows = "false";
    const canvas = document.querySelector<HTMLElement>(".canvas")!;
    const map = canvas.querySelector("svg")!;
    const toolbar = parseToolbar(settings.get("toolbar")) ?? opts.toolbar;
    const viewport = mountViewport(canvas, layout, toolbar);
    const download = document.getElementById("download");
    if (download && source !== undefined)
      download.onclick = () => {
        const a = document.createElement("a");
        a.href = URL.createObjectURL(
          new Blob([source], { type: "text/markdown" }),
        );
        a.download = "architecture.md";
        a.click();
        setTimeout(() => URL.revokeObjectURL(a.href), 1000);
      };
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
