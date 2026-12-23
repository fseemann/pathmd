import { useState, useEffect } from "react";
import { createRoot } from "react-dom/client";
import { createPortal } from "react-dom";
const {
  source,
  usecase,
  cases,
  edges,
}: {
  source: string;
  usecase?: string;
  cases: {
    slug: string;
    title: string;
    steps: { id: string; text: string }[];
  }[];
  edges: Record<string, string[]>;
} = JSON.parse(document.getElementById("model")!.textContent!);
const map = document.querySelector<SVGSVGElement>("svg")!;
const settings = new URLSearchParams(location.search);
const main = document.querySelector("main")!;
if (settings.get("theme") === "dark") document.body.dataset.theme = "dark";
if (settings.get("mode") === "compact") main.dataset.mode = "compact";
if (settings.get("controls") === "false") main.dataset.controls = "false";
const download = document.getElementById("download");
if (download)
  download.onclick = () => {
    const a = document.createElement("a");
    a.href = URL.createObjectURL(new Blob([source], { type: "text/markdown" }));
    a.download = "architecture.md";
    a.click();
    setTimeout(() => URL.revokeObjectURL(a.href), 1000);
  };
function App() {
  const query = new URLSearchParams(location.search);
  const initial = cases.findIndex(
    (c) => c.slug === (query.get("usecase") ?? usecase ?? cases[0]?.slug),
  );
  const n = Number(query.get("step"));
  const [index, select] = useState(initial),
    [step, set] = useState(
      Number.isInteger(n) && n > 0 && n <= cases[initial]?.steps.length
        ? n - 1
        : -1,
    );
  const scenario = cases[index];
  function choose(i: number, n = -1) {
    select(i);
    set(n);
  }
  function move(delta: number) {
    if (scenario)
      set(Math.max(-1, Math.min(scenario.steps.length - 1, step + delta)));
  }
  useEffect(() => {
    const ids = new Set(
      (step < 0 ? scenario?.steps : [scenario.steps[step]])?.map((s) => s.id),
    );
    const nodes = new Set([...ids].flatMap((id) => edges[id]));
    for (const el of map.querySelectorAll<SVGElement>(
      ".node,path.flowchart-link",
    )) {
      const on = el.dataset.node
        ? nodes.has(el.dataset.node)
        : ids.has(el.dataset.id ?? "");
      el.classList.toggle("dim", !!scenario && !on);
      el.classList.toggle("active", on);
    }
    const key = (e: KeyboardEvent) => {
      if (e.key === "ArrowRight") move(1);
      if (e.key === "ArrowLeft") move(-1);
      if (e.key === "Escape") set(-1);
    };
    window.addEventListener("keydown", key);
    return () => window.removeEventListener("keydown", key);
  }, [index, step]);
  useEffect(() => {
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
  }, []);
  return (
    <>
      <button aria-pressed={!scenario} onClick={() => choose(-1)}>
        Overview
      </button>
      {cases.map((c, i) => (
        <button key={i} aria-pressed={i === index} onClick={() => choose(i)}>
          {c.title}
        </button>
      ))}
      {createPortal(
        scenario ? (
          <>
            <div className="bar">
              <strong aria-live="polite">
                {step < 0
                  ? "Entire path"
                  : `Step ${step + 1} of ${scenario.steps.length}`}
              </strong>
              <button
                aria-label="Previous step"
                disabled={step < 0}
                onClick={() => move(-1)}
              >
                ←
              </button>
              <button
                aria-label="Next step"
                disabled={step === scenario.steps.length - 1}
                onClick={() => move(1)}
              >
                →
              </button>
            </div>
            {scenario.steps.map((s, i) => (
              <button
                key={i}
                className="row"
                data-edge={s.id}
                aria-pressed={i === step}
                onClick={() => set(i === step ? -1 : i)}
              >
                <span>{i + 1}</span>
                <div>
                  <code>{s.id}</code>
                  {s.text}
                </div>
              </button>
            ))}
            <button className="reset" onClick={() => set(-1)}>
              {step < 0
                ? "Select a step to isolate its call"
                : "↺ Show entire path"}
            </button>
          </>
        ) : (
          <>
            <strong>All interactions</strong>
            {cases.length > 0 && (
              <p>
                Choose a use case to trace its path. Use the arrow keys to step
                through individual calls.
              </p>
            )}
            {cases.map((c, i) => (
              <button key={i} className="row" onClick={() => choose(i)}>
                {c.title} · {c.steps.length} steps →
              </button>
            ))}
          </>
        ),
        document.querySelector("aside")!,
      )}{" "}
    </>
  );
}
createRoot(document.getElementById("tabs")!).render(<App />);
