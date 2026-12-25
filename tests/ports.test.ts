import { startViewer, type Selection } from "../src/viewer";
import { mkdtempSync, symlinkSync, unlinkSync, rmSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { runtime } from "../src/runtime";
import { test, expect } from "bun:test";
import { compile } from "../src/model";
import { buildWiki } from "../src/wiki";
import { markdown } from "../src/adapters/markdown";
import type { DiagramRenderer, DocumentStore, SiteWriter } from "../src/ports";

const source =
  "```mermaid\nflowchart LR\n A go@--> B\n```\n\n## Start\n\n<!-- paths:flow -->\n1. `go` Run.";
const diagrams: DiagramRenderer = {
  async render({ code, mode, flows }) {
    expect(code).toContain("go@-->");
    expect(mode).toBe("interactive");
    expect(flows[0].steps).toEqual([{ id: "go", text: "Run." }]);
    return {
      edgeCount: 1,
      edges: { go: ["A", "B"] },
      svg: "<svg/>",
      images: {},
    };
  },
};
test("compiler checks renderer endpoints without browser, disk or parser tokens", async () => {
  const doc = markdown.parse(source);
  const model = await compile(doc, diagrams, "interactive");
  expect(model.edges.go).toEqual(["A", "B"]);
  expect(JSON.parse(JSON.stringify(model))).toEqual(model);
  await expect(
    compile(
      doc,
      {
        async render() {
          return { edgeCount: 0, edges: {}, svg: "", images: {} };
        },
      },
      "validate",
    ),
  ).rejects.toThrow("unknown edge go");
});
test("build and validate a wiki entirely through in-memory ports", async () => {
  const files = new Map([
    ["index.md", source + "\n\n[Read](guide.md)"],
    ["guide.md", "# Guide"],
  ]);
  const output = new Map<string, string>();
  let published = 0;
  const writer: SiteWriter = {
    async write(path, text) {
      output.set(path, text);
    },
    async copy() {
      throw Error("unexpected asset");
    },
  };
  const documents: DocumentStore = {
    canonicalRoot: (path) => path,
    isDirectory: () => true,
    list: () => [...files.keys()],
    async read(path) {
      return files.get(path)!;
    },
    async publish(root, out, generate) {
      published++;
      await generate(writer);
    },
    async writeFiles() {
      throw Error("unexpected standalone write");
    },
  };
  const services = {
    navigation: { script: () => "" },
    documents,
    markdown,
    diagrams,
    viewer: {
      async load() {
        return { css: "", script: "viewer()" };
      },
    },
  };
  const request = {
    root: ".",
    output: "site",
    format: "html" as const,
    check: false,
  };
  await buildWiki(request, services);
  expect(output.get("index.html")).toContain('href="guide.html"');
  expect(output.get("index.widget.html")).toContain("viewer()");
  await buildWiki(
    { ...request, check: true },
    {
      ...services,
      diagrams: {
        async render({ mode }) {
          expect(mode).toBe("validate");
          return {
            edgeCount: 1,
            edges: { go: ["A", "B"] },
            svg: "",
            images: {},
          };
        },
      },
    },
  );
  expect(published).toBe(1);
});

test("step selection and reset are independent of React and the DOM", () => {
  const states: Selection[] = [];
  const model: import("../src/model").ViewerModel = {
    flows: [
      {
        title: "Start",
        slug: "start",
        steps: [
          { id: "go", text: "Send" },
          { id: "save", text: "Store" },
        ],
      },
    ],
    edges: { go: ["A", "B"], save: ["B", "C"] },
  };
  const actions = startViewer(
    model,
    {
      render(state) {
        states.push(state);
      },
    },
    { step: 2 },
  );
  expect([...states.at(-1)!.nodes]).toEqual(["B", "C"]);
  actions.move(-1);
  expect([...states.at(-1)!.ids]).toEqual(["go"]);
  actions.select(-1);
  expect([...states.at(-1)!.ids]).toEqual(["go", "save"]);
  actions.choose(-1);
  expect(states.at(-1)!.nodes.size).toBe(0);
});
test("rendering with rewritten links and anchors does not change the source document", () => {
  const doc = markdown.parse("# Guide\n\n[Read](other.md)");
  const plain = doc.html();
  const result = doc.html({
    anchors: true,
    links: new Map([[0, "other.html"]]),
  });
  expect(result).toContain('id="guide"');
  expect(result).toContain('href="other.html"');
  expect(doc.html()).toBe(plain);
});
test("application and templates have no direct library, DOM or file access", async () => {
  const project = join(import.meta.dir, "..");
  const files = [
    ...new Bun.Glob("src/**/*.{ts,tsx,html,js}").scanSync(project),
  ].filter((name) => !name.startsWith("src/adapters/"));
  expect(files).toContain("src/model.ts");
  for (const name of [...files, "index.ts", "scripts/playground.ts"]) {
    const text = await Bun.file(join(project, name)).text();
    const forbidden =
      /\b(?:document|window|navigator)\s*\.|new (?:Image|Option)\(|\.(?:innerHTML|onclick|querySelector|replaceChildren)\b|\bBun\.(?:file|write|build)\(|from ['"](?:node:fs|markdown-it|playwright|react|mermaid)/;
    expect(text.match(forbidden)?.[0], name).toBeUndefined();
  }
});
test("a retargeted wiki symlink cannot change the inventoried source or copied assets", async () => {
  const dir = mkdtempSync(join(tmpdir(), "paths-roots-"));
  try {
    const root = join(dir, "input"),
      output = join(dir, "site");
    for (const name of ["original", "other"]) {
      await Bun.write(join(dir, name, "index.md"), "# " + name);
      await Bun.write(join(dir, name, "asset.txt"), name);
    }
    symlinkSync(join(dir, "original"), root, "dir");
    const documents = {
      ...runtime.documents,
      list(path: string) {
        const entries = runtime.documents.list(path);
        unlinkSync(root);
        symlinkSync(join(dir, "other"), root, "dir");
        return entries;
      },
    };
    await buildWiki(
      { root, output, format: "html", check: false },
      { ...runtime, documents },
    );
    expect(await Bun.file(join(output, "asset.txt")).text()).toBe("original");
    expect(await Bun.file(join(output, "index.html")).text()).toContain(
      ">original</h1>",
    );
  } finally {
    rmSync(dir, { recursive: true, force: true });
  }
});
