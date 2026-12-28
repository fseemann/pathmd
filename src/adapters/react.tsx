import { createRoot } from "react-dom/client";
import { createPortal } from "react-dom";
import { dom, mountCollection, type ViewerHost } from "./dom";
import { startViewer, type Viewer } from "../viewer";
import { useLayoutEffect, useRef, type ReactNode } from "react";

function Steps({ step, children }: { step: number; children: ReactNode }) {
  const list = useRef<HTMLDivElement>(null);
  useLayoutEffect(() => {
    const box = list.current!;
    const row = box.children[step];
    if (!row) {
      box.scrollTop = 0;
      return;
    }
    row.scrollIntoView({ block: "nearest" });
  }, [step]);
  return (
    <div className="steps" ref={list}>
      {children}
    </div>
  );
}

function mount(host: ViewerHost) {
  const model = host.read();
  const { flows } = model;
  const { tabs, sidebar, highlight, slug, step: initial } = host.configure(model);
  const root = createRoot(tabs);
  const view: Viewer = {
    render(state, { choose, move, select: set }) {
      highlight(state);
      if (!flows.length) return;
      const { index, flow, step } = state;
      root.render(
        <>
          <button aria-pressed={!flow} onClick={() => choose(-1)}>
            Overview
          </button>
          {flows.map((c, i) => (
            <button
              key={i}
              aria-pressed={i === index}
              onClick={() => choose(i)}
            >
              {c.title}
            </button>
          ))}
          {createPortal(
            flow ? (
              <>
                <div className="bar">
                  <strong aria-live="polite">
                    {step < 0
                      ? "Entire path"
                      : `Step ${step + 1} of ${flow.steps.length}`}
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
                    disabled={step === flow.steps.length - 1}
                    onClick={() => move(1)}
                  >
                    →
                  </button>
                </div>
                <Steps key={index} step={step}>
                  {flow.steps.map((s, i) => (
                    <button
                      key={i}
                      className="row"
                      data-edge={s.id}
                      data-state={state.presentation.legend[i].state}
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
                </Steps>
                <button className="reset" onClick={() => set(-1)}>
                  {step < 0
                    ? "Select a step to focus its call"
                    : "↺ Show entire path"}
                </button>
              </>
            ) : (
              <>
                <strong>All interactions</strong>
                <p>
                  Choose a flow to trace its path. Use the arrow keys to
                  step through individual calls.
                </p>
                {flows.map((c, i) => (
                  <button key={i} className="row" onClick={() => choose(i)}>
                    {c.title} · {c.steps.length} steps →
                  </button>
                ))}
              </>
            ),
            sidebar,
          )}{" "}
        </>,
      );
    },
  };
  host.bind(flows, startViewer(model, view, { slug, step: initial }));
}
if (!mountCollection()) mount(dom);
