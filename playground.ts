import MarkdownIt from "markdown-it";
import { readModel } from "./model";
const dir = "public/playground/";
function cli(...args: string[]) {
  const result = Bun.spawnSync([process.execPath, "index.ts", ...args]);
  if (result.exitCode !== 0) throw Error(result.stderr.toString());
  return result.stdout.toString().trim();
}
const { source, cases } = await readModel("orders.md", true);
await Bun.write(dir + "orders.md", source);
await Bun.write(
  dir + "invalid.md",
  source.replace("`refund`", "`unknownRefund`"),
);
const ok = cli("validate", "orders.md");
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
  ["github-markdown", "wiki.md"],
])
  cli("render", "orders.md", "--format", format, "-o", dir + out);
cli("render", "orders.md", "--format", "svg", "--all", "-o", dir + "all");
for (const slug of ["overview", ...cases.map((c) => c.slug)])
  cli(
    "render",
    "orders.md",
    "--format",
    "svg",
    "--usecase",
    slug,
    "-o",
    dir + slug + ".svg",
  );
const wiki = await Bun.file(dir + "wiki.md").text();
await Bun.write(
  dir + "wiki.html",
  `<!doctype html><meta charset=utf-8><meta name=viewport content="width=device-width, initial-scale=1"><style>body{font:16px/1.6 system-ui;color:#243746;padding:2% 5%}img{max-width:100%}summary{cursor:pointer;font-weight:600}details{padding:14px;border:1px solid #ddd;border-radius:8px;margin:10px 0}</style>` +
    new MarkdownIt({ html: true }).render(wiki),
);
const template = await Bun.file("playground.html").text();
await Bun.write(
  dir + "index.html",
  template.replace("PATHS_MODEL_PLACEHOLDER", () =>
    JSON.stringify({ cases, ok, error, wiki, source }).replaceAll(
      "<",
      "\\u003c",
    ),
  ),
);
console.log(`Built ${dir}index.html`);
