import { startViewer, type Selection } from "../src/viewer";
import { expect, test } from "bun:test";
import { present, plans } from "../src/presentation";
import type { Edges } from "../src/model";
const edges: Edges = { go: ["A", "B"], save: ["B", "C"], skip: ["B", "D"] };
const scenario = {
  slug: "retry",
  title: "Retry",
  steps: [
    { id: "go", text: "Send" },
    { id: "save", text: "Store" },
    { id: "go", text: "Repeat" },
  ],
};
test("numbering preserves repetitions, progress gives the current interaction precedence", () => {
  const p = present(edges, scenario, { numbers: true });
  expect(p.badges.map((b) => b.numbers)).toEqual([[1, 3], [2]]);
  expect(p.edges.skip).toBe("dimmed");
  const progress = present(edges, scenario, {
    mode: "progress",
    step: 3,
    numbers: true,
  });
  expect(progress.edges.go).toBe("active");
  expect(progress.edges.save).toBe("completed");
  expect(progress.nodes.B).toBe("active");
  expect(progress.nodes.C).toBe("completed");
  expect(progress.legend.map((l) => l.state)).toEqual([
    "completed",
    "completed",
    "active",
  ]);
  const step = present(edges, scenario, {
    mode: "step",
    step: 3,
    numbers: true,
  });
  expect(step.badges.map((b) => b.numbers)).toEqual([[3]]);
  expect(step.edges.save).toBe("dimmed");
  expect(present(edges, scenario, { mode: "isolate" }).nodes.D).toBe("hidden");
  expect(present(edges, undefined, {}).fallback).toBe("default");
});
test("plan single frames on demand and deterministic names for repeated interactions", () => {
  expect(
    Object.keys(plans(edges, [scenario], { usecase: "retry", step: 2 })),
  ).toEqual(["retry"]);
  expect(
    Object.keys(plans(edges, [scenario], { steps: true, all: true })),
  ).toEqual([
    "overview",
    "retry/overview",
    "retry/01-go",
    "retry/02-save",
    "retry/03-go",
  ]);
});
test("viewer cycles repeated edge calls without losing the original step numbers", () => {
  const states: Selection[] = [];
  const actions = startViewer(
    { cases: [scenario], edges, presentation: { numbers: true } },
    { render: (s) => states.push(s) },
  );
  actions.interaction("go");
  actions.interaction("go");
  actions.interaction("go");
  actions.interaction("skip");
  expect(states.map((s) => s.step)).toEqual([-1, 0, 2, 0]);
  expect(states[2].presentation.badges[0].numbers).toEqual([3]);
});
