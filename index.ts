#!/usr/bin/env bun
import { inspect } from "./src/inspect";
import { compileDocument, SourceError } from "./src/model";
import { options, help } from "./src/options";
import { staticFiles } from "./src/static";
import { runtime, preview } from "./src/runtime";
import { serve } from "./src/serve";
import { build } from "./src/build";
import { renderDocument } from "./src/html";
import { dirname } from "node:path";
import { ProjectConfigError, projectOptions } from "./src/config";
import { resolvePresentation } from "./src/presentation";
async function main() {
  const args = process.argv.slice(2);
  if (!args.length) return serve([".", "--port", "0"], runtime, preview);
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
  const { file, out, format, presentation: cli } = options(args);
  const widget = format === "widget";
  const capture = format === "svg" || format === "github-markdown";
  const { documents, markdown, diagrams, viewer } = runtime;
  const project = await projectOptions(documents, dirname(file)).catch(error => {
    if (error instanceof ProjectConfigError) throw Error(`${error.file}:${error.line}:${error.column}: ${error.message}`);
    throw error;
  });
  const presentation = resolvePresentation(project, cli);
  const doc = markdown.parse(await documents.read(file));
  const sections = await compileDocument(
    doc,
    diagrams,
    capture ? "snapshots" : "interactive",
    presentation,
  );
  if (capture) {
    const files = staticFiles(sections, out, format, presentation);
    await documents.writeFiles(files, file);
    for (const path of files.keys()) console.log(path);
    return;
  }
  await documents.writeFiles(
    new Map([
      [
        out,
        await renderDocument(doc, sections, viewer, widget),
      ],
    ]),
    file,
  );
  const flows = sections.reduce((n, s) => n + s.model.flows.length, 0);
  const edges = sections.reduce((n, s) => n + s.model.edgeCount, 0);
  console.log(`${out}: ${flows} flows, ${edges} edges`);
}
main().catch((e) => {
  const location = e instanceof SourceError && !e.inDiagram ? `line ${e.line}, column ${e.column}: ` : "";
  console.error(`pathmd: ${location}${e.message}`);
  process.exitCode = 1;
});
