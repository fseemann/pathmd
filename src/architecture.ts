import {
  SourceError,
  type DiagramModel,
  type DocumentModel,
  type Edges,
  type Step,
} from "./model";
import {
  diagnostic,
  suggest,
  formatDiagnostic,
  type Diagnostic,
} from "./diagnostics";
export interface Dependency {
  from: string;
  to: string;
  kind: "architecture" | "page" | "asset";
}
export interface Interaction extends Step {
  line: number;
  column: number;
}
export interface Diagram {
  id: string;
  path: string;
  line: number;
  definition: string;
  nodes: string[];
  connections: [string, string][];
  edges: Edges;
  edgeCount: number;
  cases: { slug: string; title: string; steps: Interaction[] }[];
}
export interface Architecture {
  documents: { path: string; title: string; output: string }[];
  diagrams: Diagram[];
  dependencies: Dependency[];
}
export interface Origin {
  path: string;
  line: number;
  definition: string;
  sourcePath: string;
  fenceLine: number;
  offset: number;
}
export class InvalidWiki extends Error {
  constructor(public diagnostics: Diagnostic[]) {
    super(
      diagnostics
        .filter((d) => d.severity === "error")
        .map(formatDiagnostic)
        .join("\n"),
    );
  }
}
export function summary(architecture: Architecture) {
  const { documents, diagrams } = architecture;
  return {
    pages: documents.length,
    diagrams: diagrams.length,
    useCases: diagrams.reduce((n, d) => n + d.cases.length, 0),
    edges: diagrams.reduce((n, d) => n + d.edgeCount, 0),
  };
}
export function matchNode({ diagrams }: Architecture, node: string) {
  return diagrams
    .filter((d) => d.nodes.includes(node))
    .map((d) => {
      const edges = Object.entries(d.edges).filter(([, ends]) =>
        ends.includes(node),
      );
      const ids = new Set(edges.map(([id]) => id));
      return {
        path: d.path,
        id: d.id,
        definition: d.definition,
        edges: Object.fromEntries(edges),
        useCases: d.cases
          .filter((c) => c.steps.some((s) => ids.has(s.id)))
          .map((c) => c.slug),
      };
    });
}
export function diagramError(error: unknown, origin: Origin) {
  const { sourcePath, fenceLine, path, offset } = origin;
  if (error instanceof SourceError) {
    if (error.inDiagram)
      return diagnostic(
        error.code,
        sourcePath,
        error.message,
        fenceLine + error.line,
        error.column,
      );
    const line = Math.max(1, error.line + offset);
    return diagnostic(
      error.code,
      path,
      error.message.replace(
        /missing edge ID at line \d+/,
        `missing edge ID at line ${line}`,
      ),
      line,
      error.column,
    );
  }
  const message = error instanceof Error ? error.message : String(error);
  const line = Number(
    message.match(/(?:parse|lexical) error on line (\d+)/i)?.[1] ?? 1,
  );
  return diagnostic(
    "P006",
    sourcePath,
    message.split("\n    at ")[0],
    fenceLine + line,
  );
}
export function addDiagram(
  architecture: Architecture,
  diagnostics: Diagnostic[],
  origin: Origin,
  doc: DocumentModel,
  model: DiagramModel,
) {
  const { path, line, definition, offset } = origin;
  const { edges, edgeCount } = model;
  const connections = model.graph?.connections ?? Object.values(edges);
  const nodes = model.graph?.nodes ?? [...new Set(connections.flat())];
  const lines = doc.source.split(/\r?\n/);
  const items = doc.items.filter(
    (i) => i.edge !== undefined && doc.headings[i.heading]?.title,
  );
  let index = 0;
  const cases = model.cases.map((c) => {
    let last: [string, string] | undefined;
    const steps = c.steps.map((step, i) => {
      const item = items[index++];
      const line = item.line + offset;
      const column = Math.max(
        1,
        lines[item.line - 1].indexOf("`" + step.id + "`") + 2,
      );
      const edge = Object.hasOwn(edges, step.id) ? edges[step.id] : undefined;
      if (!edge)
        diagnostics.push(
          diagnostic(
            "P001",
            path,
            `${c.title}: unknown edge ${step.id}`,
            line,
            column,
            suggest(step.id, Object.keys(edges)),
          ),
        );
      else if (last && !last.some((n) => edge.includes(n)))
        diagnostics.push(
          diagnostic(
            "P103",
            path,
            `${c.title}: disconnected steps ${c.steps[i - 1].id} and ${step.id}`,
            line,
            column,
          ),
        );
      last = edge;
      return { ...step, line, column };
    });
    return { ...c, steps };
  });
  architecture.diagrams.push({
    id: `${path}#L${line}`,
    path,
    line,
    definition,
    nodes,
    connections,
    edges,
    edgeCount,
    cases,
  });
}
// Usage is aggregated only across explicit references to one source fence.
export function lint(
  architecture: Architecture,
  locations: Map<string, NonNullable<DiagramModel["graph"]>["locations"]>,
  diagnostics: Diagnostic[],
) {
  const groups = new Map<string, Diagram[]>();
  for (const d of architecture.diagrams) {
    const group = groups.get(d.definition) ?? [];
    group.push(d);
    groups.set(d.definition, group);
  }
  for (const [id, instances] of groups) {
    const d = instances.find((x) => x.id === id);
    if (!d) continue;
    const cases = instances.flatMap((x) => x.cases);
    const used = new Set(cases.flatMap((c) => c.steps.map((s) => s.id)));
    if (!cases.length)
      diagnostics.push(
        diagnostic("P201", d.path, "No documented use cases", d.line),
      );
    for (const edge of Object.keys(d.edges))
      if (!used.has(edge)) {
        const spot = locations.get(id)?.[edge];
        diagnostics.push(
          diagnostic(
            "P101",
            d.path,
            `Unused edge ${edge}`,
            d.line + (spot?.line ?? 0),
            spot?.column ?? 1,
          ),
        );
      }
    // No implicit global entry point. Follow directed connections from documented first calls.
    const reachable = new Set<string>();
    for (const c of cases) {
      const first = c.steps[0]?.id;
      if (Object.hasOwn(d.edges, first)) reachable.add(d.edges[first][0]);
    }
    if (!reachable.size) continue;
    const outgoing = new Map<string, string[]>();
    for (const [a, b] of d.connections) {
      const list = outgoing.get(a) ?? [];
      list.push(b);
      outgoing.set(a, list);
    }
    for (const node of reachable)
      for (const next of outgoing.get(node) ?? []) reachable.add(next);
    for (const node of d.nodes)
      if (!reachable.has(node))
        diagnostics.push(
          diagnostic(
            "P102",
            d.path,
            `Node ${node} is unreachable from documented entry points`,
            d.line,
          ),
        );
  }
}
