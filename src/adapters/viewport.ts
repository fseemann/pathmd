import { toolbarItems, type ToolbarSelection } from "../presentation";

export function mountViewport(
  canvas: HTMLElement,
  controls: "full" | "compact" | "none",
  selection: ToolbarSelection = toolbarItems,
) {
  const svg = canvas.querySelector("svg");
  if (!svg) return;

  let scale = 1;
  let maxScale = 8;
  let x = 0;
  let y = 0;
  const render = () => {
    svg.style.transform = `translate(${x}px, ${y}px) scale(${scale})`;
  };
  let isolated = false;
  let destination: string | undefined;
  const visible = (item: ToolbarSelection[number]) =>
    controls !== "none" && selection.includes(item);
  const nodes = visible("find")
    ? Array.from(svg.querySelectorAll<SVGGElement>("g.node[data-node]"))
    : [];
  const picker = nodes.length ? document.createElement("select") : undefined;
  const choices = nodes.map((node) => {
    const id = node.dataset.node!;
    const label = node.querySelector("text")?.textContent?.trim() || id;
    return { node, option: new Option(label, id) };
  }).sort((a, b) => a.option.text.localeCompare(b.option.text));
  function fit() {
    if (picker) picker.value = "";
    destination = undefined;
    maxScale = 8;
    if (isolated && frame()) return;
    scale = 1;
    x = y = 0;
    render();
  }
  // Screen bounds include nested Mermaid transforms and viewBox letterboxing.
  // Measure relative to the transformed center to cancel the previous camera.
  const frame = (target?: string) => {
    const root = svg.getBoundingClientRect();
    if (!root.width || !root.height) return false;
    const items = svg.querySelectorAll<SVGGraphicsElement>(
      picker?.value
        ? `g.node[data-node="${CSS.escape(picker.value)}"]`
        : ':is(g.node, path.flowchart-link, g.edgeLabel)[data-state="active"], g[data-badge]',
    );
    const boxes = Array.from(items, (el) => el.getBoundingClientRect()).filter(
      (b) => b.width || b.height,
    );
    if (!boxes.length) return false;
    const left = Math.min(...boxes.map((b) => b.left));
    const right = Math.max(...boxes.map((b) => b.right));
    const top = Math.min(...boxes.map((b) => b.top));
    const bottom = Math.max(...boxes.map((b) => b.bottom));
    let cx = (left + right) / 2;
    let cy = (top + bottom) / 2;
    // Path rectangles exclude strokes and marker tips. Reserve 10 SVG units.
    const margin = 10 * svg.getScreenCTM()!.a;
    let factor = Math.min(
      root.width / scale / (right - left + 2 * margin),
      root.height / scale / (bottom - top + 2 * margin),
    );
    if (target) {
      const node = svg.querySelector<SVGGElement>(
        `g.node[data-node="${CSS.escape(target)}"]`,
      );
      const text = node?.querySelector("text");
      if (node && text) {
        const size =
          parseFloat(getComputedStyle(text).fontSize) * text.getScreenCTM()!.a;
        if (size > 0) {
          if (factor * size < 15) {
            // A long call cannot fit legibly: land on its receiving node.
            const box = node.getBoundingClientRect();
            cx = box.left + box.width / 2;
            cy = box.top + box.height / 2;
          }
          factor = Math.max(15 / size, Math.min(20 / size, factor));
        }
      }
    }
    x = (root.left + root.width / 2 - cx) * factor;
    y = (root.top + root.height / 2 - cy) * factor;
    scale *= factor;
    // Keep zoom-in usable even when automatic detail exceeds the map limit.
    maxScale = Math.max(8, scale * 2);
    render();
    return true;
  };
  const viewport = {
    show(isolate: boolean, target?: string) {
      if (picker) {
        picker.replaceChildren(new Option("Find node", ""));
        for (const { node, option } of choices) {
          if (node.dataset.state !== "hidden") picker.add(option);
        }
        picker.value = "";
      }
      isolated = isolate;
      destination = target;
      if (!target || !frame(target)) fit();
    },
  };
  new ResizeObserver(() => {
    if (picker?.value) frame(picker.value);
    else if (isolated || destination) viewport.show(isolated, destination);
  }).observe(svg);
  function pan(dx: number, dy: number) {
    x += dx;
    y += dy;
    render();
  }
  function zoom(factor: number, dx = -x, dy = -y) {
    const next = Math.max(0.5, Math.min(maxScale, scale * factor));
    const shift = 1 - next / scale;
    scale = next;
    pan(dx * shift, dy * shift);
  }

  canvas.addEventListener("wheel", (event) => {
    if (!event.deltaY || event.ctrlKey || event.metaKey || event.altKey || event.shiftKey ||
        !canvas.matches(":focus-within") || (event.target as Element).closest(".viewport-tools")) return;
    event.preventDefault();
    const box = svg.getBoundingClientRect();
    const unit = event.deltaMode === WheelEvent.DOM_DELTA_LINE ? 16
      : event.deltaMode === WheelEvent.DOM_DELTA_PAGE ? canvas.clientHeight : 1;
    const delta = Math.max(-300, Math.min(300, event.deltaY * unit));
    zoom(Math.exp(-delta / 500), event.clientX - box.left - box.width / 2,
      event.clientY - box.top - box.height / 2);
  }, { passive: false });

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
    canvas.focus({ preventScroll: true });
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
    "Diagram. Use the wheel or plus and minus to zoom, arrows to pan, 0 to fit.",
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

  const showZoom = visible("zoom"), showFit = visible("fit");
  if (!picker && !showZoom && !showFit) return viewport;
  const toolbar = document.createElement("div");
  toolbar.className = "viewport-tools";
  toolbar.setAttribute("role", "toolbar");
  toolbar.setAttribute("aria-label", "Diagram view");
  if (picker) {
    picker.setAttribute("aria-label", "Find node");
    picker.onkeydown = (event) => event.stopPropagation();
    picker.onchange = () => {
      if (picker.value) frame(picker.value);
      else fit();
    };
    toolbar.append(picker);
  }
  const buttons: HTMLButtonElement[] = [];
  function button(text: string, label: string, action: () => void) {
    const button = document.createElement("button");
    button.type = "button";
    button.title = label;
    button.setAttribute("aria-label", label);
    button.textContent = text;
    button.onclick = action;
    toolbar.append(button);
    buttons.push(button);
  }
  if (showZoom) button("−", "Zoom out", () => zoom(0.8));
  if (showFit) button("Fit", "Fit diagram", fit);
  if (showZoom) button("+", "Zoom in", () => zoom(1.25));
  for (const button of buttons) {
    button.tabIndex = button === buttons[0] ? 0 : -1;
    button.onfocus = () => {
      for (const item of buttons) item.tabIndex = item === button ? 0 : -1;
    };
  }
  toolbar.onkeydown = (event) => {
    const index = buttons.indexOf(event.target as HTMLButtonElement);
    if (index < 0 || (event.key !== "ArrowLeft" && event.key !== "ArrowRight")) return;
    const delta = event.key === "ArrowLeft" ? -1 : 1;
    buttons[(index + delta + buttons.length) % buttons.length]!.focus();
    event.preventDefault();
    event.stopPropagation();
  };
  canvas.append(toolbar);
  return viewport;
}
