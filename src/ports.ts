import type {
  DocumentModel,
  Flow,
  RenderedDiagram,
  RenderMode,
} from "./model";
import type { ExportOptions } from "./presentation";
export interface MarkupOptions {
  embeds?: ReadonlyMap<number, string>;
  links?: ReadonlyMap<number, string>;
  anchors?: boolean;
  flowLinks?: ReadonlyMap<number, string>;
}
export interface ParsedDocument extends DocumentModel {
  html(options?: MarkupOptions): string;
}
export interface Markdown {
  parse(source: string): ParsedDocument;
}
// A missing renderer affects the entire build, not a particular diagram.
export class RendererUnavailable extends Error {}
export interface DiagramRenderer {
  render(input: {
    code: string;
    flows: Flow[];
    mode: RenderMode;
    presentation?: ExportOptions;
  }): Promise<RenderedDiagram>;
}
export interface ViewerAssets {
  load(): Promise<{ css: string; script: string }>;
}
export interface SiteWriter {
  write(path: string, body: string): Promise<void>;
  copy(path: string): Promise<void>;
}
export interface PreviewUpdate {
  errors: string[];
  changed: string[];
}
export interface PreviewServer {
  url: string;
  stop(): Promise<void>;
}
export interface PreviewTransport {
  start(
    root: string,
    port: number,
    generate: (output: string) => Promise<PreviewUpdate>,
  ): Promise<PreviewServer>;
}
export interface DocumentStore {
  revision?(path: string): string;
  canonicalRoot(path: string): string;
  isDirectory(path: string): boolean;
  isFile?(path: string): boolean;
  read(path: string): Promise<string>;
  list(root: string): string[];
  writeFiles(files: ReadonlyMap<string, string>, input?: string): Promise<void>;
  // Only commit the staged tree when generate completes successfully.
  publish(
    root: string,
    output: string,
    generate: (site: SiteWriter) => Promise<void>,
  ): Promise<void>;
}
export interface Playground {
  preview(markdown: string): string;
  page(model: {
    flows: Flow[];
    inspection: string;
    diagnostics: string;
    ok: string;
    error: string;
    wiki: string;
    source: string;
  }): string;
}
export interface WikiNavigation {
  script(): string;
}
export interface Services {
  navigation: WikiNavigation;
  documents: DocumentStore;
  diagrams: DiagramRenderer;
  markdown: Markdown;
  viewer: ViewerAssets;
}
