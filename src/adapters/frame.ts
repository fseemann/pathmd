import type { Presentation } from "../presentation";

// Serialized into Chromium; keep all runtime helpers inside this function.
export function frame(svg: SVGSVGElement, p: Presentation): void {
  const { theme } = p;
  const element = <K extends keyof SVGElementTagNameMap>(tag: K, text = "") => {
    const el = document.createElementNS("http://www.w3.org/2000/svg", tag);
    el.textContent = text;
    return el;
  };
  const overview = p.fallback === "default";
  const title = overview && svg.querySelector(":scope > title")?.textContent;
  const description = overview && svg.querySelector(":scope > desc")?.textContent;
  svg
    .querySelectorAll(":scope > title, :scope > desc")
    .forEach((el) => el.remove());
  svg.prepend(element("title", title || p.title), element("desc", description || p.description));
  svg.removeAttribute("aria-labelledby");
  svg.removeAttribute("aria-describedby");
  svg.removeAttribute("aria-label");
  svg.setAttribute("role", "img");
  const native = svg.hasAttribute("data-mermaid-native");
  if (!native) svg.style.backgroundColor = theme.background;
  svg.style.maxWidth = "none";
  const box = svg.viewBox.baseVal;
  if (p.preset !== "diagram") {
    // Extend the viewport around the existing graph, without translating it.
    const width = Math.max(box.width, 480);
    const left = box.x - (width - box.width) / 2;
    const x = left + 24;
    const measure = document.createElement("canvas").getContext("2d")!;
    const label = (
      value: string,
      x: number,
      y: number,
      size: number,
      bold: boolean,
      color = native ? "#172f3b" : theme.text,
    ) => {
      const text = element("text", value);
      text.setAttribute("x", String(x));
      text.setAttribute("y", String(y));
      text.style.font = `${bold ? 700 : 400} ${size}px Arial, sans-serif`;
      text.style.fill = color;
      svg.append(text);
      return text;
    };
    const wrap = (
      value: string,
      limit: number,
      size: number,
      bold: boolean,
    ) => {
      measure.font = `${bold ? 700 : 400} ${size}px Arial, sans-serif`;
      const lines: string[] = [];
      let line = "";
      for (const word of value.split(/\s+/)) {
        if (!word) continue;
        const candidate = line ? `${line} ${word}` : word;
        if (measure.measureText(candidate).width <= limit) {
          line = candidate;
          continue;
        }
        if (line) lines.push(line);
        if (measure.measureText(word).width <= limit) {
          line = word;
          continue;
        }
        // Split unbroken identifiers without cutting a composed character.
        line = "";
        for (const { segment } of new Intl.Segmenter().segment(word)) {
          if (line && measure.measureText(line + segment).width > limit) {
            lines.push(line);
            line = "";
          }
          line += segment;
        }
      }
      if (line) lines.push(line);
      return lines;
    };
    const title = wrap(p.title, width - 48, 22, true);
    const prose =
      p.preset === "documented"
        ? wrap(p.description, width - 48, 16, false)
        : [];
    const top = box.y - 32 - title.length * 30 - prose.length * 24;
    title.forEach((line, i) => label(line, x, top + 36 + i * 30, 22, true));
    prose.forEach((line, i) =>
      label(line, x, box.y - 22 - (prose.length - 1 - i) * 24, 16, false),
    );
    let bottom = box.y + box.height;
    if (p.preset === "documented") {
      for (const step of p.legend) {
        if (step.state === "hidden") continue;
        const active = step.state === "active";
        const color = active
          ? theme.active
          : step.state === "completed"
            ? theme.completed
            : theme.text;
        const lines = wrap(step.text || step.id, width - 96, 16, active);
        const y = bottom + 32;
        const number = label(String(step.number), x + 36, y, 16, true, color);
        number.style.textAnchor = "end";
        if (step.state === "dimmed") number.style.opacity = String(theme.dim);
        lines.forEach((line, i) => {
          const text = label(line, x + 48, y + i * 24, 16, active, color);
          if (step.state === "dimmed") text.style.opacity = String(theme.dim);
        });
        bottom = y + (lines.length - 1) * 24 + 12;
      }
      bottom += 16;
    }
    svg.setAttribute("viewBox", `${left} ${top} ${width} ${bottom - top}`);
  }
  svg.setAttribute("width", String(box.width));
  svg.setAttribute("height", String(box.height));
}
