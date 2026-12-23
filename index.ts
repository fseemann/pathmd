#!/usr/bin/env bun
import { inspect } from "./inspect";
import { compile } from "./model";
import { options, usage } from "./options";
import { staticFiles } from "./static";
import { runtime, preview } from "./runtime";
import { serve } from "./serve";
import { build } from "./build";
import { renderHtml } from "./html";
async function main() {
  const args = Bun.argv.slice(2);
  if (args.includes("--help")) return console.log(usage);
  if (args[0] === "serve") return serve(args.slice(1), runtime, preview);
  if (args[0] === "build") return build(args);
  if (args[0] === "validate" || args[0] === "inspect") {
    const { stdout, stderr, exitCode } = await inspect(args, runtime);
    if (stdout) console.log(stdout);
    if (stderr) console.error(stderr);
    process.exitCode = exitCode;
    return;
  }
  const { file, out, format, usecase, all } = options(args);
  const widget = format === "widget";
  const capture = format === "svg" || format === "github-markdown";
  const { documents, markdown, diagrams, viewer } = runtime;
  const doc = markdown.parse(await documents.read(file));
  const model = await compile(
    doc,
    diagrams,
    capture ? "snapshots" : "interactive",
  );
  const { cases, edgeCount } = model;
  if (
    usecase !== undefined &&
    usecase !== "overview" &&
    !cases.some((c) => c.slug === usecase)
  )
    throw Error(`Unknown use case: ${usecase}`);
  if (capture) {
    const files = staticFiles(doc, model, out, format, all, usecase);
    await documents.writeFiles(files, file);
    for (const path of files.keys()) console.log(path);
    return;
  }
  await documents.writeFiles(
    new Map([[out, await renderHtml(doc, model, viewer, widget, usecase)]]),
    file,
  );
  console.log(`${out}: ${cases.length} use cases, ${edgeCount} edges`);
}
main().catch((e) => {
  console.error(`paths: ${e.message}`);
  process.exitCode = 1;
});
