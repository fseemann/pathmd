import { createHash } from "node:crypto";
import { dirname, relative } from "node:path";

// Run only on a fresh Pages build. Keep exported CLI files independent of the site.
await Bun.write("public/index.html", Bun.file("pages/index.html"));
const navigation = await Bun.file("pages/navigation.js").text();
const version = Bun.hash(navigation).toString(16);
const integrity = `sha256-${createHash("sha256").update(navigation).digest("base64")}`;
await Bun.write("public/navigation.js", navigation);
for await (const path of new Bun.Glob("**/*.html").scan("public")) {
  const file = Bun.file(`public/${path}`);
  const src = relative(dirname(path), "navigation.js");
  const html = await file.text();
  const script = `<script defer src="${src}?v=${version}" integrity="${integrity}"></script>`;
  // Trust only this navigation build alongside the viewer bundle.
  const page = html.replace(/(<meta http-equiv="Content-Security-Policy" content="[^"]*?script-src )/i, `$1'${integrity}' `);
  await Bun.write(file, page.replace(/<\/style>/i, `</style>${script}`));
}
