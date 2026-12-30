import assert from "node:assert/strict";
import { mkdtempSync, readFileSync, rmSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { test } from "node:test";
import { documents } from "../src/adapters/files";
import { previewHost, servePreview } from "../src/adapters/preview";

test("preview expects the browser Host header with only non-default ports", () => {
  assert.equal(previewHost(80), "127.0.0.1");
  assert.equal(previewHost(8080), "127.0.0.1:8080");
});

test("publish creates nested output and preserves binary assets and the last good build", async () => {
  const dir = mkdtempSync(join(tmpdir(), "paths-publish-"));
  const root = join(dir, "wiki");
  const output = join(dir, "output");
  const image = Buffer.from([0, 255, 128]);
  try {
    const source = join(root, "nested/page.md");
    await documents.writeFiles(new Map([[source, "Résumé"]]));
    writeFileSync(join(root, "nested/a.png"), image);
    await documents.publish(root, output, async (site) => {
      await site.copy("nested/a.png");
      await site.write("pages/index.html", await documents.read(source));
    });
    await assert.rejects(
      documents.publish(root, output, (site) => site.write("../escape", "")),
      /Invalid output path/,
    );
    assert.deepEqual(readFileSync(join(output, "nested/a.png")), image);
    assert.equal(
      await documents.read(join(output, "pages/index.html")),
      "Résumé",
    );
  } finally {
    rmSync(dir, { recursive: true, force: true });
  }
});

test("preview serves typed assets, injects reload and reports page revisions", async () => {
  const root = mkdtempSync(join(tmpdir(), "paths-source-"));
  const server = await servePreview(root, 0, async (site) => {
    await documents.writeFiles(
      new Map([
        [join(site, "index.html"), "<meta charset=utf-8><main>Home</main>"],
        [join(site, "assets/app.css"), "body {}"],
        [join(site, "assets/icon.svg"), "<svg/>"],
      ]),
    );
    return { errors: [], changed: ["index.html"] };
  });
  try {
    const html = await (await fetch(server.url)).text();
    assert.match(
      html,
      /^<meta charset=utf-8><script>.*<\/script><main>Home<\/main>$/s,
    );
    const css = await fetch(server.url + "/assets/app.css");
    assert.match(css.headers.get("content-type")!, /^text\/css/);
    assert.equal(await css.text(), "body {}");
    const head = await fetch(server.url + "/assets/icon.svg", {
      method: "HEAD",
    });
    assert.equal(head.headers.get("content-type"), "image/svg+xml");
    assert.equal(await head.text(), "");
    const status = await fetch(server.url + "/.paths-preview");
    assert.deepEqual(await status.json(), { errors: [], generation: 1, revision: 1 });
  } finally {
    await server.stop();
    rmSync(root, { recursive: true, force: true });
  }
});
