# Paths

Turn a Markdown folder into a searchable wiki with interactive Mermaid diagrams. From the folder you want to preview, run `npx pathsmd` with Node.js 22 or newer and open the printed local URL. Changes reload automatically.

```sh
npx pathsmd serve docs
npx pathsmd validate docs
npx pathsmd build docs -o site
npx pathsmd render docs/orders.md --format widget -o orders.html
```

Keep the output outside the source folder. Use a dedicated output directory: a successful wiki build replaces its contents. Interactive diagrams render offline in the reader’s browser. Validation checks syntax and references, not final layout.

For repeated use, install with `npm install -D pathsmd` and run `npx paths serve docs`. The installed command is `paths`; the unrelated npm package `paths` is not this tool.

## Optional static exports

For SVG or GitHub Markdown, install the renderer alongside Paths in your project:

```sh
npm install -D pathsmd playwright
npx playwright install chromium --only-shell
npx paths render docs/orders.md --format svg -o orders.svg
```

Linux hosts also need Chromium’s system libraries. See the [authoring guide and examples](https://github.com/fseemann/paths#readme).
