import { parseArgs } from "node:util";
import { resolve } from "node:path";
import { runtime } from "./runtime";
import { buildWiki } from "./wiki";
import { parsePresentation, presentationFlags } from "./options";
export async function build(args: string[]) {
  const { values, positionals } = parseArgs({
    args: args.slice(1),
    allowPositionals: true,
    options: {
      ...presentationFlags,
      format: { type: "string" },
      out: { type: "string", short: "o" },
    },
  });
  if (positionals.length !== 1) throw Error("Expected one wiki directory");
  const format = values.format ?? "html";
  if (format !== "html" && format !== "widgets" && format !== "github-markdown")
    throw Error("Expected html, widgets or github-markdown");
  const output = resolve(values.out ?? "dist");
  const presentation = parsePresentation(values, format !== "github-markdown");
  const { pages, count } = await buildWiki(
    { root: positionals[0], format, check: false, output, presentation },
    runtime,
  );
  console.log(`${format}: ${pages} pages, ${count} diagrams → ${output}`);
}
