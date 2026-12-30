import { resolvePresentation, type ExportOptions, type PresentationOptions } from "./presentation";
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
  // Interactive output defers layout until a reader opens the page.
  code?: string;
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
  presentation?: PresentationOptions;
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
  presentation?: PresentationOptions;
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
  line?: number;
  column: number;
  title?: string;
  description?: string;
  malformed: boolean;
  list?: Span & { steps: FlowStep[] };
}
export interface DocumentModel {
  diagramErrors?: SourceError[];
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
  return blocks.map(({ marker, line, column, title, malformed, list, description }) => {
    const error = (code: string, message: string) =>
      new SourceError(code, message, line ?? marker.start + 1, column);
    if (malformed)
      throw error("P008", 'Malformed flow marker; expected <!-- pathmd:flow --> or <!-- pathmd:flow "Flow name" -->');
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
export function diagramSection<T extends DocumentModel>(doc: T, diagram: DiagramBlock, start: number, end: number) {
  return {
    ...doc,
    diagrams: [diagram],
    flowBlocks: doc.flowBlocks.filter(({ marker }) => marker.start >= start && marker.start < end),
  };
}

export async function readDiagram(
  doc: DocumentModel,
  renderer: DiagramRenderer,
  mode: RenderMode,
  presentation?: ExportOptions,
): Promise<DiagramModel> {
  const { diagrams } = doc;
  if (diagrams.length !== 1)
    throw new SourceError("P005", "Expected one Mermaid diagram per section");
  const flows = readFlows(doc.flowBlocks);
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
  presentation?: ExportOptions,
) {
  const result = await readDiagram(doc, renderer, mode, presentation);
  for (const [i, flow] of result.flows.entries())
    for (const [j, step] of flow.steps.entries())
      if (!Object.hasOwn(result.edges, step.id)) {
        const { line, column } = doc.flowBlocks[i].list!.steps[j];
        throw new SourceError("P001", `${flow.title}: unknown edge ${step.id}`, line, column);
      }
  return result;
}

export interface CompiledSection {
  doc: DocumentModel;
  model: DiagramModel;
  range: Span;
  presentation: ExportOptions;
}

export async function compileDocument(doc: DocumentModel, renderer: DiagramRenderer, mode: RenderMode, options: ExportOptions) {
  const { diagrams, flowBlocks } = doc;
  if (doc.diagramErrors?.length) throw doc.diagramErrors[0];
  if (!diagrams.length) throw new SourceError("P005", "Provide at least one Mermaid diagram");
  const multi = diagrams.length > 1;
  const orphan = flowBlocks[0];
  if (multi && orphan && orphan.marker.start < diagrams[0].start) {
    readFlows([orphan]);
    throw new SourceError("P005", "Flow has no preceding diagram", orphan.line ?? orphan.marker.start + 1, orphan.column);
  }
  const sections: CompiledSection[] = [];
  const length = doc.source.split(/\r?\n/).length;
  const selected = options.flow && options.flow !== "overview";
  for (const [i, diagram] of diagrams.entries()) {
    const range = { start: i ? diagram.start : 0, end: diagrams[i + 1]?.start ?? length };
    const part = diagramSection(doc, diagram, range.start, range.end);
    const matches = !multi || !selected || readFlows(part.flowBlocks).some(f => f.slug === options.flow);
    const settings = resolvePresentation(options, diagram.presentation);
    const presentation = matches ? settings : { ...settings, flow: "overview", step: undefined, steps: false };
    const model = await compile(part, renderer, mode, presentation);
    sections.push({ doc: part, model, range, presentation });
  }
  if (selected && !sections.some(s => s.presentation.flow === options.flow))
    throw Error(`Unknown flow: ${options.flow}`);
  return sections;
}
