#!/usr/bin/env bun
import { compile } from "./model";
import { options, usage } from "./options";
import { staticFiles } from "./static";
import { runtime } from "./runtime";
import { build } from "./build";
import { renderHtml } from "./html";
async function main() {
  const args = Bun.argv.slice(2);
  if (args.includes("--help")) return console.log(usage);
  if (
    args[0] === "build" ||
    (args[0] === "validate" &&
      args[1] &&
      runtime.documents.isDirectory(args[1]))
  )
    return build(args);
  const { file, out, validate, format, usecase, all } = options(args);
  const widget = format === "widget";
  const capture = format === "svg" || format === "github-markdown";
  const { documents, markdown, diagrams, viewer } = runtime;
  const doc = markdown.parse(await documents.read(file));
  const model = await compile(
    doc,
    diagrams,
    validate ? "validate" : capture ? "snapshots" : "interactive",
  );
  const { cases, edgeCount } = model;
  if (validate) {
    console.log(`Valid: ${cases.length} use cases, ${edgeCount} edges`);
    return;
  }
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
