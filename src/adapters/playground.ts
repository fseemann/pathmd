import type { Playground } from "../ports";
import { trustedPreview } from "./markdown";
import template from "./playground.html" with { type: "text" };
export const playground: Playground = {
  preview: trustedPreview.html,
  page(model) {
    return template.replace("PATHS_MODEL_PLACEHOLDER", () =>
      JSON.stringify(model).replaceAll("<", "\\u003c"),
    );
  },
};
