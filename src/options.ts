import { parseArgs } from "node:util";
import { resolve } from "node:path";

import {
  modes,
  presets,
  themes,
  controls,
  flowSelectors,
  parseFlowThreshold,
  parseToolbar,
  type ExportOptions,
  type PresentationOptions,
} from "./presentation";
function choice<T extends string>(
  name: string,
  value: string,
  allowed: readonly T[],
): T {
  const found = allowed.find((v) => v === value);
  if (!found) throw Error(`Expected --${name} ${allowed.join("|")}`);
  return found;
}

export const presentationFlags = {
  theme: { type: "string" },
  controls: { type: "string" },
  toolbar: { type: "string" },
  "flow-selector": { type: "string" },
  "flow-selector-threshold": { type: "string" },
  mode: { type: "string" },
  numbers: { type: "boolean" },
  "no-numbers": { type: "boolean" },
} as const;

type FlagValues = {
  [K in keyof typeof presentationFlags]?: (typeof presentationFlags)[K]["type"] extends "boolean"
    ? boolean
    : string;
};

export function parsePresentation(
  values: FlagValues,
  interactive: boolean,
): PresentationOptions {
  if (values.numbers && values["no-numbers"])
    throw Error("Use either --numbers or --no-numbers");
  if (!interactive && values.controls !== undefined)
    throw Error("--controls requires widget or html");
  if (!interactive && values.toolbar !== undefined)
    throw Error("--toolbar requires widget or html");
  const toolbar = parseToolbar(values.toolbar);
  if (values.toolbar !== undefined && toolbar === undefined)
    throw Error("Expected --toolbar all|none or a comma-separated subset of find,zoom,fit");
  const result: PresentationOptions = {};
  const selector = values["flow-selector"], threshold = values["flow-selector-threshold"];
  if (!interactive && (selector !== undefined || threshold !== undefined))
    throw Error("--flow-selector and --flow-selector-threshold require widget or html");
  if (selector !== undefined) result.flowSelector = choice("flow-selector", selector, flowSelectors);
  if (threshold !== undefined) {
    result.flowSelectorThreshold = parseFlowThreshold(threshold);
    if (!result.flowSelectorThreshold) throw Error("Expected --flow-selector-threshold to be a positive integer");
  }
  if (values.numbers || values["no-numbers"]) result.numbers = !!values.numbers;
  if (toolbar !== undefined) result.toolbar = toolbar;
  if (values.theme !== undefined) result.theme = choice("theme", values.theme, themes);
  if (values.mode !== undefined) result.mode = choice("mode", values.mode, modes);
  if (values.controls !== undefined)
    result.controls = choice("controls", values.controls, controls);
  return result;
}

export const usage = `Usage: pathmd [COMMAND] [arguments] [options]

With no arguments, preview the current folder on an available port.

  serve [INPUT.md|DIRECTORY]     Preview a Markdown file or folder with live reload
  build DIRECTORY                Export a wiki as HTML, Markdown or widgets
  validate INPUT.md|DIRECTORY    Check diagrams, flows and references
  inspect INPUT.md|DIRECTORY     Explore architecture and node usage
  render INPUT.md                Export HTML, a widget, SVG or GitHub Markdown

  -h, --help                     Show help and exit

Run pathmd COMMAND --help for options and examples, e.g. pathmd render --help.`;

const diagnostics = `  --format text|json   Report format (default: text)
  --strict             Fail on warnings as well as errors
  --ignore CODES       Comma-separated subset of P101,P102,P103,P201`;

const presentationHelp = `  --numbers            Show step numbers
  --no-numbers         Hide step numbers
  --theme THEME        light, dark or print
  --mode MODE          highlight, isolate, step or progress`;

const interactiveHelp = `  --controls STYLE     full, compact or none
  --toolbar TOOLS      all, none or a comma-separated subset of find,zoom,fit
  --flow-selector STYLE  auto (default), wrap, scroll or select
  --flow-selector-threshold N  Use search at N flows in auto mode (default: 12)`;

export function help(command: string) {
  switch (command) {
    case "serve":
      return `Usage: pathmd serve [INPUT.md|DIRECTORY] [--port PORT] [options]
Preview one Markdown file or a directory with live reload. Defaults to the current folder. Press Ctrl+C to stop.
  --port PORT          Listen on PORT (default: 3000; 0 picks a free port)
${presentationHelp}
${interactiveHelp}

Example: pathmd serve tracking.md --port 0`;
    case "build":
      return `Usage: pathmd build DIRECTORY [options]
Build a wiki. Rebuilding replaces the contents of the managed output directory.
  --format FORMAT      html (default), github-markdown or widgets
  -o, --out DIRECTORY  Dedicated directory outside the source (default: dist)
${presentationHelp}

HTML and widgets only:
${interactiveHelp}

Example: pathmd build demo/wiki --out dist/wiki`;
    case "validate":
      return `Usage: pathmd validate INPUT.md|DIRECTORY [options]
Check diagrams and flows without writing files. Use a directory to check links.
${diagnostics}

Example: pathmd validate demo/wiki --strict`;
    case "inspect":
      return `Usage: pathmd inspect INPUT.md|DIRECTORY [options]
Report diagrams, flows and dependencies.
  --node ID            Find occurrences of an exact node ID
${diagnostics}

Example: pathmd inspect demo/wiki --node Payments`;
    case "render":
      return `Usage: pathmd render INPUT.md [options]
Export one Markdown file. The render command name is optional.
  --format FORMAT      html (default), widget, svg or github-markdown
  -o, --out PATH       Output file or directory for --all or --steps (alias: --output)
  --flow SLUG          Select a flow (except for github-markdown)
  --step N             Select a one-based step in --flow SLUG
${presentationHelp}
                       step and progress require --step or --steps

HTML and widget:
${interactiveHelp}

Static exports:
  --preset STYLE       diagram, annotated or documented
  --all                SVG: export all flows instead of selecting --flow
  --steps              SVG: export each step with --all or --flow SLUG

Example: pathmd render demo/orders.md --format svg --flow place-order -o order.svg`;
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
      ...presentationFlags,
      preset: { type: "string" },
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
  const focused = !!flow && flow !== "overview";
  const interactive = format === "widget" || format === "html";
  const presentation: ExportOptions = parsePresentation(values, interactive);
  const { mode } = presentation;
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
  if (interactive && values.preset !== undefined)
    throw Error("--preset requires SVG or GitHub Markdown");
  if (format === "svg" && !focused && !all && (mode || values.numbers))
    throw Error("Select --flow SLUG or --all for a path");
  presentation.all = all || format === "github-markdown";
  if (step !== undefined) presentation.step = step;
  if (steps !== undefined) presentation.steps = steps;
  if (flow !== undefined) presentation.flow = flow;
  if (values.preset !== undefined)
    presentation.preset = choice("preset", values.preset, presets);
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