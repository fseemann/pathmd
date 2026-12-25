import MarkdownIt from "markdown-it";
import type { Markdown, ParsedDocument } from "../ports";
import type { Heading, DiagramBlock, FlowBlock, FlowStep, Reference } from "../model";

const marker = /^<!--[ \t]*paths:flow(?:[ \t]+"([^"\n]*?)")?[ \t]*-->[ \t]*$/;

function parser() {
  const md = new MarkdownIt({ html: false });
  // Recognize only our own block, without enabling Markdown's HTML rules.
  md.block.ruler.before("paragraph", "paths_flow", (state, line, _end, silent) => {
    // Let an outdented marker end a list paragraph, but only emit it at top level.
    if (state.level !== 0 && !(silent && state.sCount[line] < state.blkIndent)) return false;
    if (state.sCount[line] >= 4) return false;
    const text = state.src.slice(state.bMarks[line] + state.tShift[line], state.eMarks[line]);
    if (!/^<!--[ \t]*paths:flow\b/.test(text)) return false;
    if (!silent) {
      const token = state.push("paths_flow", "", 0);
      token.map = [line, line + 1];
      token.content = text;
      state.line = line + 1;
    }
    return true;
  }, { alt: ["paragraph", "reference"] });
  return md;
}

type Tokens = ReturnType<ReturnType<typeof parser>["parse"]>;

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
    const tokens = md.parse(source, {});
    const headings: Heading[] = [],
      diagrams: DiagramBlock[] = [],
      flowBlocks: FlowBlock[] = [],
      links: Reference[] = [];
    const anchors = new Set<string>();
    const targets: { token: (typeof tokens)[number]; attr: string }[] = [];
    for (const [i, t] of tokens.entries()) {
      if (t.type === "heading_open") {
        const text = tokens[i + 1].content;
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
      }
      if (t.type === "paths_flow") {
        const [start, end] = t.map!;
        const match = marker.exec(t.content);
        const heading = headings.at(-1);
        flowBlocks.push({
          marker: { start, end },
          column: lines[start].indexOf("<!--") + 1,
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
            attr === "href" &&
            child === t.children![0] &&
            t.content.startsWith("[System architecture]("),
        });
      }
    }
    return {
      source,
      title: tokens.find((t) => t.type === "inline")?.content || "Paths",
      headings,
      flowBlocks,
      diagrams,
      links,
      html(options = {}) {
        const renderer = new MarkdownIt({ html: false });
        const rules = renderer.renderer.rules;
        rules.paths_flow = () => "";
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
