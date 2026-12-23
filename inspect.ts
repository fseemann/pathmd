import { parseArgs } from "node:util";
import type { Services } from "./ports";
import { buildWiki } from "./wiki";
import { matchNode, summary, type Architecture } from "./architecture";
import { diagnostic, type Diagnostic } from "./diagnostics";
import { report } from "./reports";

export async function inspect(args: string[], services: Services) {
  const [command, ...rest] = args;
  const { positionals, values } = parseArgs({
    args: rest,
    allowPositionals: true,
    options: {
      format: { type: "string", default: "text" },
      strict: { type: "boolean" },
      node: { type: "string" },
      ignore: { type: "string", multiple: true },
    },
  });
  const [root] = positionals;
  const { format, node } = values;
  if (
    !root ||
    positionals.length !== 1 ||
    !["text", "json"].includes(format) ||
    (node !== undefined && (command !== "inspect" || !node))
  )
    throw Error(`Expected ${command} INPUT.md|DIRECTORY [--format text|json]`);
  const ignore = new Set(values.ignore?.flatMap((v) => v.split(",")));
  for (const code of ignore)
    if (!["P101", "P102", "P103", "P201"].includes(code))
      throw Error(`Cannot ignore ${code}`);
  let architecture: Architecture = {
    documents: [],
    diagrams: [],
    dependencies: [],
  };
  let diagnostics: Diagnostic[] = [];
  try {
    ({ architecture, diagnostics } = await buildWiki(
      {
        root,
        check: true,
        output: "",
        format: "html",
        single: !services.documents.isDirectory(root),
        allowMultiple: command === "inspect",
      },
      services,
    ));
  } catch (error) {
    diagnostics = [diagnostic("P008", root, (error as Error).message)];
  }
  const result = report(
    diagnostics.filter((d) => !ignore.has(d.code)),
    values.strict ?? false,
    format === "json" ? "json" : "text",
    summary(architecture),
  );
  if (command === "inspect") {
    const matches = node ? matchNode(architecture, node) : undefined;
    if (format === "json")
      return {
        ...result,
        stdout: JSON.stringify(
          { ...JSON.parse(result.stdout), architecture, matches },
          null,
          2,
        ),
      };
    const rows = matches
      ? matches.map(
          (m) =>
            `${m.id}  ${Object.keys(m.edges).join(", ")}  [${m.useCases.join(", ")}]`,
        )
      : architecture.diagrams.map(
          (d) =>
            `${d.id}${d.definition !== d.id ? " → " + d.definition : ""}  ${d.nodes.length} nodes, ${d.edgeCount} edges  [${d.cases.map((c) => c.title).join(", ")}]`,
        );
    result.stdout = [
      result.stdout,
      ...rows,
      ...(matches?.length === 0 ? [`No diagrams contain node ${node}`] : []),
    ]
      .filter(Boolean)
      .join("\n");
  }
  return result;
}
