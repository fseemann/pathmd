import { dirname } from "node:path";
import { ProjectConfigError, projectOptions } from "./config";
import type { Services } from "./ports";
import { resolvePresentation, type PresentationOptions } from "./presentation";

export async function loadDocument(
  file: string,
  { documents, markdown }: Services,
  cli: PresentationOptions,
) {
  const project = await projectOptions(documents, dirname(file)).catch(error => {
    if (error instanceof ProjectConfigError) throw Error(`${error.file}:${error.line}:${error.column}: ${error.message}`);
    throw error;
  });
  const presentation = resolvePresentation(project, cli);
  const doc = markdown.parse(await documents.read(file));
  return { doc, presentation };
}
