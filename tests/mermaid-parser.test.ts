import { expect, test } from "bun:test";
import { mermaid } from "../src/adapters/mermaid";

test("validation reports Mermaid syntax errors and isolates concurrent diagrams", async () => {
  const validate = (code: string) => mermaid.render({ code, mode: "validate", flows: [] });
  const [invalid, sequence, flow] = await Promise.all([
    validate("flowchart LR\nA[broken").catch(error => error),
    validate("sequenceDiagram\nA->>B: Hello"),
    validate("flowchart LR\nX send@--> Y"),
  ]);
  expect(invalid).toBeInstanceOf(Error);
  expect(invalid.message).toMatch(/Parse error on line/);
  expect(sequence.graph?.nodes).toEqual([]);
  expect(sequence.edgeCount).toBe(0);
  expect(flow.graph?.nodes).toEqual(["X", "Y"]);
  expect(flow.edges).toEqual({ send: ["X", "Y"] });
  expect(flow.svg).toBe("");
});

test("interactive diagrams carry accepted Mermaid source and graph data without SVG", async () => {
  const code = `flowchart LR
 A["classdef
classdef example fill:red"] sync@<-->|Copy| B@{ shape: cyl }
 B --> C
 classdef store fill:#fff
 class B store`;
  const result = await mermaid.render({ code, mode: "interactive", flows: [] });
  expect(result.svg).toBe("");
  expect(result.code).toBe(code.replace("classdef store", "classDef store"));
  expect(result.edges).toEqual({ sync: ["A", "B"] });
  expect(result.edgeCount).toBe(2);
  expect(result.graph).toEqual({
    nodes: ["A", "B", "C"],
    connections: [["A", "B"], ["B", "C"]],
    locations: { sync: { line: 3, column: 29 } },
  });
});
