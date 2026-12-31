import { join } from "node:path";
import { parseArgs } from "node:util";
import { loadDocument } from "./document";
import { renderDocument } from "./html";
import { buildWiki } from "./wiki";
import { projectConfigNames, userConfigPaths } from "./config";
import { parsePresentation, presentationFlags } from "./options";
import type { PresentationOptions } from "./presentation";
import type {
  Services,
  PreviewTransport,
  PreviewUpdate,
  ParsedDocument,
} from "./ports";
import { compileDocument, type RenderedDiagram } from "./model";
import { InvalidWiki } from "./architecture";
import { formatDiagnostic } from "./diagnostics";

// A generation owns only the entries it used. Failures never replace the last
// published revision. In interactive mode the SVG depends on code, not steps.
interface Generation {
  parsed: Map<string, ParsedDocument>;
  diagrams: Map<string, RenderedDiagram>;
  sources: Map<string, string>;
  assets: Map<string, string>;
  widgets: Map<string, string>;
}
function generation(): Generation {
  return {
    parsed: new Map(),
    diagrams: new Map(),
    sources: new Map(),
    assets: new Map(),
    widgets: new Map(),
  };
}
export function previewBuild(
  root: string,
  services: Services,
  presentation?: PresentationOptions,
) {
  const { documents, markdown, diagrams } = services;
  root = documents.canonicalRoot(root);
  let previous = generation();
  let navigation = "";
  return async (output: string): Promise<PreviewUpdate> => {
    const next = generation();
    const cached: Services = {
      ...services,
      markdown: {
        parse(source) {
          const hit = next.parsed.get(source) ?? previous.parsed.get(source);
          if (hit) {
            next.parsed.set(source, hit);
            return hit;
          }
          const parsed = markdown.parse(source);
          const bodies = new Map<string, string>();
          const doc: ParsedDocument = {
            ...parsed,
            html(options) {
              const key = JSON.stringify([
                options?.anchors,
                [...(options?.embeds ?? [])],
                [...(options?.links ?? [])],
              ]);
              if (!bodies.has(key)) {
                bodies.clear();
                bodies.set(key, parsed.html(options));
              }
              return bodies.get(key)!;
            },
          };
          next.parsed.set(source, doc);
          return doc;
        },
      },
      diagrams: {
        async render(input) {
          const result =
            next.diagrams.get(input.code) ??
            previous.diagrams.get(input.code) ??
            (await diagrams.render(input));
          next.diagrams.set(input.code, result);
          return result;
        },
      },
      documents: {
        ...documents,
        async read(path) {
          const text = await documents.read(path);
          next.sources.set(path, text);
          return text;
        },
        async publish(root, output, generate) {
          return documents.publish(root, output, (site) =>
            generate({
              async write(path, body) {
                if (path.endsWith(".widget.html")) next.widgets.set(path, body);
                await site.write(path, body);
              },
              async copy(path) {
                next.assets.set(
                  path,
                  documents.revision?.(join(root, path)) ?? "",
                );
                await site.copy(path);
              },
            }),
          );
        },
      },
    };
    try {
      const { architecture } = await buildWiki(
        { root, output, check: false, format: "html", presentation },
        cached,
      );
      const nav = JSON.stringify(architecture.documents);
      const changed = new Set<string>();
      for (const [file, body] of next.widgets)
        if (previous.widgets.get(file) !== body) changed.add(file);
      for (const file of previous.widgets.keys())
        if (!next.widgets.has(file)) changed.add(file);
      const modified = (path: string) =>
        previous.sources.get(join(root, path)) !==
        next.sources.get(join(root, path));
      const defaultsChanged = projectConfigNames.some(modified) ||
        userConfigPaths().some(path => previous.sources.get(path) !== next.sources.get(path));
      for (const page of architecture.documents) {
        if (
          defaultsChanged ||
          modified(page.path) ||
          architecture.dependencies.some(
            (dep) =>
              dep.from === page.path &&
              (dep.kind === "architecture"
                ? modified(dep.to)
                : dep.kind === "asset" &&
                  next.assets.get(dep.to) !== previous.assets.get(dep.to)),
          )
        )
          changed.add(page.output);
      }
      const all = navigation !== nav;
      navigation = nav;
      previous = next;
      return { errors: [], changed: all ? ["*"] : [...changed] };
    } catch (error) {
      return {
        changed: [],
        errors:
          error instanceof InvalidWiki
            ? error.diagnostics
                .filter((d) => d.severity === "error")
                .map(formatDiagnostic)
            : [(error as Error).message],
      };
    }
  };
}
export async function serve(
  args: string[],
  services: Services,
  transport: PreviewTransport,
) {
  const { values, positionals } = parseArgs({
    args,
    allowPositionals: true,
    options: {
      ...presentationFlags,
      port: { type: "string", default: "3000" },
    },
  });
  const port = Number(values.port);
  if (positionals.length > 1 || !/^\d+$/.test(values.port) || port > 65535)
    throw Error("Expected serve [INPUT.md|DIRECTORY] [--port 0..65535]");
  const presentation = parsePresentation(values, true);
  const root = services.documents.canonicalRoot(positionals[0] ?? ".");
  const directory = services.documents.isDirectory(root);
  if (!directory && (!/\.md$/i.test(root) || !services.documents.isFile?.(root)))
    throw Error("Expected a Markdown file or directory");
  const generate = directory
    ? previewBuild(root, services, presentation)
    : async (output: string) => {
        if (!services.documents.isFile?.(root)) throw Error(`Missing file: ${root}`);
        const { doc, presentation: settings } = await loadDocument(root, services, presentation);
        // A draft can be plain Markdown before the first diagram is added.
        const sections = doc.diagrams.length || doc.diagramErrors?.length || doc.flowBlocks.length
          ? await compileDocument(doc, services.diagrams, "interactive", settings)
          : [];
        const html = await renderDocument(doc, sections, services.viewer, false, settings.theme);
        await services.documents.publish(root, output, site => site.write("index.html", html));
        return { errors: [], changed: ["index.html"] };
      };
  const server = await transport.start(root, port, async (output) => {
    const result = await generate(output);
    for (const error of result.errors) console.error(error);
    return result;
  });
  console.log(`pathmd preview: ${server.url}`);
  let stopping = false;
  const stop = async () => {
    if (stopping) return;
    stopping = true;
    await server.stop();
  };
  process.once("SIGINT", stop);
  process.once("SIGTERM", stop);
}
