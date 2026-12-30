import { runtime, playground } from "./playground-runtime";
import { compile } from "../src/model";
const { documents, markdown, diagrams } = runtime;
const write = (path: string, body: string) =>
  documents.writeFiles(new Map([[path, body]]));
const dir = "public/playground/";
function cli(...args: string[]) {
  const result = Bun.spawnSync([process.execPath, "index.ts", ...args]);
  if (result.exitCode !== 0) throw Error(result.stderr.toString());
  return result.stdout.toString().trim();
}
const example = "demo/orders.md";
const source = await documents.read(example);
const { flows } = await compile(markdown.parse(source), diagrams, "validate");
await write(dir + "orders.md", source);
await write(dir + "invalid.md", source.replace("`refund`", "`unknownRefund`"));
const inspection = cli("inspect", example, "--format", "json");
const invalidReport = Bun.spawnSync([
  process.execPath,
  "index.ts",
  "validate",
  dir + "invalid.md",
  "--strict",
  "--format",
  "json",
]);
const diagnostics = JSON.stringify(
  JSON.parse(invalidReport.stdout.toString()),
  null,
  2,
);
if (invalidReport.exitCode !== 1)
  throw Error("Missing structured validation failure");
const ok = cli("validate", example);
const failed = Bun.spawnSync([
  process.execPath,
  "index.ts",
  "validate",
  dir + "invalid.md",
]);
const error = failed.stderr.toString();
if (failed.exitCode !== 1 || !error.includes("unknown edge"))
  throw Error("Missing validation diagnostic");
for (const [format, out] of [
  ["widget", "widget.html"],
  ["html", "orders.html"],
])
  cli("render", example, "--format", format, "--numbers", "--toolbar", "zoom,fit", "-o", dir + out);
cli("render", example, "--format", "github-markdown", "--numbers", "-o", dir + "wiki.md");
cli("render", example, "--format", "svg", "--all", "--numbers", "-o", dir + "all");
for (const slug of ["overview", ...flows.map((c) => c.slug)])
  cli(
    "render",
    example,
    "--format",
    "svg",
    "--flow",
    slug,
    "-o",
    dir + slug + ".svg",
  );
// Build the actual step galleries once. The static playground never invokes a shell.
for (const theme of ["light", "dark", "print"])
  for (const preset of ["diagram", "annotated", "documented"])
    cli(
      "render",
      example,
      "--format",
      "svg",
      "--all",
      "--steps",
      "--mode",
      "progress",
      "--numbers",
      "--theme",
      theme,
      "--preset",
      preset,
      "-o",
      dir + theme + "-" + preset,
    );
const wiki = await documents.read(dir + "wiki.md");
await write(
  dir + "wiki.html",
  `<!doctype html><title>GitHub Markdown · pathmd</title><meta charset=utf-8><meta name=viewport content="width=device-width, initial-scale=1"><style>body{font:16px/1.6 system-ui;color:#243746;padding:2% 5%}img{max-width:100%}summary{cursor:pointer;font-weight:600}details{padding:14px;border:1px solid #ddd;border-radius:8px;margin:10px 0}</style><main>` +
    playground.preview(wiki) + "</main>",
);
await write(
  dir + "index.html",
  playground.page({ flows, ok, error, wiki, source, inspection, diagnostics }),
);
console.log(`Built ${dir}index.html`);
