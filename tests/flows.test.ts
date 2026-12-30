import { expect, test } from "bun:test";
import { markdown } from "../src/adapters/markdown";
import { mermaid } from "../src/adapters/mermaid";
import { compile } from "../src/model";
import { wiki } from "../src/static";
import type { DiagramRenderer } from "../src/ports";

const graph = "```mermaid\nflowchart LR\nA go@--> B\n```";
const renderer: DiagramRenderer = {
  async render() {
    return { edges: { go: ["A", "B"] }, edgeCount: 1, svg: "", images: {} };
  },
};
const read = (body: string) =>
  compile(markdown.parse(graph + "\n\n" + body), renderer, "validate");

test("only markers declare flows; use the nearest heading and keep lists independent", async () => {
  const body = [
    '<!-- paths:flow "Without heading" -->',
    '1) `go` First.',
    '',
    '## Old implicit declaration',
    '1. `unknown` Ignore.',
    '',
    '#### Shared heading',
    'Introductory prose.',
    '',
    '<!-- paths:flow -->',
    '1. `go` Second.',
    '   1. `nested` Not a step.',
    '',
    'Prose between flows.',
    '',
    '<!-- paths:flow "Another flow" -->',
    '1. `go` Third.',
    '',
    '```md',
    '<!-- paths:flow malformed -->',
    '1. `ignored` Example.',
    '```',
  ].join('\n');
  const model = await read(body);
  expect(model.flows.map(({ slug, steps }) => [slug, steps])).toEqual([
    ["without-heading", [{ id: "go", text: "First." }]],
    ["shared-heading", [{ id: "go", text: "Second." }]],
    ["another-flow", [{ id: "go", text: "Third." }]],
  ]);
  expect(model.flows[1].description).toBe("Introductory prose.");
  const doc = markdown.parse(graph + "\n\n" + body);
  expect(doc.html()).not.toContain('Without heading');
  expect(doc.html()).toContain('&lt;!-- paths:flow malformed --&gt;');
  expect(markdown.parse('<script>alert(1)</script>').html()).not.toContain('<script>');
  const exported = wiki(doc, model, "assets");
  expect(exported.match(/<details>/g)).toHaveLength(3);
  expect(exported).toMatch(/Introductory prose\.\s*<details>[\s\S]*?`nested` Not a step\.\s*<\/details>\s*Prose between flows\.\s*<details>/);
  expect(exported).toContain('#### Shared heading');
  expect(exported).not.toContain('<!-- paths:flow -->');
});

test.each(["1.", "-"])("keeps adjacent marked %s lists separate without a blank line", async (prefix) => {
  const model = await read([
    '<!-- paths:flow "One" -->',
    `${prefix} \`go\` First.`,
    '<!-- paths:flow "Two" -->',
    `${prefix} \`go\` Second.`,
  ].join('\n'));
  expect(model.flows.map(({ slug, steps }) => [slug, steps])).toEqual([
    ["one", [{ id: "go", text: "First." }]],
    ["two", [{ id: "go", text: "Second." }]],
  ]);
});

test.each(["-", "*", "+"])("renders marked %s lists with one Show flow button", async (bullet) => {
  const body = [
    `${bullet} \`unmarked\` Not a step.`,
    '',
    '<!-- paths:flow "Retry" -->',
    '',
    `${bullet} \`go\` First.`,
    `  ${bullet} \`nested\` Not a step.`,
    `${bullet} \`go\` Again.`,
  ].join('\n');
  const doc = markdown.parse(graph + "\n\n" + body);
  const model = await compile(doc, renderer, "validate");
  expect(model.flows.map(({ slug, steps }) => [slug, steps])).toEqual([
    ["retry", [{ id: "go", text: "First." }, { id: "go", text: "Again." }]],
  ]);
  const html = doc.html({ flowLinks: new Map([[9, "retry"]]) });
  expect(html).toContain('<button class="show-flow" data-flow="retry">Show flow ↑</button>\n<ul>');
  expect(html.match(/class="show-flow"/g)).toHaveLength(1);
  expect(html).toContain('<code>unmarked</code>');
  expect(html).toContain('<code>nested</code>');
});

test("real diagram badges number marked list items by position", async () => {
  const doc = markdown.parse([
    graph.replace("B\n", "B\nB save@--> C\n"),
    '',
    '<!-- paths:flow "Ordered" -->',
    '7. `go` First.',
    '2. `save` Second.',
    '9. `go` Again.',
    '',
    '<!-- paths:flow "Bullets" -->',
    '- `go` First.',
    '- `save` Second.',
    '- `go` Again.',
  ].join('\n'));
  const { images } = await compile(doc, mermaid, "snapshots", { all: true, numbers: true });
  for (const slug of ["ordered", "bullets"]) {
    const badges = [...images[slug].matchAll(/<g data-badge="([^"]+)"[^>]*>[\s\S]*?<text[^>]*>([^<]+)<\/text><\/g>/g)];
    expect(Object.fromEntries(badges.map(([, edge, numbers]) => [edge, numbers]))).toEqual({ go: "1, 3", save: "2" });
  }
}, 15000);

test("an unmarked list leaves a standalone diagram in overview", async () => {
  expect((await read('## Implicit\n\n1. `go`')).flows).toEqual([]);
});

test.each([
  ['<!-- paths:flow -->\n1. `go`', 'P003', 6, 1],
  ['<!-- paths:flow " " -->\n1. `go`', 'P003', 6, 1],
  ['<!-- paths:flow "Overview" -->\n1. `go`', 'P003', 6, 1],
  ['# Repeat\n<!-- paths:flow -->\n1. `go`\n\n<!-- paths:flow "repeat!" -->\n1. `go`', 'P003', 10, 1],
  ['<!-- paths:flow "One" -->', 'P008', 6, 1],
  ['<!-- paths:flow "One" -->\n- Missing', 'P004', 7, 3],
  ['<!-- paths:flow "One" -->\n *  ``unknown``', 'P001', 7, 7],
  ['<!-- paths:flow "One" -->\n+\n  `unknown`', 'P001', 8, 4],
  ['<!-- paths:flow "One" -->\nNot a list.\n\n1. `go`', 'P008', 6, 1],
  ['<!-- paths:flow unquoted -->\n1. `go`', 'P008', 6, 1],
  ['<!-- paths:flow "Unclosed"\n1. `go`', 'P008', 6, 1],
  ['<!-- paths:flow "One" -->\n1. Missing', 'P004', 7, 4],
  ['<!-- paths:flow "One" -->\n1. ``unknown``', 'P001', 7, 6],
] as const)("reports exact locations for %s", async (body, code, line, column) => {
  await expect(read(body)).rejects.toMatchObject({ code, line, column });
});
