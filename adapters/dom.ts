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
  configure({ source }) {
    const settings = new URLSearchParams(location.search);
    const main = document.querySelector("main")!;
    if (settings.get("theme") === "dark") document.body.dataset.theme = "dark";
    if (settings.get("mode") === "compact") main.dataset.mode = "compact";
    if (settings.get("controls") === "false") main.dataset.controls = "false";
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
        document.documentElement.dataset.previewStep ?? settings.get("step"),
      ),
    };
  },
  highlight({ scenario, ids, nodes, step }) {
    const data = document.documentElement.dataset;
    if (data.pathsPreview !== undefined) {
      data.previewCase = scenario?.slug ?? "";
      data.previewStep = String(step + 1);
    }
    const map = document.querySelector<SVGSVGElement>("svg")!;
    for (const el of map.querySelectorAll<SVGElement>(
      ".node,path.flowchart-link",
    )) {
      const on = el.dataset.node
        ? nodes.has(el.dataset.node)
        : ids.has(el.dataset.id ?? "");
      el.classList.toggle("dim", !!scenario && !on);
      el.classList.toggle("active", on);
    }
  },
  bind(cases, { move, select, choose }) {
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
