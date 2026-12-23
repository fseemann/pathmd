#!/usr/bin/env bun
import { readModel } from "./model";
import { options, usage } from "./options";
import { exportStatic } from "./static";
async function main() {
  const args = Bun.argv.slice(2);
  if (args.includes("--help")) return console.log(usage);
  const { file, out, validate, format, usecase, all } = options(args);
  const widget = format === "widget";
  const capture = format === "svg" || format === "github-markdown";
  const model = await readModel(file, validate, capture);
  const { cases, result, md, tokens, source, diagrams } = model;
  if (validate) {
    console.log(
      `Valid: ${cases.length} use cases, ${Object.keys(result.edges).length} edges`,
    );
    return;
  }
  if (
    usecase !== undefined &&
    usecase !== "overview" &&
    !cases.some((c) => c.slug === usecase)
  )
    throw Error(`Unknown use case: ${usecase}`);
  if (capture) return exportStatic(model, file, out, format, all, usecase);
  const old = md.renderer.rules.fence!;
  const panel = `<section><div id="tabs"></div><div class="layout"><div class="canvas">${result.svg}</div><aside></aside></div></section>`;
  md.renderer.rules.fence = (ts, i, o, e, r) =>
    ts[i] === diagrams[0] ? panel : old(ts, i, o, e, r);
  const html = widget
    ? panel
    : `<header><b>⌘ &nbsp; PATHS</b> / Architecture wiki <button id="download">↓ Markdown</button></header>` +
      md.renderer.render(tokens, md.options, {});
  const bundle = await Bun.build({
    entrypoints: [import.meta.dir + "/view.tsx"],
    target: "browser",
    format: "iife",
    minify: true,
    define: { "process.env.NODE_ENV": '"production"' },
  });
  if (!bundle.success) throw Error(String(bundle.logs));
  const data = JSON.stringify({
    cases,
    edges: result.edges,
    source: widget ? undefined : source,
    usecase,
  }).replaceAll("<", "\\u003c");
  const title = widget
    ? "Paths diagram"
    : md.utils.escapeHtml(
        tokens.find((t) => t.type === "inline")?.content || "Paths",
      );
  await Bun.write(
    out,
    `<!doctype html><html lang="en"><meta charset="utf-8"><meta name="viewport" content="width=device-width,initial-scale=1"><title>${title}</title><style>${await Bun.file(import.meta.dir + "/style.css").text()}${widget ? "main{width:100%;padding:0}body{background:transparent}" : ""}</style><body><main>${html}</main><script type="application/json" id="model">${data}</script><script>${await bundle.outputs[0].text()}</script></body></html>`,
  );
  console.log(
    `${out}: ${cases.length} use cases, ${Object.keys(result.edges).length} edges`,
  );
}
main().catch((e) => {
  console.error(`paths: ${e.message}`);
  process.exitCode = 1;
});
