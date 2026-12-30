import { afterEach, expect, test } from "bun:test";
import { mkdtempSync, rmSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { build } from "../src/build";

let root: string;
afterEach(() => rmSync(root, { recursive: true, force: true }));

async function fixture(files: Record<string, string>) {
  root = mkdtempSync(join(tmpdir(), "paths-links-"));
  const src = join(root, "src");
  for (const [path, content] of Object.entries(files))
    await Bun.write(join(src, path), content);
  return async (format: string) => {
    const out = join(root, format);
    await build(["build", src, "--format", format, "--out", out]);
    return (path: string) => Bun.file(join(out, path));
  };
}

test("a shared diagram immediately before a fence renders first and once", async () => {
  const render = await fixture({
    "map.md": "```mermaid\nflowchart LR\n A shared@--> B\n```",
    "index.md": [
      "[System architecture](map.md)",
      "```mermaid",
      "flowchart LR",
      " X local@--> Y",
      "```",
      "",
      "## Local flow",
      "",
      "<!-- paths:flow -->",
      "1. `local` Follow the local edge.",
    ].join("\n"),
  });
  const html = await render("html");
  const page = await html("index.html").text();
  expect([...page.matchAll(/<iframe [^>]*src="([^"]+)"/g)].map(m => m[1])).toEqual([
    "index.widget.html", "index-2.widget.html",
  ]);
  // Interactive widgets carry edge metadata, not pre-rendered SVG paths.
  const widgetEdges = async (name: string) => {
    const body = await html(name).text();
    return JSON.parse(body.match(/id="model">(.*?)<\/script>/s)![1]).edges;
  };
  expect(await widgetEdges("index.widget.html")).toEqual({ shared: ["A", "B"] });
  expect(await widgetEdges("index-2.widget.html")).toEqual({ local: ["X", "Y"] });
  const wiki = await render("github-markdown");
  expect(await wiki("index.md").text()).toMatch(
    /index-assets\/overview.svg[\s\S]*index-2-assets\/local-flow.svg/,
  );
}, 60000);

test("promoted nested homepage rebases images and downloads with URL suffixes", async () => {
  const render = await fixture({
    "docs/start.md": "![Logo](my%20logo.svg?v=2#mark) [Guide](../guide.pdf#page=3)",
    "docs/my logo.svg": "<svg/>",
    "guide.pdf": "guide",
  });
  const html = await render("html");
  const page = await html("index.html").text();
  expect(page.match(/<img [^>]*src="([^"]+)"/)?.[1]).toBe("docs/my%20logo.svg?v=2#mark");
  expect(page.match(/href="([^"]+)">Guide</)?.[1]).toBe("guide.pdf#page=3");
});

test("page builds copy referenced assets in addition to the allowlist", async () => {
  const render = await fixture({
    "Home.md": "[Data](files/data.json?v=1) [Download](files/archive.zip)",
    "files/data.json": "{}",
    "files/archive.zip": "archive",
    "unused.json": "[]",
    "unused.txt": "text",
  });
  for (const format of ["html", "github-markdown"]) {
    const output = await render(format);
    expect(await output("files/data.json").exists()).toBe(true);
    expect(await output("files/data.json").text()).toBe("{}");
    expect(await output("files/archive.zip").text()).toBe("archive");
    expect(await output("unused.json").exists()).toBe(false);
    expect(await output("unused.txt").text()).toBe("text");
  }
});