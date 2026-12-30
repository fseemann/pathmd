# pathmd

Turn a Markdown folder into a searchable wiki with interactive Mermaid diagrams. With Node.js 22 or newer, run `npx pathmd serve` from the folder you want to preview and open the printed local URL. Changes reload automatically. Use `--port 0` for an available port instead of the default 3000, or run `npx pathmd` with no arguments.

```sh
npx pathmd serve docs
npx pathmd validate docs
npx pathmd build docs -o site
npx pathmd render docs/orders.md --format widget -o orders.html
```

Keep the output outside the source folder. Use a dedicated output directory: a successful wiki build replaces its contents. Interactive diagrams render offline in the reader’s browser. Validation checks syntax and references, not final layout.

For repeated use, install with `npm install -D pathmd` and run `npx pathmd serve`.

Save project settings in `pathmd.json` and personal defaults in `~/.config/pathmd/pathmd.json` (or `$XDG_CONFIG_HOME/pathmd/pathmd.json` when set to an absolute directory). Use `<!-- pathmd:diagram numbers=true -->` above a Mermaid fence and `<!-- pathmd:flow -->` before a flow's step list. Legacy `paths.json`, `~/.config/paths/paths.json` and `paths:` markers still work as fallbacks; the new names take precedence for the same scope or target.

## Optional static exports

For SVG or GitHub Markdown, install the renderer alongside pathmd in your project:

```sh
npm install -D pathmd playwright
npx playwright install chromium --only-shell
npx pathmd render docs/orders.md --format svg -o orders.svg
```

Linux hosts also need Chromium’s system libraries. See the [authoring guide and examples](https://github.com/fseemann/paths#readme).
