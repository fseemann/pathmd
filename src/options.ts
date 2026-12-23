import { parseArgs } from "node:util";
import { resolve } from "node:path";
export const usage = `paths build DIRECTORY [--format html|github-markdown|widgets] [--out DIRECTORY]
paths validate INPUT.md|DIRECTORY [--strict] [--format text|json] [--ignore P101,P102,P103,P201]
paths inspect INPUT.md|DIRECTORY [--node ID] [--format text|json]
paths serve DIRECTORY [--port 3000]
paths render INPUT.md [--format html|widget|svg] [--usecase SLUG] [-o FILE]
paths render INPUT.md --format svg --all [-o DIRECTORY]
paths render INPUT.md --format github-markdown [-o FILE]`;
export function options(args: string[]) {
  if (args[0] === "render") args.shift();
  const {
    values,
    positionals: [file, dest, ...rest],
  } = parseArgs({
    args,
    allowPositionals: true,
    options: {
      all: { type: "boolean" },
      format: { type: "string" },
      usecase: { type: "string" },
      output: { type: "string", short: "o" },
    },
  });
  if (!file || rest.length || (dest && values.output)) throw Error(usage);
  const format = values.format ?? "html";
  const all = values.all ?? false;
  if (
    !["html", "widget", "svg", "github-markdown"].includes(format) ||
    (all && (format !== "svg" || values.usecase !== undefined)) ||
    (format === "github-markdown" && values.usecase !== undefined)
  )
    throw Error(usage);
  const out =
    values.output ??
    dest ??
    (all
      ? "diagrams"
      : format === "svg"
        ? "diagram.svg"
        : format === "github-markdown"
          ? "wiki.md"
          : format === "widget"
            ? "widget.html"
            : "index.html");
  if (resolve(file) === resolve(out))
    throw Error("Refusing to overwrite input");
  return { file, out, format, usecase: values.usecase, all };
}
