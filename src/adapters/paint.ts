import type { Presentation } from "../presentation";

// Also serialized into the renderer's Chromium page. Keep all helpers local.
export function paint(svg: SVGSVGElement, p: Presentation): void {
  if (svg.hasAttribute("data-mermaid-native")) {
    // Native diagrams retain Mermaid's light foreground palette in every view.
    svg.style.backgroundColor ||= "#ffffff";
    return;
  }
  const { theme } = p;
  const create = <K extends keyof SVGElementTagNameMap>(tag: K) =>
    svg.ownerDocument.createElementNS("http://www.w3.org/2000/svg", tag);
  // Start each selection from Mermaid's styles, including classDef/linkStyle.
  for (const el of svg.querySelectorAll<SVGElement>("[data-paths-style]")) {
    el.style.cssText = el.dataset.pathsStyle!;
    delete el.dataset.pathsStyle;
  }
  const color = (el: SVGElement, property: string, value: string) => {
    if (el.isConnected) el.dataset.pathsStyle ??= el.style.cssText;
    el.style.setProperty(property, value, "important");
  };
  svg.style.backgroundColor = theme.background;
  svg
    .querySelectorAll("[data-paint-defs],g[data-badge]")
    .forEach((el) => el.remove());
  if (theme.name !== "light") {
    // Let nested tspans inherit the label's classDef color.
    for (const text of svg.querySelectorAll<SVGElement>("text"))
      if (!text.style.fill) color(text, "fill", theme.text);
    for (const rect of svg.querySelectorAll<SVGElement>(".cluster rect,.edgeLabel rect")) {
      if (!rect.style.fill) color(rect, "fill", theme.surface);
      if (rect.closest(".cluster") && !rect.style.stroke) color(rect, "stroke", theme.line);
    }
  }

  // Decide before the first paint, including classDefs not assigned to a node.
  // Legacy state classes are aliases only when Mermaid doesn't own them.
  svg.dataset.pathsStateClasses ??= svg.querySelector(".active,.completed,.dim") ||
    [...svg.querySelectorAll("style")].some(style => /\.(active|completed|dim)(?![\w-])/.test(style.textContent ?? ""))
    ? "off" : "on";
  function state(el: SVGElement, states: Presentation["edges"], id: string) {
    const value = Object.hasOwn(states, id) ? states[id] : p.fallback;
    el.dataset.state = value;
    if (svg.dataset.pathsStateClasses === "on") {
      el.classList.toggle("active", value === "active");
      el.classList.toggle("completed", value === "completed");
      el.classList.toggle("dim", value === "dimmed");
    }
    if (value === "dimmed") color(el, "opacity", String(theme.dim));
    if (value === "hidden") color(el, "display", "none");
    return value === "active"
      ? theme.active
      : value === "completed"
        ? theme.completed
        : theme.line;
  }

  const nodes = svg.querySelectorAll<SVGGElement>("g.node[data-node]");
  for (const node of nodes) {
    const stroke = state(node, p.nodes, node.dataset.node!);
    const active = node.dataset.state === "active";
    if (!active && node.dataset.state !== "completed" && theme.name === "light") continue;
    for (const shape of node.querySelectorAll<SVGElement>(
      "rect, path, circle, ellipse, polygon, polyline, line",
    )) {
      if (shape.closest(".label,defs,clipPath,mask")) continue;
      // Compound shapes have open strokes, solid symbols and transparent
      // overlays. Only tint the default surface, never every path in a node.
      // Mermaid uses CSS for simple shapes and explicit base-theme attributes
      // for compound ones. Leave fill="none" and stroke="none" intact.
      const border = shape.getAttribute("stroke");
      const fill = shape.getAttribute("fill");
      if (!shape.style.stroke && (!border || border === "#9fb2bb")) {
        color(shape, "stroke", stroke);
        if (active && !shape.style.strokeWidth) color(shape, "stroke-width", "2px");
      }
      if (!shape.style.fill && (fill === "#ffffff" || (!fill && shape.matches(".label-container, .label-container > circle"))))
        color(shape, "fill", active ? theme.fill : theme.surface);
    }
  }

  // Mermaid shares marker geometry. Clone once per color and source, not per edge.
  const defs = create("defs");
  defs.dataset.paintDefs = "";
  svg.append(defs);
  const markers = new Map<string, string>();
  const root = svg.getRootNode() as Document | ShadowRoot;
  let serial = 0;
  const paths = new Map<string, SVGPathElement>();
  for (const path of svg.querySelectorAll<SVGPathElement>(
    "path.flowchart-link[data-id]",
  )) {
    const id = path.dataset.id!;
    paths.set(id, path);
    let stroke = state(path, p.edges, id);
    const focused = path.dataset.state === "active" || path.dataset.state === "completed";
    if (!focused && theme.name === "light") {
      for (const attr of ["marker-start", "marker-end"]) {
        const original = path.getAttribute(`data-${attr}`);
        if (original) path.setAttribute(attr, original);
      }
      continue;
    }
    if (!focused && path.style.stroke) stroke = path.style.stroke;
    color(path, "stroke", stroke);
    if (path.dataset.state === "active" && !path.style.strokeWidth &&
        !path.classList.contains("edge-thickness-thick"))
      color(path, "stroke-width", "3px");
    for (const attr of ["marker-start", "marker-end"]) {
      const original =
        path.getAttribute(`data-${attr}`) ?? path.getAttribute(attr);
      const source = original?.match(/^url\(['"]?#([^'"()]+)['"]?\)$/)?.[1];
      if (!original || !source) continue;
      const key = `${source}:${stroke}`;
      let ref = markers.get(key);
      if (!ref) {
        const marker = svg.getElementById(source);
        if (!marker || marker.localName !== "marker") continue;
        const clone = marker.cloneNode(true) as SVGMarkerElement;
        do {
          clone.id = `paths-arrow-${serial++}`;
        } while (root.getElementById(clone.id));
        for (const shape of clone.querySelectorAll<SVGElement>(
          "path,circle,polygon",
        )) {
          color(shape, "fill", stroke);
          color(shape, "stroke", stroke);
        }
        defs.append(clone);
        ref = `url(#${clone.id})`;
        markers.set(key, ref);
      }
      path.setAttribute(`data-${attr}`, original);
      path.setAttribute(attr, ref);
    }
  }

  // Mermaid puts the edge ID on a child of the detached label group.
  for (const label of svg.querySelectorAll<SVGGElement>("g.edgeLabel")) {
    const id = label.querySelector("g.label[data-id]")?.getAttribute("data-id");
    if (id) state(label, p.edges, id);
  }

  if (!p.badges.length) return;
  // Cancel the root viewport transform, retaining nested Mermaid group transforms.
  const inverse = DOMMatrix.fromMatrix(svg.getCTM()!).inverse();
  const matrix = (el: SVGGraphicsElement) => inverse.multiply(el.getCTM()!);
  const occupied: DOMRect[] = [];
  for (const el of svg.querySelectorAll<SVGGraphicsElement>(
    "g.node[data-node],g.edgeLabel",
  )) {
    if (el.dataset.state === "hidden") continue;
    const b = el.getBBox();
    if (!b.width || !b.height) continue;
    const m = matrix(el);
    const corners = [b.x, b.x + b.width].flatMap((x) =>
      [b.y, b.y + b.height].map((y) => m.transformPoint({ x, y })),
    );
    const xs = corners.map((pt) => pt.x),
      ys = corners.map((pt) => pt.y);
    const x = Math.min(...xs),
      y = Math.min(...ys);
    occupied.push(new DOMRect(x, y, Math.max(...xs) - x, Math.max(...ys) - y));
  }

  const box = svg.viewBox.baseVal;
  for (const { id, numbers, description } of p.badges) {
    const path = paths.get(id);
    if (!path || path.dataset.state === "hidden" || !path.getAttribute("d"))
      continue;
    const group = create("g"),
      title = create("title"),
      rect = create("rect"),
      text = create("text");
    group.dataset.badge = id;
    title.textContent = description;
    text.textContent = numbers.join(", ");
    text.style.font = "bold 13px Arial, sans-serif";
    text.setAttribute("text-anchor", "middle");
    text.setAttribute("dy", ".35em");
    color(text, "fill", theme.badgeText);
    color(
      rect,
      "fill",
      path.dataset.state === "completed" ? theme.completed : theme.active,
    );
    color(rect, "stroke", theme.background);
    group.append(title, rect, text);
    svg.append(group);
    const measured = Math.ceil(text.getComputedTextLength());
    const w = Math.min(box.width - 4, Math.max(22, measured + 12)),
      h = 22;
    if (measured > w - 12) {
      text.setAttribute("textLength", String(w - 12));
      text.setAttribute("lengthAdjust", "spacingAndGlyphs");
    }
    rect.setAttribute("x", String(-w / 2));
    rect.setAttribute("y", String(-h / 2));
    rect.setAttribute("width", String(w));
    rect.setAttribute("height", String(h));
    rect.setAttribute("rx", String(h / 2));

    // Prefer the edge itself, then nearby lanes. Retain the least overlap
    // when even an offset badge cannot fit in a dense diagram.
    const m = matrix(path),
      length = path.getTotalLength();
    const points = [0.5, 0.35, 0.65, 0.2, 0.8, 0.1, 0.9].map((t) =>
      m.transformPoint(path.getPointAtLength(length * t)),
    );
    let best = new DOMRect(),
      cost = Infinity;
    search: for (const [dx, dy] of [
      [0, 0],
      [0, -26],
      [0, 26],
      [-w - 4, 0],
      [w + 4, 0],
    ]) {
      for (const pt of points) {
        const x = Math.max(
          box.x + 2,
          Math.min(box.x + box.width - w - 2, pt.x + dx - w / 2),
        );
        const y = Math.max(
          box.y + 2,
          Math.min(box.y + box.height - h - 2, pt.y + dy - h / 2),
        );
        let overlap = 0;
        for (const b of occupied) {
          overlap +=
            Math.max(
              0,
              Math.min(x + w, b.right + 3) - Math.max(x, b.left - 3),
            ) *
            Math.max(0, Math.min(y + h, b.bottom + 3) - Math.max(y, b.top - 3));
        }
        if (overlap < cost) {
          best = new DOMRect(x, y, w, h);
          cost = overlap;
          if (!cost) break search;
        }
      }
    }
    occupied.push(best);
    group.setAttribute(
      "transform",
      `translate(${best.x + w / 2} ${best.y + h / 2})`,
    );
  }
}
