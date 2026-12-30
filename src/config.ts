import { homedir } from "node:os";
import { isAbsolute, join } from "node:path";
import { getNodeValue, parseTree, printParseErrorCode, type Node, type ParseError } from "jsonc-parser";
import { SourceError } from "./model";
import type { DocumentStore } from "./ports";
import { controls, flowSelectors, modes, palettes, parseFlowThreshold, parseToolbar, resolvePresentation, themes, toolbarItems, type DiagramTheme, type PresentationOptions } from "./presentation";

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
function parseProject(source: string, registry: Map<string, DiagramTheme>): PresentationOptions {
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
  function* fields(node: Node, label: string) {
    if (node.type !== "object") throw error(`Expected ${label} to be an object`, node.offset);
    const seen = new Set<string>();
    for (const property of node.children ?? []) {
      const [key, value] = property.children!;
      if (seen.has(key.value)) throw error(`Duplicate ${label} setting: ${key.value}`, key.offset);
      seen.add(key.value);
      yield { key: key.value as string, value, offset: key.offset };
    }
  }
  let settings: Node | undefined;
  for (const entry of fields(root, "project")) {
    if (entry.key === "presentation") {
      settings = entry.value;
      continue;
    }
    if (entry.key !== "themes") throw error(`Unknown project setting: ${entry.key}`, entry.offset);
    for (const { key: name, value: definition, offset } of fields(entry.value, "themes")) {
      if (!/^[a-zA-Z][\w-]*$/.test(name) || Object.hasOwn(palettes, name))
        throw error(`Invalid or reserved theme name: ${name}`, offset);
      let base = palettes.light;
      const colors: Record<string, string> = {};
      for (const { key, value, offset } of fields(definition, name)) {
        if (key === "extends") {
          const parent = themes.find(t => t === value.value);
          if (!parent) throw error("Expected extends to be light, dark or print", offset);
          base = palettes[parent];
        } else {
          if (key === "name" || key === "dim" || !Object.hasOwn(base, key))
            throw error(`Unknown palette color: ${key}`, offset);
          if (value.type !== "string" || !/^#[\da-f]{6}$/i.test(value.value))
            throw error(`Expected ${key} to be a #RRGGBB color`, offset);
          colors[key] = value.value;
        }
      }
      registry.set(name, { ...base, ...colors, name });
    }
  }
  if (settings) for (const { key, value, offset } of fields(settings, "diagram")) {
    const custom = key === "theme" && registry.get(value.value);
    if (custom) options.theme = custom;
    else assign(options, key, getNodeValue(value), ...position(offset));
  }
  return options;
}

export const projectConfigNames = ["pathmd.json", "paths.json"] as const;

export function userConfigPaths() {
  const dir = process.env.XDG_CONFIG_HOME;
  const base = dir && isAbsolute(dir) ? dir : join(homedir(), ".config");
  return [join(base, "pathmd", projectConfigNames[0]), join(base, "paths", projectConfigNames[1])];
}

export class ProjectConfigError extends SourceError {
  constructor(readonly file: string, error: SourceError) {
    super(error.code, error.message, error.line, error.column);
  }
}

export async function projectOptions(documents: DocumentStore, root: string, files?: ReadonlySet<string>) {
  const name = projectConfigNames.find(name => files ? files.has(name) : documents.isFile?.(join(root, name)));
  const file = name && join(root, name);
  const registry = new Map<string, DiagramTheme>();
  const user = userConfigPaths().find(path => documents.isFile?.(path));
  let defaults: PresentationOptions = {};
  if (user && user !== file) {
    try {
      defaults = parseProject(await documents.read(user), registry);
    } catch (error) {
      if (error instanceof SourceError) throw Error(`${user}:${error.line}:${error.column}: ${error.message}`);
      throw error;
    }
  }
  try {
    const project = file ? parseProject(await documents.read(file), registry) : {};
    if (typeof defaults.theme === "object") defaults.theme = registry.get(defaults.theme.name);
    return resolvePresentation(defaults, project);
  } catch (error) {
    if (name && error instanceof SourceError) throw new ProjectConfigError(name, error);
    throw error;
  }
}
