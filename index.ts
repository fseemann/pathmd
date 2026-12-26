#!/usr/bin/env bun
import { inspect } from "./src/inspect";
import { compile, SourceError } from "./src/model";
import { options, help } from "./src/options";
import { staticFiles } from "./src/static";
import { runtime, preview } from "./src/runtime";
import { serve } from "./src/serve";
import { build } from "./src/build";
import { renderHtml } from "./src/html";
async function main() {
  const args = Bun.argv.slice(2);
  if (args.includes("--help") || args.includes("-h"))
    return console.log(help(args[0]));
  if (args[0] === "serve") return serve(args.slice(1), runtime, preview);
  if (args[0] === "build") return build(args);
  if (args[0] === "validate" || args[0] === "inspect") {
    const { stdout, stderr, exitCode } = await inspect(args, runtime);
    if (stdout) console.log(stdout);
    if (stderr) console.error(stderr);
    process.exitCode = exitCode;
    return;
  }
  const { file, out, format, flow, all, presentation } = options(args);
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
  const { flows, edgeCount } = model;
  if (capture) {
    const files = staticFiles(
      doc,
      model,
      out,
      format,
      all,
      flow,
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
        await renderHtml(doc, model, viewer, widget, flow, presentation),
      ],
    ]),
    file,
  );
  console.log(`${out}: ${flows.length} flows, ${edgeCount} edges`);
}
main().catch((e) => {
  const location = e instanceof SourceError && !e.inDiagram ? `line ${e.line}, column ${e.column}: ` : "";
  console.error(`paths: ${location}${e.message}`);
  process.exitCode = 1;
});
