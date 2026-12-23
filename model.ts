import type { DiagramRenderer } from "./ports";
export interface Step {
  id: string;
  text: string;
}
export interface UseCase {
  slug: string;
  title: string;
  steps: Step[];
}
export type Edges = Record<string, [from: string, to: string]>;
export interface RenderedDiagram {
  // Only explicitly named interactions may be referenced by steps.
  edges: Edges;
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
  title: string;
  level: number;
  anchor: string;
}
export interface Reference {
  href: string;
  architecture: boolean;
  slot: number;
  after: number;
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
      throw Error(`${title}: missing edge ID at line ${list.missingLine}`);
    if (item.edge === undefined) continue;
    if (previous !== item.heading) {
      previous = item.heading;
      const slug = title
        .toLowerCase()
        .replace(/[^a-z0-9]+/g, "-")
        .replace(/^-|-$/g, "");
      if (!slug || slug === "overview" || cases.some((c) => c.slug === slug))
        throw Error(`invalid or duplicate use case: ${title}`);
      cases.push({ slug, title, steps: [] });
    }
    cases.at(-1)!.steps.push({ id: item.edge, text: item.text });
  }
  return cases;
}
export async function compile(
  doc: DocumentModel,
  renderer: DiagramRenderer,
  mode: RenderMode,
  scope: "standalone" | "fragment" = "standalone",
): Promise<DiagramModel> {
  const { diagrams } = doc;
  if (diagrams.length !== 1)
    throw Error("Provide exactly one Mermaid flowchart");
  const cases = scenarios(doc);
  if (!cases.length && scope === "standalone")
    throw Error(
      "Expected ## heading and numbered steps starting with `edgeId`",
    );
  const result = await renderer.render({ code: diagrams[0].code, cases, mode });
  for (const c of cases)
    for (const step of c.steps)
      if (!Object.hasOwn(result.edges, step.id))
        throw Error(`${c.title}: unknown edge ${step.id}`);
  return { cases, ...result };
}
