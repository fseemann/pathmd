import { runtime } from "../src/runtime";
import { compile } from "../src/model";
import { renderHtml } from "../src/html";

const { documents, markdown, diagrams, viewer } = runtime;
const source = await documents.read("demo/parcel.md");
const files = new Map([["public/parcel/index.html", await documents.read("demo/parcel.html")]]);
for (const name of ["parcel", "vertical", "isolate"]) {
  const doc = markdown.parse(
    name === "vertical" ? source.replace("flowchart LR", "flowchart TB") : source,
  );
  const model = await compile(doc, diagrams, "interactive");
  files.set(
    `public/parcel/${name}.html`,
    await renderHtml(doc, model, viewer, false, undefined, {
      numbers: true,
      mode: name === "isolate" ? "isolate" : "highlight",
    }),
  );
}
await documents.writeFiles(files);
