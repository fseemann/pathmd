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

export const usage = `Usage: paths COMMAND [arguments] [options]

  serve DIRECTORY                Preview a wiki with live reload
  build DIRECTORY                Export a wiki as HTML, Markdown or widgets
  validate INPUT.md|DIRECTORY    Check diagrams, flows and references
  inspect INPUT.md|DIRECTORY     Explore architecture and node usage
  render INPUT.md                Export HTML, a widget, SVG or GitHub Markdown

  -h, --help                     Show help and exit

Run paths COMMAND --help for options and examples, e.g. paths render --help.`;

const diagnostics = `  --format text|json   Report format (default: text)
  --strict             Fail on warnings as well as errors
  --ignore CODES       Comma-separated subset of P101,P102,P103,P201`;

export function help(command: string) {
  switch (command) {
    case "serve":
      return `Usage: paths serve DIRECTORY [--port PORT]
Preview a wiki locally and reload changes. Press Ctrl+C to stop.
  --port PORT          Listen on PORT (default: 3000; 0 picks a free port)

Example: paths serve demo/wiki --port 0`;
    case "build":
      return `Usage: paths build DIRECTORY [options]
Build a wiki. Rebuilding replaces the contents of the managed output directory.
  --format FORMAT      html (default), github-markdown or widgets
  -o, --out DIRECTORY  Dedicated directory outside the source (default: dist)

Example: paths build demo/wiki --out dist/wiki`;
    case "validate":
      return `Usage: paths validate INPUT.md|DIRECTORY [options]
Check diagrams and flows without writing files. Use a directory to check links.
${diagnostics}

Example: paths validate demo/wiki --strict`;
    case "inspect":
      return `Usage: paths inspect INPUT.md|DIRECTORY [options]
Report diagrams, flows and dependencies.
  --node ID            Find occurrences of an exact node ID
${diagnostics}

Example: paths inspect demo/wiki --node Payments`;
    case "render":
      return `Usage: paths render INPUT.md [options]
Export one Markdown file. The render command name is optional.
  --format FORMAT      html (default), widget, svg or github-markdown
  -o, --out PATH       Output file or directory for --all or --steps (alias: --output)
  --flow SLUG          Select a flow (except for github-markdown)
  --step N             Select a one-based step in --flow SLUG
  --mode MODE          highlight, isolate, step or progress
                       step and progress require --step or --steps
  --numbers            Show step numbers
  --theme THEME        light, dark or print

HTML and widget:
  --controls STYLE     full, compact or none
  --toolbar TOOLS      all, none or a comma-separated subset of find,zoom,fit

Static exports:
  --preset STYLE       diagram, annotated or documented
  --all                SVG: export all flows instead of selecting --flow
  --steps              SVG: export each step with --all or --flow SLUG

Example: paths render demo/orders.md --format svg --flow place-order -o order.svg`;
    default:
      return usage;
  }
}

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
