export function mountViewport(
  canvas: HTMLElement,
  controls: "full" | "compact" | "none",
): void {
  const svg = canvas.querySelector("svg");
  if (!svg) return;

  let scale = 1;
  let x = 0;
  let y = 0;
  const render = () => {
    svg.style.transform = `translate(${x}px, ${y}px) scale(${scale})`;
  };
  function fit() {
    scale = 1;
    x = y = 0;
    render();
  }
  function pan(dx: number, dy: number) {
    x += dx;
    y += dy;
    render();
  }
  function zoom(factor: number, dx = -x, dy = -y) {
    const next = Math.max(0.5, Math.min(8, scale * factor));
    const shift = 1 - next / scale;
    scale = next;
    pan(dx * shift, dy * shift);
  }

  const pointers = new Map<number, PointerEvent>();
  let dragged = false;
  canvas.addEventListener(
    "click",
    (event) => {
      if (
        dragged &&
        event.detail > 0 &&
        !(event.target as Element).closest(".viewport-tools")
      ) {
        event.preventDefault();
        event.stopPropagation();
      }
    },
    true,
  );
  canvas.addEventListener("pointerdown", (event) => {
    if (event.button !== 0 || pointers.size >= 2) return;
    if ((event.target as Element).closest(".viewport-tools, a")) return;
    dragged = pointers.size > 0;
    // Capture on the original shape: capturing on the canvas retargets a
    // stationary click away from the SVG badge or interaction underneath.
    (event.target as Element).setPointerCapture(event.pointerId);
    pointers.set(event.pointerId, event);
    canvas.classList.add("panning");
  });
  canvas.addEventListener("pointermove", (event) => {
    const previous = pointers.get(event.pointerId);
    if (!previous) return;
    if (
      !dragged &&
      Math.hypot(
        event.clientX - previous.clientX,
        event.clientY - previous.clientY,
      ) < 4
    )
      return;
    dragged = true;
    pointers.set(event.pointerId, event);
    // Each event moves one finger; zoom around the stationary finger.
    const other = [...pointers.values()].find((point) => point !== event);
    if (!other) {
      pan(event.clientX - previous.clientX, event.clientY - previous.clientY);
      return;
    }
    const distance = (point: PointerEvent) =>
      Math.hypot(point.clientX - other.clientX, point.clientY - other.clientY);
    const before = distance(previous);
    if (!before) return;
    const box = svg.getBoundingClientRect();
    zoom(
      distance(event) / before,
      other.clientX - box.left - box.width / 2,
      other.clientY - box.top - box.height / 2,
    );
  });
  function release(event: PointerEvent) {
    pointers.delete(event.pointerId);
    if (!pointers.size) canvas.classList.remove("panning");
  }
  canvas.addEventListener("pointerup", release);
  canvas.addEventListener("pointercancel", release);
  canvas.addEventListener("lostpointercapture", release);

  canvas.tabIndex = 0;
  canvas.setAttribute("role", "group");
  canvas.setAttribute(
    "aria-label",
    "Diagram. Use plus and minus to zoom, arrows to pan, 0 to fit.",
  );
  canvas.addEventListener("keydown", (event) => {
    if (event.ctrlKey || event.metaKey || event.altKey) return;
    switch (event.key) {
      case "+":
      case "=":
        zoom(1.25);
        break;
      case "-":
        zoom(0.8);
        break;
      case "0":
      case "Home":
        fit();
        break;
      case "ArrowLeft":
        pan(32, 0);
        break;
      case "ArrowRight":
        pan(-32, 0);
        break;
      case "ArrowUp":
        pan(0, 32);
        break;
      case "ArrowDown":
        pan(0, -32);
        break;
      default:
        return;
    }
    event.preventDefault();
    event.stopPropagation();
  });

  if (controls === "none") return;
  const toolbar = document.createElement("div");
  toolbar.className = "viewport-tools";
  toolbar.setAttribute("role", "toolbar");
  toolbar.setAttribute("aria-label", "Diagram view");
  function button(text: string, label: string, action: () => void) {
    const button = document.createElement("button");
    button.type = "button";
    button.title = label;
    button.setAttribute("aria-label", label);
    button.textContent = text;
    button.onclick = action;
    toolbar.append(button);
    return button;
  }
  const buttons = [
    button("−", "Zoom out", () => zoom(0.8)),
    button("Fit", "Fit diagram", fit),
    button("+", "Zoom in", () => zoom(1.25)),
  ];
  for (const button of buttons) {
    button.tabIndex = button === buttons[0] ? 0 : -1;
    button.onfocus = () => {
      for (const item of buttons) item.tabIndex = item === button ? 0 : -1;
    };
  }
  toolbar.onkeydown = (event) => {
    const index = buttons.indexOf(event.target as HTMLButtonElement);
    if (event.key !== "ArrowLeft" && event.key !== "ArrowRight") return;
    const delta = event.key === "ArrowLeft" ? -1 : 1;
    buttons[(index + delta + buttons.length) % buttons.length]!.focus();
    event.preventDefault();
    event.stopPropagation();
  };
  canvas.append(toolbar);
}
