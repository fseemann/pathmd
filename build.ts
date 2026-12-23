import { parseArgs } from "node:util";
import { resolve } from "node:path";
import { runtime } from "./runtime";
import { buildWiki } from "./wiki";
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
  if (format !== "html" && format !== "widgets" && format !== "github-markdown")
    throw Error("Expected html, widgets or github-markdown");
  const output = resolve(values.out ?? "dist");
  const { pages, count } = await buildWiki(
    { root: positionals[0], format, check, output },
    runtime,
  );
  console.log(
    `${check ? "Validated" : format}: ${pages} pages, ${count} diagrams${check ? "" : " → " + output}`,
  );
}
