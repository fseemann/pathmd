import { present, type Presentation } from "./presentation";
import type { ViewerModel, Flow } from "./model";
export interface Selection {
  index: number;
  presentation: Presentation;
  step: number;
  flow?: Flow;
  ids: ReadonlySet<string>;
  nodes: ReadonlySet<string>;
}
export interface Actions {
  choose(index: number): void;
  move(delta: number): void;
  select(step: number): void;
  interaction(id: string): void;
}
export interface Viewer {
  render(selection: Selection, actions: Actions): void;
}
export function startViewer(
  { flows, edges, flow: defaultFlow, presentation }: ViewerModel,
  view: Viewer,
  initial: { slug?: string; step?: number } = {},
): Actions {
  let index = flows.findIndex(
    (c) => c.slug === (initial.slug ?? defaultFlow ?? flows[0]?.slug),
  );
  let step = -1;
  const actions: Actions = {
    choose(next) {
      index = next;
      actions.select(-1);
    },
    move(delta) {
      actions.select(step + delta);
    },
    interaction(id) {
      const steps = flows[index]?.steps ?? [];
      const matches = steps.flatMap((s, i) => (s.id === id ? [i] : []));
      if (matches.length)
        actions.select(matches.find((i) => i > step) ?? matches[0]);
    },
    select(next) {
      const flow = flows[index];
      const steps = flow?.steps ?? [];
      step = Math.max(-1, Math.min(next, steps.length - 1));
      const state = present(edges, flow, {
        ...presentation,
        step: step < 0 ? undefined : step + 1,
      });
      const ids = new Set(
        state.legend
          .filter((s) => s.state === "active" || s.state === "completed")
          .map((s) => s.id),
      );
      const nodes = new Set([...ids].flatMap((id) => edges[id]));
      view.render(
        { index, step, flow, ids, nodes, presentation: state },
        actions,
      );
    },
  };
  const n = initial.step ?? 0;
  actions.select(
    Number.isInteger(n) && n > 0 && n <= flows[index]?.steps.length
      ? n - 1
      : -1,
  );
  return actions;
}
