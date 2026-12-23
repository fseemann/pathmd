import { paint } from "./paint";
import { mountViewport } from "./viewport";
import { modes, themes, controls } from "../presentation";
import type { ViewerModel, UseCase } from "../model";
import type { Selection, Actions } from "../viewer";
export interface ViewerHost {
  read(): ViewerModel;
  configure(model: ViewerModel): {
    tabs: HTMLElement;
    sidebar: HTMLElement;
    slug?: string;
    step: number;
  };
  highlight(selection: Selection): void;
  bind(cases: UseCase[], actions: Actions): void;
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
    mountViewport(document.querySelector<HTMLElement>(".canvas")!, layout);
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
      slug:
        document.documentElement.dataset.previewCase ??
        settings.get("usecase") ??
        undefined,
      step: Number(
        document.documentElement.dataset.previewStep ??
          settings.get("step") ??
          (settings.has("usecase") ? 0 : (opts.step ?? 0)),
      ),
    };
  },
  highlight({ scenario, presentation, step }) {
    const data = document.documentElement.dataset;
    if (data.pathsPreview !== undefined) {
      data.previewCase = scenario?.slug ?? "";
      data.previewStep = String(step + 1);
    }
    const map = document.querySelector<SVGSVGElement>("svg")!;
    paint(map, presentation);
    map.setAttribute("role", "img");
    map.setAttribute("aria-label", presentation.title);
    for (const badge of map.querySelectorAll<SVGElement>("[data-badge]"))
      badge.style.cursor = "pointer";
  },
  bind(cases, { move, select, choose, interaction }) {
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
    for (const h of document.querySelectorAll("h2")) {
      const i = cases.findIndex((c) => c.title === h.textContent);
      if (i < 0) continue;
      const link = document.createElement("button");
      link.textContent = "Show path ↑";
      link.onclick = () => {
        choose(i);
        document.querySelector("section")!.scrollIntoView();
      };
      h.append(link);
    }
  },
};
