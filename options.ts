import { parseArgs } from "node:util";
import { resolve } from "node:path";
export const usage = `paths build DIRECTORY [--format html|github-markdown|widgets] [--out DIRECTORY]
paths validate INPUT.md|DIRECTORY
paths render INPUT.md [--format html|widget|svg] [--usecase SLUG] [-o FILE]
paths render INPUT.md --format svg --all [-o DIRECTORY]
paths render INPUT.md --format github-markdown [-o FILE]`;
export function options(args: string[]) {
  const validate = args[0] === "validate";
  if (validate || args[0] === "render") args.shift();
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
  if (
    !file ||
    rest.length ||
    (validate && (dest || Object.keys(values).length)) ||
    (dest && values.output)
  )
    throw Error(usage);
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
  if (!validate && resolve(file) === resolve(out))
    throw Error("Refusing to overwrite input");
  return { file, out, format, validate, usecase: values.usecase, all };
}