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
export interface UseCase {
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
  cases: UseCase[];
}
export interface ViewerModel {
  cases: UseCase[];
  edges: Edges;
  source?: string;
  usecase?: string;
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
export interface NumberedItem {
  heading: number;
  list: number;
  line: number;
  edge?: string;
  text: string;
}
export interface DocumentModel {
  source: string;
  title: string;
  headings: Heading[];
  diagrams: DiagramBlock[];
  links: Reference[];
  items: NumberedItem[];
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
function scenarios(doc: DocumentModel) {
  const cases: UseCase[] = [];
  const lists = new Map<number, { hasEdge: boolean; missingLine?: number }>();
  let previous = -1;
  for (const item of doc.items) {
    const title = doc.headings[item.heading]?.title;
    if (!title) continue;
    const list = lists.get(item.list) ?? { hasEdge: false };
    lists.set(item.list, list);
    if (item.edge !== undefined) list.hasEdge = true;
    else list.missingLine ??= item.line;
    if (list.hasEdge && list.missingLine)
      throw new SourceError(
        "P004",
        `${title}: missing edge ID at line ${list.missingLine}`,
        list.missingLine,
      );
    if (item.edge === undefined) continue;
    if (previous !== item.heading) {
      previous = item.heading;
      const slug = title
        .toLowerCase()
        .replace(/[^a-z0-9]+/g, "-")
        .replace(/^-|-$/g, "");
      if (!slug || slug === "overview" || cases.some((c) => c.slug === slug))
        throw new SourceError(
          "P003",
          `invalid or duplicate use case: ${title}`,
          doc.headings[item.heading].start + 1,
        );
      const { description } = doc.headings[item.heading];
      cases.push({
        slug,
        title,
        steps: [],
        ...(description ? { description } : {}),
      });
    }
    cases.at(-1)!.steps.push({ id: item.edge, text: item.text });
  }
  return cases;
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
  const cases = scenarios(doc);
  if (!cases.length && scope === "standalone")
    throw new SourceError(
      "P005",
      "Expected ## heading and numbered steps starting with `edgeId`",
    );
  if (
    presentation?.usecase !== undefined &&
    presentation.usecase !== "overview"
  ) {
    const selected = cases.find((c) => c.slug === presentation.usecase);
    if (!selected) throw Error(`Unknown use case: ${presentation.usecase}`);
    if (presentation.step && presentation.step > selected.steps.length)
      throw Error(
        `Step out of range: ${presentation.step} (expected 1..${selected.steps.length})`,
      );
  }
  const result = await renderer.render({
    code: diagrams[0].code,
    cases,
    mode,
    presentation: {
      ...(presentation ?? { all: true }),
      title:
        doc.headings.find((h) => h.level === 1)?.title ??
        "Architecture overview",
    },
  });
  return { cases, ...result };
}
export async function compile(
  doc: DocumentModel,
  renderer: DiagramRenderer,
  mode: RenderMode,
  scope: "standalone" | "fragment" = "standalone",
  presentation?: ExportOptions,
) {
  const result = await readDiagram(doc, renderer, mode, scope, presentation);
  for (const c of result.cases)
    for (const step of c.steps)
      if (!Object.hasOwn(result.edges, step.id))
        throw Error(`${c.title}: unknown edge ${step.id}`);
  return result;
}
