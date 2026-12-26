import { dirname, relative } from "node:path";

// Run only on a fresh Pages build. Keep exported CLI files independent of the site.
await Bun.write("public/index.html", Bun.file("pages/index.html"));
await Bun.write("public/navigation.js", Bun.file("pages/navigation.js"));
for await (const path of new Bun.Glob("**/*.html").scan("public")) {
  const file = Bun.file(`public/${path}`);
  const src = relative(dirname(path), "navigation.js");
  const html = await file.text();
  const script = `<script defer src="${src}"></script>`;
  await Bun.write(file, html.replace(/<\/style>/i, `</style>${script}`));
}
