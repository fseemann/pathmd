#!/usr/bin/env bun
import { readModel } from "./model";
import { resolve } from "node:path";
async function main() {
  const args = Bun.argv.slice(2);
  const validate = args[0] === "validate";
  if (validate || args[0] === "render") args.shift();
  const [file, out = "index.html"] = args;
  if (
    !file ||
    args.length > (validate ? 1 : 2) ||
    (!validate && resolve(file) === resolve(out))
  )
    throw Error(
      "Usage: paths validate input.md | paths render input.md output.html",
    );
  const { cases, result, md, tokens, source, diagrams } = await readModel(
    file,
    validate,
  );
  if (validate) {
    console.log(
      `Valid: ${cases.length} use cases, ${Object.keys(result.edges).length} edges`,
    );
    return;
  }
  const old = md.renderer.rules.fence!;
  md.renderer.rules.fence = (ts, i, o, e, r) =>
    ts[i] === diagrams[0]
      ? `<section><div id="tabs"></div><div class="layout"><div class="canvas">${result.svg}</div><aside></aside></div></section>`
      : old(ts, i, o, e, r);
  const html = md.renderer.render(tokens, md.options, {});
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
    source,
  }).replaceAll("<", "\\u003c");
  await Bun.write(
    out,
    `<!doctype html><html lang="en"><meta charset="utf-8"><meta name="viewport" content="width=device-width,initial-scale=1"><title>${md.utils.escapeHtml(tokens.find((t) => t.type === "inline")?.content || "Paths")}</title><style>${await Bun.file(import.meta.dir + "/style.css").text()}</style><body><main><header><b>⌘ &nbsp; PATHS</b> / Architecture wiki <button id="download">↓ Markdown</button></header>${html}</main><script type="application/json" id="model">${data}</script><script>${await bundle.outputs[0].text()}</script></body></html>`,
  );
  console.log(
    `${out}: ${cases.length} use cases, ${Object.keys(result.edges).length} edges`,
  );
}
main().catch((e) => {
  console.error(`paths: ${e.message}`);
  process.exitCode = 1;
});
