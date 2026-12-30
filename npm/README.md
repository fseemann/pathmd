# pathmd

Turn a Markdown folder into a searchable wiki with interactive Mermaid diagrams. With Node.js 22 or newer, run `npx @pathmd/cli serve` from that folder and open the printed URL. Changes reload automatically. Add `--port 0` to pick an available port instead of 3000.

```sh
npx @pathmd/cli serve docs
npx @pathmd/cli validate docs
npx @pathmd/cli build docs -o site
npx @pathmd/cli render docs/orders.md --format widget -o orders.html
```

Keep the output outside the source folder. Use a dedicated output directory: a successful wiki build replaces its contents. Interactive diagrams render offline in the reader’s browser. Validation checks syntax and references, not final layout.

For repeated use, run `npm install -g @pathmd/cli`, then `pathmd serve`.

Save project settings in `pathmd.json` and personal defaults in `~/.config/pathmd/pathmd.json` (or `$XDG_CONFIG_HOME/pathmd/pathmd.json` when set to an absolute directory). Use `<!-- pathmd:diagram numbers=true -->` above a Mermaid fence and `<!-- pathmd:flow -->` before a flow's step list. Legacy `paths.json`, `~/.config/paths/paths.json` and `paths:` markers still work as fallbacks; the new names take precedence for the same scope or target.

## Optional static exports

For SVG or GitHub Markdown, install the renderer alongside pathmd in your project:

```sh
npm install -D @pathmd/cli playwright
npx playwright install chromium --only-shell
npx pathmd render docs/orders.md --format svg -o orders.svg
```

Linux hosts also need Chromium’s system libraries. See the [authoring guide and examples](https://github.com/fseemann/pathmd#readme).
