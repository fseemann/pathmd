import { parseArgs } from "node:util";
import { resolve } from "node:path";
export const usage = `paths validate INPUT.md
paths render INPUT.md [--format html|widget] [--usecase SLUG] [-o FILE]`;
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
  if (!["html", "widget"].includes(format)) throw Error(usage);
  const out =
    values.output ??
    dest ??
    (format === "widget" ? "widget.html" : "index.html");
  if (!validate && resolve(file) === resolve(out))
    throw Error("Refusing to overwrite input");
  return { file, out, format, validate, usecase: values.usecase };
}
