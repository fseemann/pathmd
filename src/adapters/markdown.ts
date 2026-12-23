import MarkdownIt from "markdown-it";
import type { Markdown, ParsedDocument } from "../ports";
import type { Heading, DiagramBlock, NumberedItem, Reference } from "../model";
// Only the returned render closure retains Markdown-It tokens. Slots identify
// insertion points even when a shared reference ends where a fence starts.
export const markdown: Markdown = {
  parse(source): ParsedDocument {
    const md = new MarkdownIt({ html: false });
    const lines = source.split(/\r?\n/);
    const tokens = md.parse(source, {});
    const headings: Heading[] = [],
      diagrams: DiagramBlock[] = [],
      items: NumberedItem[] = [],
      links: Reference[] = [];
    const anchors = new Set<string>();
    const lists = new Map<number, number>();
    let heading = -1;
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
        if (level === 2) heading = headings.length;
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
      if (t.type === "ordered_list_open") lists.set(t.level + 1, i);
      if (t.type === "ordered_list_close") lists.delete(t.level + 1);
      if (
        t.type === "list_item_open" &&
        t.markup === "." &&
        lists.has(t.level)
      ) {
        const children = tokens[i + 2]?.children ?? [];
        items.push({
          heading,
          list: lists.get(t.level)!,
          line: (t.map?.[0] ?? 0) + 1,
          edge:
            children[0]?.type === "code_inline"
              ? children[0].content
              : undefined,
          text: children
            .slice(1)
            .map((c) => c.content)
            .join("")
            .trim(),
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
      items,
      diagrams,
      links,
      html(options = {}) {
        const renderer = new MarkdownIt({ html: false });
        const rules = renderer.renderer.rules;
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
