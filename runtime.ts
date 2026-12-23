import { markdown } from "./adapters/markdown";
import { mermaid } from "./adapters/mermaid";
import { documents } from "./adapters/files";
import { viewer } from "./adapters/viewer";
import type { Services } from "./ports";
import { navigation } from "./adapters/navigation";
export const runtime: Services = {
  navigation,
  markdown,
  diagrams: mermaid,
  documents,
  viewer,
};
