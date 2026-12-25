import {
  modes,
  presets,
  themes,
  controls,
  parseToolbar,
  type ExportOptions,
} from "./presentation";
function choice<T extends string>(
  name: string,
  value: string | undefined,
  allowed: readonly T[],
): T | undefined {
  if (value === undefined) return;
  const found = allowed.find((v) => v === value);
  if (!found) throw Error(`Expected --${name} ${allowed.join("|")}`);
  return found;
}
import { parseArgs } from "node:util";
import { resolve } from "node:path";
export const usage = `paths build DIRECTORY [--format html|github-markdown|widgets] [--out DIRECTORY]
paths validate INPUT.md|DIRECTORY [--strict] [--format text|json] [--ignore P101,P102,P103,P201]
paths inspect INPUT.md|DIRECTORY [--node ID] [--format text|json]
paths serve DIRECTORY [--port 3000]
paths render INPUT.md [--format html|widget|svg] [--flow SLUG] [-o FILE]
paths render INPUT.md --format svg --all [-o DIRECTORY]
paths render INPUT.md --format github-markdown [-o FILE]
Render: --theme light|dark|print  --numbers  --mode highlight|isolate|step|progress
        --flow SLUG --step N (one-based)
SVG:    --preset diagram|annotated|documented  --steps (--all or --flow SLUG)
Widget/HTML: --controls full|compact|none  --toolbar all|none|find,zoom,fit (comma-separated subset)`;
export function options(args: string[]) {
  if (args[0] === "render") args.shift();
  const {
    values,
    positionals: [file, dest, ...rest],
  } = parseArgs({
    args,
    allowPositionals: true,
    options: {
      theme: { type: "string" },
      controls: { type: "string" },
      toolbar: { type: "string" },
      preset: { type: "string" },
      mode: { type: "string" },
      numbers: { type: "boolean" },
      step: { type: "string" },
      steps: { type: "boolean" },
      out: { type: "string" },
      all: { type: "boolean" },
      format: { type: "string" },
      flow: { type: "string" },
      output: { type: "string", short: "o" },
    },
  });
  if (
    !file ||
    rest.length ||
    [dest, values.output, values.out].filter((v) => v !== undefined).length > 1
  )
    throw Error(usage);
  const format = values.format ?? "html";
  const all = values.all ?? false;
  if (
    !["html", "widget", "svg", "github-markdown"].includes(format) ||
    (all && (format !== "svg" || values.flow !== undefined)) ||
    (format === "github-markdown" && values.flow !== undefined)
  )
    throw Error(usage);
  const { flow, steps } = values;
  const step = values.step === undefined ? undefined : Number(values.step);
  const mode = choice("mode", values.mode, modes);
  const focused = !!flow && flow !== "overview";
  const interactive = format === "widget" || format === "html";
  if (
    values.step !== undefined &&
    (!/^[1-9]\d*$/.test(values.step) ||
      !Number.isSafeInteger(step) ||
      !focused ||
      steps)
  )
    throw Error("Use --step with a numbered step and --flow SLUG");
  if (steps && (format !== "svg" || (!all && !focused)))
    throw Error("--steps requires SVG and either --all or --flow SLUG");
  if ((mode === "step" || mode === "progress") && !step && !steps)
    throw Error(`--mode ${mode} requires --step N or --steps`);
  if (!interactive && values.controls !== undefined)
    throw Error("--controls requires widget or html");
  if (!interactive && values.toolbar !== undefined)
    throw Error("--toolbar requires widget or html");
  const toolbar = parseToolbar(values.toolbar);
  if (values.toolbar !== undefined && toolbar === undefined)
    throw Error("Expected --toolbar all|none or a comma-separated subset of find,zoom,fit");
  if (interactive && values.preset !== undefined)
    throw Error("--preset requires SVG or GitHub Markdown");
  if (format === "svg" && !focused && !all && (mode || values.numbers))
    throw Error("Select --flow SLUG or --all for a path");
  const presentation: ExportOptions = {
    mode,
    step,
    numbers: values.numbers,
    theme: choice("theme", values.theme, themes),
    preset: choice("preset", values.preset, presets),
    controls: choice("controls", values.controls, controls),
    toolbar,
    flow,
    all: all || format === "github-markdown",
    steps,
  };
  const out =
    values.out ??
    values.output ??
    dest ??
    (all || steps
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
  return { file, out, format, flow, all, presentation };
}
