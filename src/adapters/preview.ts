import { documents } from "./files";
import { projectConfigNames, userConfigPaths } from "../config";
import { previewClient } from "./preview-client";
import {
  createReadStream,
  lstatSync,
  mkdtempSync,
  realpathSync,
  rmSync,
} from "node:fs";
import { tmpdir } from "node:os";
import { createServer } from "node:http";
import { readFile } from "node:fs/promises";
import { dirname, extname, join, relative, sep } from "node:path";

const mime: Record<string, string> = {
  apng: "image/apng",
  avi: "video/x-msvideo",
  avif: "image/avif",
  bmp: "image/x-ms-bmp",
  css: "text/css;charset=utf-8",
  csv: "text/csv",
  eot: "application/vnd.ms-fontobject",
  flac: "audio/x-flac",
  gif: "image/gif",
  gz: "application/gzip",
  htm: "text/html;charset=utf-8",
  html: "text/html;charset=utf-8",
  ico: "image/x-icon",
  jpeg: "image/jpeg",
  jpg: "image/jpeg",
  js: "text/javascript;charset=utf-8",
  json: "application/json;charset=utf-8",
  m4a: "audio/x-m4a",
  m4v: "video/x-m4v",
  map: "application/json;charset=utf-8",
  md: "text/markdown",
  mjs: "text/javascript;charset=utf-8",
  mov: "video/quicktime",
  mp3: "audio/mpeg",
  mp4: "video/mp4",
  mpeg: "video/mpeg",
  ogg: "audio/ogg",
  ogv: "video/ogg",
  opus: "audio/ogg",
  otf: "font/otf",
  pdf: "application/pdf",
  png: "image/png",
  svg: "image/svg+xml",
  tif: "image/tiff",
  tiff: "image/tiff",
  ttf: "font/ttf",
  txt: "text/plain;charset=utf-8",
  vtt: "text/vtt",
  wasm: "application/wasm",
  wav: "audio/x-wav",
  weba: "audio/webm",
  webm: "video/webm",
  webmanifest: "application/manifest+json",
  webp: "image/webp",
  woff: "font/woff",
  woff2: "font/woff2",
  xml: "application/xml",
  yaml: "text/yaml",
  yml: "text/yaml",
  zip: "application/zip",
};

function published(output: string, path: string) {
  let file = output;
  if (!lstatSync(file, { throwIfNoEntry: false })?.isDirectory()) return;
  const parts = path.split("/");
  for (const [i, part] of parts.entries()) {
    if (
      !part ||
      part.startsWith(".") ||
      part === "node_modules" ||
      /[\\\0]/.test(part)
    )
      return;
    file = join(file, part);
    const stat = lstatSync(file, { throwIfNoEntry: false });
    if (!stat || stat.isSymbolicLink()) return;
    if (i === parts.length - 1)
      return stat.isFile() ? { file, size: stat.size } : undefined;
    if (!stat.isDirectory()) return;
  }
}

export function previewHost(port: number) {
  return new URL(`http://127.0.0.1:${port}`).host;
}

export async function servePreview(
  root: string,
  port: number,
  generate: (
    output: string,
  ) => Promise<{ errors: string[]; changed: string[] }>,
): Promise<{ url: string; stop(): Promise<void> }> {
  root = realpathSync(root);
  const temp = realpathSync(tmpdir());
  const rel = relative(root, temp);
  if (rel !== ".." && !rel.startsWith(".." + sep))
    throw Error("Set TMPDIR outside the wiki");
  const workspace = mkdtempSync(join(temp, "paths-preview-"));
  const output = join(workspace, "site");
  const cleanup = () => rmSync(workspace, { recursive: true, force: true });
  try {
    let errors: string[] = [];
    let generation = 0;
    const versions = new Map<string, number>();
    const revision = (page: string) =>
      versions.get(page) ?? versions.get("*") ?? 0;
    async function rebuild() {
      try {
        const result = await generate(output);
        errors = result.errors;
        if (errors.length) return;
        generation++;
        if (result.changed.includes("*")) versions.clear();
        for (const page of result.changed) versions.set(page, generation);
      } catch (error) {
        errors = [error instanceof Error ? error.message : String(error)];
      }
    }
    // Compare inventory metadata, not file contents. Covers atomic saves, new
    // subdirectories and deletions without following links or watching deps.
    const watched = documents.isFile?.(root)
      ? [root, ...projectConfigNames.map(name => join(dirname(root), name))]
      : undefined;
    function snapshot() {
      try {
        return JSON.stringify([
          [...userConfigPaths(), ...(watched ?? [])].map(path => documents.isFile?.(path) ? documents.revision!(path) : null),
          watched ? [] : documents
            .list(root)
            .map((path) => [path, documents.revision!(join(root, path))]),
        ]);
      } catch {
        return undefined;
      }
    }
    let seen = snapshot();
    await rebuild();
    let host: string;
    const server = createServer(async (request, response) => {
      if (request.headers.host !== host) {
        response.writeHead(403).end();
        return;
      }
      if (request.method !== "GET" && request.method !== "HEAD") {
        response.writeHead(405).end();
        return;
      }
      response.setHeader("Cache-Control", "no-store");
      response.setHeader("X-Content-Type-Options", "nosniff");
      try {
        const url = new URL(request.url!, `http://${host}`);
        if (url.pathname === "/.paths-preview") {
          const page = url.searchParams.get("page") ?? "index.html";
          response.setHeader("Content-Type", "application/json");
          response.end(JSON.stringify({ errors, generation, revision: revision(page) }));
          return;
        }
        const path = decodeURIComponent(url.pathname.slice(1)) || "index.html";
        const asset = published(output, path);
        if (path.endsWith(".html") && (asset || path === "index.html")) {
          const version = revision(path);
          const snapshotGeneration = generation;
          const html = asset
            ? await readFile(asset.file, "utf8")
            : "<!doctype html><html><meta charset=utf-8><title>pathmd preview</title><body>Waiting for index.html</body></html>";
          const script = `<script>(${previewClient.toString()})(${version},${snapshotGeneration})</script>`;
          // Install before the viewer reads its initial settings, after charset.
          const offset =
            /<meta charset=[^>]+>/i.exec(html) ?? /<!doctype html>/i.exec(html);
          const at = offset ? offset.index + offset[0].length : 0;
          response.setHeader("Content-Type", "text/html; charset=utf-8");
          response.end(html.slice(0, at) + script + html.slice(at));
          return;
        }
        if (asset) {
          const extension = extname(path).slice(1).toLowerCase();
          response.setHeader(
            "Content-Type",
            Object.hasOwn(mime, extension)
              ? mime[extension]
              : "application/octet-stream",
          );
          response.setHeader("Content-Length", asset.size);
          if (request.method === "HEAD") {
            response.end();
            return;
          }
          const stream = createReadStream(asset.file);
          stream.on("error", () => response.destroy());
          response.on("close", () => stream.destroy());
          stream.pipe(response);
          return;
        }
      } catch {
        /* Invalid encoding or inaccessible path. */
      }
      response.writeHead(404).end();
    });
    await new Promise<void>((resolve, reject) => {
      server.once("error", reject);
      server.listen(port, "127.0.0.1", () => {
        server.off("error", reject);
        resolve();
      });
    });
    const address = server.address();
    if (!address || typeof address === "string")
      throw Error("Missing preview address");
    host = previewHost(address.port);
    let running: Promise<void> | undefined;
    let dirty = false;
    const timer = setInterval(() => {
      if (running) return;
      const next = snapshot();
      if (next !== seen) {
        seen = next;
        dirty = true;
      } else if (dirty) {
        dirty = false;
        running = rebuild().finally(() => {
          running = undefined;
        });
      }
    }, 100);
    return {
      url: `http://${host}`,
      async stop() {
        clearInterval(timer);
        await new Promise<void>((resolve) => {
          server.close(() => resolve());
          server.closeAllConnections();
        });
        await running;
        cleanup();
      },
    };
  } catch (error) {
    cleanup();
    throw error;
  }
}
