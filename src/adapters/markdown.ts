import MarkdownIt from "markdown-it";
import { prose } from "./prose";
import { parseDiagramOptions } from "../config";
import type { Markdown, ParsedDocument } from "../ports";
import { SourceError, type Heading, type DiagramBlock, type FlowBlock, type FlowStep, type Reference } from "../model";

const marker = /^<!--[ \t]*(?:pathmd|paths):flow(?:[ \t]+"([^"\n]*?)")?[ \t]*-->[ \t]*$/;

function parser() {
  const md = new MarkdownIt({ html: false }).use(prose);
  // Recognize only our own blocks, without enabling Markdown's HTML rules.
  md.block.ruler.before("paragraph", "paths_marker", (state, line, _end, silent) => {
    // Let an outdented marker end a list paragraph, but only emit it at top level.
    if (state.level !== 0 && !(silent && state.sCount[line] < state.blkIndent)) return false;
    if (state.sCount[line] >= 4) return false;
    const text = state.src.slice(state.bMarks[line] + state.tShift[line], state.eMarks[line]);
    const match = /^<!--[ \t]*(pathmd|paths):(flow|diagram)\b/.exec(text);
    if (!match) return false;
    if (!silent) {
      const token = state.push(`paths_${match[2]}`, "", 0);
      token.meta = { canonical: match[1] === "pathmd" };
      token.map = [line, line + 1];
      token.content = text;
      state.line = line + 1;
    }
    return true;
  }, { alt: ["paragraph", "reference"] });
  return md;
}

type Tokens = ReturnType<ReturnType<typeof parser>["parse"]>;

// Adjacent aliases mark one target. Keep the canonical content and consume
// the whole group; same-prefix duplicates stay unchanged.
function preferCanonicalMarkers(tokens: Tokens, lines: string[]): Tokens {
  const result: Tokens = [];
  for (let i = 0; i < tokens.length; i++) {
    const first = tokens[i];
    if (first.type !== "paths_flow" && first.type !== "paths_diagram") {
      result.push(first);
      continue;
    }
    let end = i + 1;
    while (tokens[end]?.type === first.type &&
      lines.slice(tokens[end - 1].map![1], tokens[end].map![0]).every(line => !line.trim())) end++;
    const run = tokens.slice(i, end);
    const canonical = run.filter(token => token.meta?.canonical);
    if (canonical.length === 1 && run.length > 1) {
      const token = canonical[0];
      token.meta = { sourceLine: token.map![0] };
      token.map = [first.map![0], run.at(-1)!.map![1]];
      result.push(token);
    } else result.push(...run);
    i = end - 1;
  }
  return result;
}

function inlineTitle(token?: Tokens[number]) {
  if (!token?.children?.some(child => child.type === "paths_open")) return token?.content ?? "";
  return token.children.map(child => child.type === "softbreak" ? " " : child.content).join("");
}

function applyDiagramMarkers(markers: Tokens, targets: Map<number, DiagramBlock | Reference>, lines: string[]) {
  const errors: SourceError[] = [];
  let previousTargetLine = -1;
  for (const [i, token] of markers.entries()) {
    const [start, end] = token.map!;
    const sourceLine = typeof token.meta?.sourceLine === "number" ? token.meta.sourceLine : start;
    const column = lines[sourceLine].indexOf("<!--") + 1;
    const report = (message: string) => errors.push(new SourceError("P009", message, sourceLine + 1, column));
    // Markdown can consume nonblank lines (e.g. link definitions) without emitting tokens.
    let next = end;
    while (next < lines.length && !lines[next].trim()) next++;
    const duplicate = previousTargetLine === start;
    previousTargetLine = next;
    if (duplicate) {
      report("Duplicate diagram marker; use one marker per diagram");
      continue;
    }
    const match = /^(<!--[ \t]*(?:pathmd|paths):diagram[ \t]+)(\S.*?)-->[ \t]*$/.exec(token.content);
    if (!match || match[2].includes("-->")) {
      report("Malformed diagram marker; expected <!-- pathmd:diagram key=value -->");
      continue;
    }
    try {
      const options = parseDiagramOptions(match[2].trimEnd(), sourceLine + 1, column + match[1].length);
      const target = targets.get(next);
      if (target) target.presentation = options;
      else if (markers[i + 1]?.map?.[0] !== next)
        report("Expected a Mermaid fence or System architecture reference immediately after the diagram marker");
    } catch (error) {
      if (!(error instanceof SourceError)) throw error;
      errors.push(error);
    }
  }
  return errors;
}

function flowList(tokens: Tokens, index: number, after: number, lines: string[]) {
  const list = tokens[index];
  if (!list || list.level !== 0 || (list.type !== "ordered_list_open" && list.type !== "bullet_list_open")) return;
  const [start, last] = list.map!;
  if (lines.slice(after, start).some((line) => line.trim())) return;
  let end = last;
  while (end > start && !lines[end - 1].trim()) end--;
  const steps: FlowStep[] = [];
  for (let i = index + 1; tokens[i].level > list.level; i++) {
    const item = tokens[i];
    if (item.type !== "list_item_open" || item.level !== list.level + 1) continue;
    const paragraph = tokens[i + 1];
    const children = paragraph.type === "paragraph_open" ? tokens[i + 2].children ?? [] : [];
    const itemLine = item.map![0];
    const row = paragraph.type === "paragraph_open" ? paragraph.map![0] : itemLine;
    const prefix = lines[row].match(row === itemLine ? /^\s*(?:\d+[.)]|[-*+])[ \t]*/ : /^\s*/)?.[0].length ?? 0;
    const code = children[0]?.type === "code_inline" ? children[0] : undefined;
    const padding = code && !code.content.startsWith(" ") && lines[row][prefix + code.markup.length] === " " ? 1 : 0;
    steps.push({
      line: row + 1,
      column: prefix + (code?.markup.length ?? 0) + padding + 1,
      edge: code?.content,
      text: children.slice(1).map((c) => c.type === "softbreak" ? " " : c.content).join("").trim(),
    });
  }
  return { start, end, steps };
}

// Only the returned render closure retains Markdown-It tokens. Slots identify
// insertion points even when a shared reference ends where a fence starts.
export const markdown: Markdown = {
  parse(source): ParsedDocument {
    const md = parser();
    const lines = source.split(/\r?\n/);
    const tokens = preferCanonicalMarkers(md.parse(source, {}), lines);
    const headings: Heading[] = [],
      diagrams: DiagramBlock[] = [],
      flowBlocks: FlowBlock[] = [],
      links: Reference[] = [];
    const anchors = new Set<string>();
    const diagramMarkers: Tokens = [];
    const diagramTargets = new Map<number, DiagramBlock | Reference>();
    const targets: { token: (typeof tokens)[number]; attr: string }[] = [];
    for (const [i, t] of tokens.entries()) {
      if (t.type === "paths_diagram") diagramMarkers.push(t);
      if (t.type === "heading_open") {
        const text = inlineTitle(tokens[i + 1]);
        const stem = text
          .toLowerCase()
          .replace(/[^\p{L}\p{N}\s_-]/gu, "")
          .trim()
          .replace(/\s+/g, "-");
        let id = stem;
        let n = 1;
        while (anchors.has(id)) id = stem + "-" + n++;
        anchors.add(id);
        const [start, end] = t.map!;
        const level = Number(t.tag.slice(1));
        const intro =
          tokens[i + 3]?.type === "paragraph_open" ? tokens[i + 4] : undefined;
        const description = intro?.children
          ?.map((c) => (c.type === "softbreak" ? " " : c.content))
          .join("")
          .trim();
        headings.push({
          start,
          end,
          title: text,
          level,
          anchor: id,
          description,
        });
      }
      if (t.type === "fence" && t.info.trim() === "mermaid") {
        const [start, end] = t.map!;
        diagrams.push({ slot: i, code: t.content, start, end });
        if (t.level === 0) diagramTargets.set(start, diagrams.at(-1)!);
      }
      if (t.type === "paths_flow") {
        const [start, end] = t.map!;
        const match = marker.exec(t.content);
        const heading = headings.at(-1);
        const sourceLine = typeof t.meta?.sourceLine === "number" ? t.meta.sourceLine : start;
        flowBlocks.push({
          marker: { start, end },
          line: sourceLine + 1,
          column: lines[sourceLine].indexOf("<!--") + 1,
          title: (match?.[1] ?? heading?.title)?.trim(),
          description: heading?.description,
          malformed: !match,
          list: flowList(tokens, i + 1, end, lines),
        });
      }
      for (const child of t.children ?? []) {
        const attr =
          child.type === "link_open"
            ? "href"
            : child.type === "image"
              ? "src"
              : null;
        if (!attr) continue;
        targets.push({ token: child, attr });
        const href = String(child.attrGet(attr));
        const start = t.map?.[0] ?? 0;
        let line = start;
        for (let j = start; j < (t.map?.[1] ?? start + 1); j++)
          if (lines[j]?.includes(href)) {
            line = j;
            break;
          }
        links.push({
          line: line + 1,
          column: Math.max(1, (lines[line] ?? "").indexOf(href) + 1),
          href,
          slot: i + 1,
          after: t.map?.[1] ?? 0,
          architecture:
            tokens[i + 1]?.type === "paragraph_close" &&
            attr === "href" &&
            child === t.children![0] &&
            t.content.startsWith("[System architecture]("),
        });
        const link = links.at(-1)!;
        if (link.architecture && tokens[i - 1]?.type === "paragraph_open" && tokens[i - 1].level === 0)
          diagramTargets.set(start, link);
      }
    }
    return {
      source,
      title: inlineTitle(tokens.find((t) => t.type === "inline")) || "pathmd",
      headings,
      flowBlocks,
      diagrams,
      diagramErrors: applyDiagramMarkers(diagramMarkers, diagramTargets, lines),
      links,
      html(options = {}) {
        const renderer = new MarkdownIt({ html: false });
        const rules = renderer.renderer.rules;
        rules.paths_flow = rules.paths_diagram = () => "";
        rules.ordered_list_open = rules.bullet_list_open = (ts, i, o, _e, r) => {
          const slug = ts[i].level === 0 ? options.flowLinks?.get(ts[i].map![0]) : undefined;
          return (slug ? `<button class="show-flow" data-flow="${slug}">Show flow ↑</button>\n` : "") + r.renderToken(ts, i, o);
        };
        const fence = rules.fence!;
        rules.fence = (ts, i, o, e, r) =>
          options.embeds?.get(i) ?? fence(ts, i, o, e, r);
        rules.paragraph_close = (ts, i, o, e, r) =>
          r.renderToken(ts, i, o) + (options.embeds?.get(i) ?? "");
        // Rewrites belong to this render, not the parsed source.
        const restore: Array<() => void> = [];
        try {
          for (const [index, url] of options.links ?? []) {
            const { token, attr } = targets[index];
            token.attrSet(attr, url);
            restore.push(() => token.attrSet(attr, links[index].href));
          }
          if (options.anchors) {
            let n = 0;
            for (const token of tokens)
              if (token.type === "heading_open") {
                const before = token.attrs;
                token.attrs = [...(before ?? [])];
                token.attrSet("id", headings[n++].anchor);
                restore.push(() => {
                  token.attrs = before;
                });
              }
          }
          return renderer.renderer.render(tokens, renderer.options, {});
        } finally {
          for (const undo of restore) undo();
        }
      },
    };
  },
};

export const trustedPreview = {
  html: (source: string) => new MarkdownIt({ html: true }).render(source),
};
