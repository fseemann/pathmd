import type { Edges, Flow } from "./model";
export const modes = ["highlight", "isolate", "step", "progress"] as const;
export const themes = ["light", "dark", "print"] as const;
export const presets = ["diagram", "annotated", "documented"] as const;
export const controls = ["full", "compact", "none"] as const;
export const flowSelectors = ["auto", "wrap", "scroll", "select"] as const;
export function parseFlowThreshold(value: unknown): number | undefined {
  if (typeof value === "string" && /^\d+$/.test(value)) value = Number(value);
  if (typeof value === "number" && Number.isSafeInteger(value) && value > 0) return value;
}
export const toolbarItems = ["find", "zoom", "fit"] as const;
export type ToolbarSelection = readonly (typeof toolbarItems)[number][];
export function parseToolbar(
  value: string | null | undefined,
): ToolbarSelection | undefined {
  if (value === "all") return toolbarItems;
  if (value === "none") return [];
  if (!value) return;
  const selection: (typeof toolbarItems)[number][] = [];
  for (const part of value.split(",")) {
    const item = toolbarItems.find((item) => item === part);
    if (!item || selection.includes(item)) return;
    selection.push(item);
  }
  return selection;
}
export type State = "default" | "active" | "completed" | "dimmed" | "hidden";
export interface PresentationOptions {
  mode?: (typeof modes)[number];
  theme?: (typeof themes)[number] | DiagramTheme;
  preset?: (typeof presets)[number];
  controls?: (typeof controls)[number];
  flowSelector?: (typeof flowSelectors)[number];
  flowSelectorThreshold?: number;
  toolbar?: ToolbarSelection;
  numbers?: boolean;
  step?: number;
}
export interface ExportOptions extends PresentationOptions {
  flow?: string;
  steps?: boolean;
  all?: boolean;
  title?: string;
}

// Only explicit values override defaults: false and an empty toolbar are meaningful.
export function resolvePresentation(...layers: (ExportOptions | undefined)[]): ExportOptions {
  const result: ExportOptions = {};
  for (const layer of layers)
    for (const [key, value] of Object.entries(layer ?? {}))
      if (value !== undefined) Object.assign(result, { [key]: value });
  return result;
}
export interface DiagramTheme {
  name: string;
  background: string;
  surface: string;
  text: string;
  line: string;
  active: string;
  fill: string;
  completed: string;
  badgeText: string;
  dim: number;
}
export const palettes: Record<(typeof themes)[number], DiagramTheme> = {
  light: {
    name: "light",
    background: "#ffffff",
    surface: "#ffffff",
    text: "#172f3b",
    line: "#79939f",
    active: "#00816a",
    fill: "#ddf7eb",
    completed: "#527597",
    badgeText: "#ffffff",
    dim: 0.28,
  },
  dark: {
    name: "dark",
    background: "#101e29",
    surface: "#1f3546",
    text: "#f0f8ff",
    line: "#9db6c6",
    active: "#56e5bd",
    fill: "#12493f",
    completed: "#9bbcfa",
    badgeText: "#091d24",
    dim: 0.37,
  },
  print: {
    name: "print",
    background: "#ffffff",
    surface: "#ffffff",
    text: "#000000",
    line: "#404040",
    active: "#000000",
    fill: "#eeeeee",
    completed: "#575757",
    badgeText: "#ffffff",
    dim: 0.4,
  },
};
export const paletteKeys = ["background", "surface", "text", "line", "active", "fill", "completed", "badgeText"] as const;

export function paletteVariables(theme: PresentationOptions["theme"] = "light") {
  const palette = typeof theme === "string" ? palettes[theme] : theme;
  return paletteKeys.map(key => `--paths-${key}:${palette[key]}`).join(";");
}

export interface Presentation {
  nodes: Record<string, State>;
  edges: Record<string, State>;
  fallback: State;
  theme: DiagramTheme;
  badges: { id: string; numbers: number[]; description: string }[];
  title: string;
  description: string;
  preset: (typeof presets)[number];
  legend: { number: number; id: string; text: string; state: State }[];
}
// All positions here are one-based; no step means a view of the entire path.
export function present(
  edges: Edges,
  flow: Flow | undefined,
  options: ExportOptions,
): Presentation {
  const { step, mode, theme = "light", preset = "diagram" } = options;
  const fallback: State = !flow
    ? "default"
    : mode === "isolate"
      ? "hidden"
      : "dimmed";
  const edgeStates: Record<string, State> = Object.create(null),
    nodes: Record<string, State> = Object.create(null);
  for (const [id, [a, b]] of Object.entries(edges)) {
    edgeStates[id] = fallback;
    nodes[a] = nodes[b] = fallback;
  }
  const badges = new Map<string, Presentation["badges"][number]>();
  const legend = (flow?.steps ?? []).map(({ id, text }, i) => {
    const number = i + 1;
    const state: State =
      step === undefined || step === number
        ? "active"
        : mode === "progress" && number < step
          ? "completed"
          : fallback;
    if (
      (state === "active" || state === "completed") &&
      Object.hasOwn(edges, id)
    ) {
      if (edgeStates[id] !== "active") edgeStates[id] = state;
      for (const node of edges[id])
        if (nodes[node] !== "active") nodes[node] = state;
      if (options.numbers || preset !== "diagram") {
        const badge = badges.get(id) ?? { id, numbers: [], description: "" };
        badge.numbers.push(number);
        badge.description +=
          (badge.description ? "\n" : "") + `${number}. ${text || id}`;
        badges.set(id, badge);
      }
    }
    return { id, text, number, state };
  });
  return {
    fallback,
    edges: edgeStates,
    nodes,
    theme: typeof theme === "string" ? palettes[theme] : theme,
    preset,
    badges: [...badges.values()],
    legend,
    title:
      (flow?.title || options.title || "Architecture overview") +
      (step && flow ? ` — Step ${step} of ${legend.length}` : ""),
    description: flow?.description || "",
  };
}
export function plans(
  edges: Edges,
  flows: Flow[],
  options: ExportOptions,
): Record<string, Presentation> {
  const result: Record<string, Presentation> = Object.create(null);
  if (options.all || !options.flow || options.flow === "overview")
    result.overview = present(edges, undefined, options);
  for (const c of flows) {
    if (!options.all && options.flow !== c.slug) continue;
    if (!options.steps) {
      result[c.slug] = present(edges, c, options);
      continue;
    }
    result[`${c.slug}/overview`] = present(edges, c, options);
    const width = Math.max(2, String(c.steps.length).length);
    for (const [i, s] of c.steps.entries()) {
      if (!Object.hasOwn(edges, s.id)) continue;
      const name = String(i + 1).padStart(width, "0");
      result[`${c.slug}/${name}-${s.id}`] = present(edges, c, {
        ...options,
        step: i + 1,
      });
    }
  }
  return result;
}
