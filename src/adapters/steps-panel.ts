export function mountStepsPanel(main: HTMLElement) {
  const layout = main.querySelector<HTMLElement>(".layout")!;
  const panel = layout.querySelector("aside")!;
  const toggle = document.createElement("button");
  toggle.type = "button";
  toggle.className = "toggle-steps";
  toggle.setAttribute("aria-controls", panel.id);
  function expand(open: boolean) {
    layout.classList.toggle("steps-hidden", !open);
    toggle.setAttribute("aria-expanded", String(open));
    toggle.textContent = open ? "Hide steps" : "Show steps";
    if (open) panel.querySelector<HTMLElement>('[aria-pressed="true"]')?.scrollIntoView({ block: "nearest" });
  }
  toggle.onclick = () => expand(layout.classList.contains("steps-hidden"));
  main.querySelector(".flow-tools")!.append(toggle);
  expand(true);

  const grip = document.createElement("div");
  grip.className = "steps-grip";
  grip.tabIndex = 0;
  grip.title = "Drag to resize steps, double-click to reset";
  grip.setAttribute("role", "separator");
  grip.setAttribute("aria-label", "Resize steps");
  grip.setAttribute("aria-controls", panel.id);
  grip.setAttribute("aria-orientation", "vertical");
  const minimum = 260;
  let preferred = 340;
  function resize(width: number) {
    const max = Math.max(minimum, Math.floor(layout.clientWidth / 2));
    const actual = Math.max(minimum, Math.min(max, Math.round(width)));
    layout.style.setProperty("--steps-width", `${actual}px`);
    grip.setAttribute("aria-valuemin", String(minimum));
    grip.setAttribute("aria-valuemax", String(max));
    grip.setAttribute("aria-valuenow", String(actual));
    grip.setAttribute("aria-valuetext", `${actual} pixels`);
    return actual;
  }
  new ResizeObserver(() => resize(preferred)).observe(layout);
  grip.onpointerdown = event => {
    if (event.button === 0) grip.setPointerCapture(event.pointerId);
  };
  grip.onpointermove = event => {
    if (grip.hasPointerCapture(event.pointerId))
      preferred = resize(layout.getBoundingClientRect().right - event.clientX);
  };
  grip.ondblclick = () => { preferred = resize(340); };
  grip.onkeydown = event => {
    const width = panel.offsetWidth;
    switch (event.key) {
      case "ArrowLeft": preferred = resize(width + 20); break;
      case "ArrowRight": preferred = resize(width - 20); break;
      case "Home": preferred = resize(minimum); break;
      case "End": preferred = resize(layout.clientWidth); break;
      default: return;
    }
    event.preventDefault();
    event.stopPropagation();
  };
  layout.insertBefore(grip, panel);
}
