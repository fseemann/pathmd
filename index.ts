#!/usr/bin/env bun
import { inspect } from "./src/inspect";
import { compile } from "./src/model";
import { options, usage } from "./src/options";
import { staticFiles } from "./src/static";
import { runtime, preview } from "./src/runtime";
import { serve } from "./src/serve";
import { build } from "./src/build";
import { renderHtml } from "./src/html";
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
  const { file, out, format, usecase, all, presentation } = options(args);
  const widget = format === "widget";
  const capture = format === "svg" || format === "github-markdown";
  const { documents, markdown, diagrams, viewer } = runtime;
  const doc = markdown.parse(await documents.read(file));
  const model = await compile(
    doc,
    diagrams,
    capture ? "snapshots" : "interactive",
    "standalone",
    presentation,
  );
  const { cases, edgeCount } = model;
  if (capture) {
    const files = staticFiles(
      doc,
      model,
      out,
      format,
      all,
      usecase,
      presentation.steps,
    );
    await documents.writeFiles(files, file);
    for (const path of files.keys()) console.log(path);
    return;
  }
  await documents.writeFiles(
    new Map([
      [
        out,
        await renderHtml(doc, model, viewer, widget, usecase, presentation),
      ],
    ]),
    file,
  );
  console.log(`${out}: ${cases.length} use cases, ${edgeCount} edges`);
}
main().catch((e) => {
  console.error(`paths: ${e.message}`);
  process.exitCode = 1;
});
