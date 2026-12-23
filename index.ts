#!/usr/bin/env bun
import { readModel } from "./model";
import { options, usage } from "./options";
import { exportStatic } from "./static";
import { statSync } from "node:fs";
import { build } from "./build";
import { writeHtml } from "./html";
async function main() {
  const args = Bun.argv.slice(2);
  if (args.includes("--help")) return console.log(usage);
  if (
    args[0] === "build" ||
    (args[0] === "validate" &&
      args[1] &&
      statSync(args[1], { throwIfNoEntry: false })?.isDirectory())
  )
    return build(args);
  const { file, out, validate, format, usecase, all } = options(args);
  const widget = format === "widget";
  const capture = format === "svg" || format === "github-markdown";
  const model = await readModel(file, validate, capture);
  const { cases, result } = model;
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
  await writeHtml(model, out, widget, usecase);
  console.log(
    `${out}: ${cases.length} use cases, ${Object.keys(result.edges).length} edges`,
  );
}
main().catch((e) => {
  console.error(`paths: ${e.message}`);
  process.exitCode = 1;
});
