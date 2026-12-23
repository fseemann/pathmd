import { parseArgs } from "node:util";
import { basename, dirname, join, relative, resolve } from "node:path";
import {
  existsSync,
  mkdirSync,
  mkdtempSync,
  readdirSync,
  realpathSync,
  renameSync,
  rmSync,
  lstatSync,
} from "node:fs";
import MarkdownIt from "markdown-it";
import { readModel } from "./model";
import { writeHtml } from "./html";
import { wiki } from "./static";
import { layout } from "./layout";
const md = new MarkdownIt({ html: false });
const esc = md.utils.escapeHtml;
const url = (path: string) => path.split("/").map(encodeURIComponent).join("/");
function inventory(root: string, base = ""): string[] {
  return readdirSync(join(root, base), { withFileTypes: true })
    .flatMap((entry) => {
      if (
        entry.name.startsWith(".") ||
        entry.name === "node_modules" ||
        entry.isSymbolicLink()
      )
        return [];
      const path = join(base, entry.name);
      return entry.isDirectory()
        ? inventory(root, path)
        : entry.isFile()
          ? [path]
          : [];
    })
    .sort();
}
function parse(path: string, source: string) {
  const tokens = md.parse(source, {});
  const anchors = new Set<string>();
  let title = "";
  for (const [i, t] of tokens.entries())
    if (t.type === "heading_open") {
      const text = tokens[i + 1].content;
      if (!title && t.tag === "h1") title = text;
      const stem = text
        .toLowerCase()
        .replace(/[^\p{L}\p{N}\s_-]/gu, "")
        .trim()
        .replace(/\s+/g, "-");
      let id = stem;
      let n = 1;
      while (anchors.has(id)) id = stem + "-" + n++;
      anchors.add(id);
      t.attrSet("id", id);
    }
  return {
    path,
    source,
    tokens,
    anchors,
    title: title || basename(path, ".md"),
    diagrams: tokens.filter(
      (t) => t.type === "fence" && t.info.trim() === "mermaid",
    ),
  };
}
export async function build(args: string[]) {
  const check = args[0] === "validate";
  const { values, positionals } = parseArgs({
    args: args.slice(1),
    allowPositionals: true,
    options: {
      format: { type: "string" },
      out: { type: "string", short: "o" },
    },
  });
  if (positionals.length !== 1 || (check && Object.keys(values).length))
    throw Error("Expected one wiki directory");
  const format = values.format ?? "html";
  if (!["html", "widgets", "github-markdown"].includes(format))
    throw Error("Expected html, widgets or github-markdown");
  const root = realpathSync(positionals[0]);
  const paths = inventory(root);
  const pages = new Map<string, ReturnType<typeof parse>>();
  for (const path of paths)
    if (/\.md$/i.test(path))
      pages.set(path, parse(path, await Bun.file(join(root, path)).text()));
  if (!pages.size) throw Error("No Markdown pages");
  const home =
    ["index.md", "Home.md", "README.md"].find((f) => pages.has(f)) ??
    pages.keys().next().value!;
  const htmlPath = (key: string) =>
    key === home ? "index.html" : key.replace(/\.md$/i, ".html");
  const entries = [...pages.values()].map(({ path, title, source }) => ({
    path: htmlPath(path),
    title,
    text: source.replace(/\s+/g, " ").toLowerCase(),
  }));
  const output = resolve(values.out ?? "dist");
  let stage = "";
  if (!check) {
    if (
      output === root ||
      output.startsWith(root + "/") ||
      root.startsWith(output + "/") ||
      output === "/"
    )
      throw Error("Use an output directory separate from the wiki");
    mkdirSync(dirname(output), { recursive: true });
    const target = join(realpathSync(dirname(output)), basename(output));
    if (
      target === root ||
      target.startsWith(root + "/") ||
      root.startsWith(target + "/")
    )
      throw Error("Overlapping directories");
    if (
      existsSync(output) &&
      (lstatSync(output).isSymbolicLink() ||
        (readdirSync(output).length &&
          !existsSync(join(output, ".paths-generated"))))
    )
      throw Error("Refusing to replace unmanaged directory " + output);
    stage = mkdtempSync(join(dirname(output), ".paths-"));
  }
  const used = new Set<string>();
  const referencedAssets = new Set<string>();
  function dest(name: string) {
    if (used.has(name)) throw Error("Output collision: " + name);
    used.add(name);
    return join(stage, name);
  }
  let count = 0;
  try {
    for (const doc of pages.values()) {
      try {
        const { source, path, tokens } = doc;
        const lines = source.split(/\r?\n/);
        const blocks = doc.diagrams.map((t) => ({
          at: t.map![0],
          diagram: t,
          embedToken: t,
          shared: false,
        }));
        for (const [index, t] of tokens.entries())
          for (const child of t.children ?? []) {
            const attr =
              child.type === "link_open"
                ? "href"
                : child.type === "image"
                  ? "src"
                  : "";
            if (!attr) continue;
            const href = String(child.attrGet(attr));
            if (/^(?:[a-z][a-z\d+.-]*:|\/)/i.test(href)) continue;
            const raw = href.split(/[?#]/)[0];
            const target = raw
              ? join(dirname(path), decodeURIComponent(raw))
              : path;
            const other = pages.get(target);
            if (!paths.includes(target)) throw Error("Broken link: " + href);
            if (!other) referencedAssets.add(target);
            const hash = href.split("#")[1];
            if (hash && other && !other.anchors.has(decodeURIComponent(hash)))
              throw Error("Missing heading: " + href);
            if (
              t.content.startsWith("[System architecture](") &&
              child.type === "link_open" &&
              child === t.children![0]
            ) {
              if (other?.diagrams.length !== 1)
                throw Error("Architecture link requires one diagram: " + href);
              blocks.push({
                at: t.map![1],
                diagram: other.diagrams[0],
                embedToken: tokens[index + 1],
                shared: true,
              });
            }
            if (raw) {
              const destination = other ? htmlPath(target) : target;
              child.attrSet(
                attr,
                url(relative(dirname(htmlPath(path)), destination)) +
                  href.slice(raw.length),
              );
            }
          }
        // A shared insertion can sit exactly at the next fence's start.
        blocks.sort(
          (a, b) => a.at - b.at || Number(b.shared) - Number(a.shared),
        );
        const embeds = new Map<(typeof tokens)[number], string>();
        const chunks: string[] = [
          lines.slice(0, blocks[0]?.at ?? lines.length).join("\n"),
        ];
        for (const [i, block] of blocks.entries()) {
          const end = blocks[i + 1]?.at ?? lines.length;
          const body = lines.slice(block.at, end).join("\n");
          const fragment = block.shared
            ? "```mermaid\n" + block.diagram.content + "```\n\n" + body
            : body;
          const model = await readModel(
            join(root, path),
            check,
            format === "github-markdown",
            fragment,
          );
          count++;
          if (check) continue;
          const stem = path.replace(/\.md$/i, "") + (i ? `-${i + 1}` : "");
          if (format === "github-markdown") {
            const folder = stem + "-assets";
            for (const [key, svg] of Object.entries(model.images))
              await Bun.write(dest(join(folder, key + ".svg")), svg);
            chunks.push(wiki(model, basename(folder)));
            continue;
          }
          const widget =
            stem + (format === "widgets" ? ".html" : ".widget.html");
          await writeHtml(model, dest(widget), true);
          const rel = url(relative(dirname(htmlPath(path)), widget));
          embeds.set(
            block.embedToken,
            `<div class="chart"><a target="_blank" rel="noopener" href="${esc(rel)}">Open diagram ↗</a><iframe title="${esc(doc.title)} diagram ${i + 1}" src="${esc(rel)}" height="${model.cases.length ? Math.max(560, 200 + Math.max(...model.cases.map((c) => c.steps.length)) * 82) : 400}"></iframe></div>`,
          );
        }
        if (check || format === "widgets") continue;
        if (format === "github-markdown") {
          await Bun.write(
            dest(path),
            blocks.length ? chunks.join("\n\n") : source,
          );
          continue;
        }
        const renderer = new MarkdownIt();
        const fence = renderer.renderer.rules.fence!;
        renderer.renderer.rules.fence = (ts, i, o, e, r) =>
          embeds.get(ts[i]) ?? fence(ts, i, o, e, r);
        renderer.renderer.rules.paragraph_close = (ts, i, o, e, r) =>
          r.renderToken(ts, i, o) + (embeds.get(ts[i]) ?? "");
        const body = renderer.renderer.render(tokens, renderer.options, {});
        await Bun.write(
          dest(htmlPath(path)),
          layout(entries, htmlPath(path), doc.title, body),
        );
      } catch (err) {
        throw Error(`${doc.path}: ${(err as Error).message}`);
      }
    }
    if (!check) {
      if (format !== "widgets")
        for (const path of paths)
          if (
            referencedAssets.has(path) ||
            /\.(png|jpe?g|gif|webp|svg|pdf|txt|avif|ico|mp4|webm|csv)$/i.test(
              path,
            )
          )
            await Bun.write(dest(path), Bun.file(join(root, path)));
      await Bun.write(
        join(stage, ".paths-generated"),
        "Generated by Paths. Rebuilt in full.",
      );
      const backup = stage + ".old";
      if (existsSync(output)) renameSync(output, backup);
      try {
        renameSync(stage, output);
      } catch (e) {
        if (existsSync(backup)) renameSync(backup, output);
        throw e;
      }
      if (existsSync(backup)) rmSync(backup, { recursive: true });
    }
    console.log(
      `${check ? "Validated" : format}: ${pages.size} pages, ${count} diagrams${check ? "" : " → " + output}`,
    );
  } finally {
    if (stage && existsSync(stage))
      rmSync(stage, { recursive: true, force: true });
  }
}
