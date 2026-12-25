import type { ExportOptions, PresentationOptions } from "./presentation";
import type { DiagramRenderer } from "./ports";
export interface Graph {
  nodes: string[];
  connections: [string, string][];
  locations: Record<string, { line: number; column: number }>;
}
export interface Step {
  id: string;
  text: string;
}
export interface Flow {
  description?: string;
  slug: string;
  title: string;
  steps: Step[];
}
export type Edges = Record<string, [from: string, to: string]>;
export interface RenderedDiagram {
  // Only explicitly named interactions may be referenced by steps.
  edges: Edges;
  graph?: Graph;
  edgeCount: number; // Includes anonymous connections shown in the overview.
  svg: string;
  images: Record<string, string>;
}
export interface DiagramModel extends RenderedDiagram {
  flows: Flow[];
}
export interface ViewerModel {
  flows: Flow[];
  edges: Edges;
  source?: string;
  flow?: string;
  presentation?: PresentationOptions;
}
export type RenderMode = "validate" | "interactive" | "snapshots";
export interface Span {
  start: number;
  end: number;
}
export interface DiagramBlock extends Span {
  slot: number;
  code: string;
}
export interface Heading extends Span {
  description?: string;
  title: string;
  level: number;
  anchor: string;
}
export interface Reference {
  href: string;
  architecture: boolean;
  slot: number;
  after: number;
  line: number;
  column: number;
}
export interface FlowStep {
  line: number;
  column: number;
  edge?: string;
  text: string;
}
export interface FlowBlock {
  marker: Span;
  column: number;
  title?: string;
  description?: string;
  malformed: boolean;
  list?: Span & { steps: FlowStep[] };
}
export interface DocumentModel {
  source: string;
  title: string;
  headings: Heading[];
  diagrams: DiagramBlock[];
  links: Reference[];
  flowBlocks: FlowBlock[];
}
export class SourceError extends Error {
  constructor(
    public code: string,
    message: string,
    public line = 1,
    public column = 1,
    public inDiagram = false,
  ) {
    super(message);
  }
}
export function readFlows(blocks: FlowBlock[]): Flow[] {
  const slugs = new Set<string>();
  return blocks.map(({ marker, column, title, malformed, list, description }) => {
    const error = (code: string, message: string) =>
      new SourceError(code, message, marker.start + 1, column);
    if (malformed)
      throw error("P008", 'Malformed flow marker; expected <!-- paths:flow --> or <!-- paths:flow "Flow name" -->');
    if (!title) throw error("P003", "Missing flow name; supply a name or a preceding heading");
    const slug = title.toLowerCase().replace(/[^a-z0-9]+/g, "-").replace(/^-|-$/g, "");
    if (!slug || slug === "overview" || slugs.has(slug))
      throw error("P003", `Invalid, reserved or duplicate flow slug: ${title}`);
    slugs.add(slug);
    if (!list)
      throw error("P008", `${title}: expected a top-level ordered or unordered list immediately after the flow marker`);
    const steps = list.steps.map(({ edge, text, line, column }) => {
      if (!edge?.trim())
        throw new SourceError("P004", `${title}: missing edge ID at line ${line}`, line, column);
      return { id: edge, text };
    });
    return { slug, title, steps, ...(description ? { description } : {}) };
  });
}
export async function readDiagram(
  doc: DocumentModel,
  renderer: DiagramRenderer,
  mode: RenderMode,
  scope: "standalone" | "fragment" = "standalone",
  presentation?: ExportOptions,
): Promise<DiagramModel> {
  const { diagrams } = doc;
  if (diagrams.length !== 1)
    throw new SourceError("P005", "Provide exactly one Mermaid flowchart");
  const flows = readFlows(doc.flowBlocks);
  if (!flows.length && scope === "standalone")
    throw new SourceError(
      "P005",
      "Expected a paths:flow marker and a list of steps starting with `edgeId`",
    );
  if (
    presentation?.flow !== undefined &&
    presentation.flow !== "overview"
  ) {
    const selected = flows.find((c) => c.slug === presentation.flow);
    if (!selected) throw Error(`Unknown flow: ${presentation.flow}`);
    if (presentation.step && presentation.step > selected.steps.length)
      throw Error(
        `Step out of range: ${presentation.step} (expected 1..${selected.steps.length})`,
      );
  }
  const result = await renderer.render({
    code: diagrams[0].code,
    flows,
    mode,
    presentation: {
      ...(presentation ?? { all: true }),
      title:
        doc.headings.find((h) => h.level === 1)?.title ??
        "Architecture overview",
    },
  });
  return { flows, ...result };
}
export async function compile(
  doc: DocumentModel,
  renderer: DiagramRenderer,
  mode: RenderMode,
  scope: "standalone" | "fragment" = "standalone",
  presentation?: ExportOptions,
) {
  const result = await readDiagram(doc, renderer, mode, scope, presentation);
  for (const [i, flow] of result.flows.entries())
    for (const [j, step] of flow.steps.entries())
      if (!Object.hasOwn(result.edges, step.id)) {
        const { line, column } = doc.flowBlocks[i].list!.steps[j];
        throw new SourceError("P001", `${flow.title}: unknown edge ${step.id}`, line, column);
      }
  return result;
}
