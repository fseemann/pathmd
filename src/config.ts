import { join } from "node:path";
import { getNodeValue, parseTree, printParseErrorCode, type ParseError } from "jsonc-parser";
import { SourceError } from "./model";
import type { DocumentStore } from "./ports";
import { controls, flowSelectors, modes, parseFlowThreshold, parseToolbar, themes, toolbarItems, type PresentationOptions } from "./presentation";

function assign(options: PresentationOptions, key: string, value: unknown, line: number, column: number) {
  const fail = (message: string): never => {
    throw new SourceError("P009", message, line, column);
  };
  if (Object.hasOwn(options, key)) fail(`Duplicate diagram setting: ${key}`);
  const choice = <T extends string>(choices: readonly T[]) =>
    choices.find(item => item === value) ?? fail(`Expected ${key} to be ${choices.join(" | ")}`);
  switch (key) {
    case "numbers":
      options.numbers = typeof value === "boolean" ? value : fail("Expected numbers to be true or false");
      break;
    case "toolbar": {
      const toolbar = Array.isArray(value)
        ? value.every(item => toolbarItems.includes(item)) && new Set(value).size === value.length ? value : undefined
        : typeof value === "string" ? parseToolbar(value) : undefined;
      if (!toolbar) return fail("Expected toolbar to be all, none or a unique selection of find,zoom,fit");
      options.toolbar = toolbar;
      break;
    }
    case "flowSelector": options.flowSelector = choice(flowSelectors); break;
    case "flowSelectorThreshold":
      options.flowSelectorThreshold = parseFlowThreshold(value) ?? fail("Expected flowSelectorThreshold to be a positive integer");
      break;
    case "theme": options.theme = choice(themes); break;
    case "mode": options.mode = choice(modes); break;
    case "controls": options.controls = choice(controls); break;
    default: fail(`Unknown diagram setting: ${key}`);
  }
}

export function parseDiagramOptions(body: string, line: number, column: number): PresentationOptions {
  const options: PresentationOptions = {};
  if (!body.trim()) throw new SourceError("P009", "Expected at least one key=value setting", line, column);
  for (const token of body.matchAll(/\S+/g)) {
    const pair = /^([^=]+)=([^=]+)$/.exec(token[0]);
    if (!pair) throw new SourceError("P009", `Expected key=value, got ${token[0]}`, line, column + token.index);
    const [, key, raw] = pair;
    const value = key === "numbers" && /^(true|false)$/.test(raw) ? raw === "true" : raw;
    assign(options, key, value, line, column + token.index);
  }
  return options;
}

// Parse strict JSON with offsets so validation can point to the offending key.
function parseProject(source: string): PresentationOptions {
  const errors: ParseError[] = [];
  const root = parseTree(source, errors, { disallowComments: true });
  const position = (offset: number): [number, number] => {
    const lines = source.slice(0, offset).split(/\r?\n/);
    return [lines.length, lines.at(-1)!.length + 1];
  };
  const error = (message: string, offset: number) => new SourceError("P009", message, ...position(offset));
  if (errors.length) throw error(`Invalid JSON: ${printParseErrorCode(errors[0].error)}`, errors[0].offset);
  if (root?.type !== "object") throw error("Expected a JSON object", root?.offset ?? 0);
  const options: PresentationOptions = {};
  for (const [i, property] of (root.children ?? []).entries()) {
    const [key, settings] = property.children!;
    if (key.value !== "presentation") throw error(`Unknown project setting: ${key.value}`, key.offset);
    if (i) throw error("Duplicate presentation settings", key.offset);
    if (settings.type !== "object") throw error("Expected presentation to be an object", key.offset);
    for (const field of settings.children ?? []) {
      const [name, value] = field.children!;
      assign(options, name.value, getNodeValue(value), ...position(name.offset));
    }
  }
  return options;
}

export async function projectOptions(documents: DocumentStore, root: string, files?: ReadonlySet<string>) {
  const file = join(root, "paths.json");
  const present = files ? files.has("paths.json") : documents.isFile?.(file);
  return present ? parseProject(await documents.read(file)) : {};
}
