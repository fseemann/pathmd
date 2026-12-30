import { documents } from "./files";
import { userConfigPath } from "../config";
import { previewClient } from "./preview-client";
import { lstatSync, mkdtempSync, realpathSync, rmSync } from "node:fs";
import { tmpdir } from "node:os";
import { join, relative, sep } from "node:path";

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
      return stat.isFile() ? Bun.file(file) : undefined;
    if (!stat.isDirectory()) return;
  }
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
    function snapshot() {
      try {
        const user = userConfigPath();
        return JSON.stringify([
          documents.isFile?.(user) ? documents.revision!(user) : null,
          documents.list(root).map((path) => [path, documents.revision!(join(root, path))]),
        ]);
      } catch {
        return undefined;
      }
    }
    let seen = snapshot();
    await rebuild();
    const server = Bun.serve({
      hostname: "127.0.0.1",
      port,
      development: false,
      async fetch(request, host) {
        if (request.headers.get("host") !== host.url.host)
          return new Response(null, { status: 403 });
        if (!["GET", "HEAD"].includes(request.method))
          return new Response(null, { status: 405 });
        const headers = {
          "Cache-Control": "no-store",
          "X-Content-Type-Options": "nosniff",
        };
        try {
          const url = new URL(request.url);
          if (url.pathname === "/.paths-preview") {
            return Response.json(
              {
                errors,
                generation,
                revision: revision(
                  url.searchParams.get("page") ?? "index.html",
                ),
              },
              { headers },
            );
          }
          const path =
            decodeURIComponent(url.pathname.slice(1)) || "index.html";
          const file = published(output, path);
          if (path.endsWith(".html") && (file || path === "index.html")) {
            const version = revision(path);
            const snapshotGeneration = generation;
            const html = file
              ? await file.text()
              : "<!doctype html><html><meta charset=utf-8><title>Paths preview</title><body>Waiting for index.html</body></html>";
            const script = `<script>(${previewClient.toString()})(${version},${snapshotGeneration})</script>`;
            // Install before the viewer reads its initial settings, after charset.
            const offset =
              /<meta charset=[^>]+>/i.exec(html) ??
              /<!doctype html>/i.exec(html);
            const at = offset ? offset.index + offset[0].length : 0;
            return new Response(html.slice(0, at) + script + html.slice(at), {
              headers: {
                ...headers,
                "Content-Type": "text/html; charset=utf-8",
              },
            });
          }
          if (file) return new Response(file, { headers });
        } catch {
          /* Invalid encoding or inaccessible path. */
        }
        return new Response(null, { status: 404, headers });
      },
    });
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
      url: server.url.origin,
      async stop() {
        clearInterval(timer);
        await server.stop(true);
        await running;
        cleanup();
      },
    };
  } catch (error) {
    cleanup();
    throw error;
  }
}
