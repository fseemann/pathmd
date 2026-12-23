import { createRoot } from "react-dom/client";
import { createPortal } from "react-dom";
import { dom, type ViewerHost } from "./dom";
import { startViewer, type Viewer } from "../viewer";
function mount(host: ViewerHost) {
  const model = host.read();
  const { cases } = model;
  const { tabs, sidebar, slug, step: initial } = host.configure(model);
  const root = createRoot(tabs);
  const view: Viewer = {
    render(state, { choose, move, select: set }) {
      host.highlight(state);
      const { index, scenario, step } = state;
      root.render(
        <>
          <button aria-pressed={!scenario} onClick={() => choose(-1)}>
            Overview
          </button>
          {cases.map((c, i) => (
            <button
              key={i}
              aria-pressed={i === index}
              onClick={() => choose(i)}
            >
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
                    Choose a use case to trace its path. Use the arrow keys to
                    step through individual calls.
                  </p>
                )}
                {cases.map((c, i) => (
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
  host.bind(cases, startViewer(model, view, { slug, step: initial }));
}
mount(dom);
