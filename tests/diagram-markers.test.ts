import { expect, test } from "bun:test";
import { markdown } from "../src/adapters/markdown";

const graph = "```mermaid\nflowchart LR\nA --> B\n```";
const marker = "<!-- paths:diagram numbers=true toolbar=zoom,fit -->";
const shared = "[System architecture](system.md)";

test("canonical markers win over adjacent legacy markers in either order", () => {
  const diagram = [marker, "<!-- pathmd:diagram numbers=false -->"];
  const flow = ['<!-- paths:flow "Old" -->', '<!-- pathmd:flow "New" -->'];
  for (const reverse of [false, true]) {
    if (reverse) { diagram.reverse(); flow.reverse(); }
    const doc = markdown.parse([...diagram, graph, "", ...flow, "1. `go` Run"].join("\n"));
    expect(doc.diagramErrors).toEqual([]);
    expect(doc.diagrams[0].presentation).toEqual({ numbers: false });
    expect(doc.flowBlocks).toHaveLength(1);
    expect(doc.flowBlocks[0]).toMatchObject({ title: "New", list: { steps: [{ edge: "go" }] } });
    expect(doc.html()).not.toMatch(/(?:pathmd|paths):(flow|diagram)/);
  }
});

test("diagram markers apply only to the next fence or shared reference without shifting embeds", () => {
  const doc = markdown.parse([
    "- Intro", marker, "", graph,
    "<!-- paths:diagram numbers=false -->", "  ", shared, graph,
  ].join("\n"));
  expect(doc.diagramErrors ?? []).toEqual([]);
  expect(doc.diagrams.map(d => d.presentation)).toEqual([
    { numbers: true, toolbar: ["zoom", "fit"] }, undefined,
  ]);
  expect(doc.links[0].presentation).toEqual({ numbers: false });
  const html = doc.html({ embeds: new Map([
    [doc.diagrams[0].slot, "FIRST"], [doc.links[0].slot, "SHARED"], [doc.diagrams[1].slot, "LAST"],
  ]) });
  expect(html).not.toContain("paths:diagram");
  expect(html).toMatch(/FIRST[\s\S]*System architecture[\s\S]*SHAREDLAST/);
});

test("malformed markers and option errors retain their source coordinates and do not stop parsing", () => {
  const invalid = "  <!-- paths:diagram   numbers=true  unknown=true -->";
  const doc = markdown.parse([
    "# Intro", " <!-- paths:diagram -->", shared, "", "  <!-- paths:diagram numbers=true", shared,
    invalid, shared, marker, shared,
  ].join("\r\n"));
  expect(doc.diagramErrors?.map(({ code, line, column }) => [code, line, column])).toEqual([
    ["P009", 2, 2], ["P009", 5, 3], ["P009", 7, invalid.indexOf("unknown") + 1],
  ]);
  expect(doc.links.at(-1)?.presentation?.numbers).toEqual(true);
  expect(doc.html()).not.toContain("paths:diagram");
});

test.each(["", "Prose", "[ordinary](page.md)", "[ref]: page.md", "```text\nexample\n```", `> ${shared}`])(
  "orphan markers cannot skip %j to reach a diagram", (between) => {
    const doc = markdown.parse(`Intro\n  ${marker}\n` + (between ? `${between}\n\n${graph}` : ""));
    expect(doc.diagramErrors).toMatchObject([{ code: "P009", line: 2, column: 3 }]);
    expect(doc.diagrams[0]?.presentation).toBeUndefined();
  },
);

test("duplicate markers are reported at the second marker", () => {
  const doc = markdown.parse(`${marker}\n\n ${marker}\n${shared}`);
  expect(doc.diagramErrors).toMatchObject([{ code: "P009", line: 3, column: 2, message: expect.stringMatching(/duplicate/i) }]);
});

test("sample and nested markers stay literal and never style a later fence", () => {
  const doc = markdown.parse([
    "```md", marker, "```", "", `    ${marker}`, "", `> ${marker}`, "", `- ${marker}`, "", `\`${marker}\``, graph,
  ].join("\n"));
  expect(doc.diagramErrors ?? []).toEqual([]);
  expect(doc.diagrams[0].presentation).toBeUndefined();
  expect(doc.html().match(/&lt;!-- paths:diagram/g)).toHaveLength(5);
});
