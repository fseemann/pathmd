# pathmd

**One diagram, many flows.** Turn a Mermaid flowchart and numbered Markdown lists into interactive walkthroughs. With Node.js 22 or newer, preview one file as you edit it:

```sh
npx @pathmd/cli serve orders.md
```

Open the printed URL. Save changes to the diagram or its steps to reload the preview. Add `--port 0` to pick an available port instead of 3000.

```sh
npx @pathmd/cli render orders.md -o orders.html
npx @pathmd/cli render orders.md --format widget -o widget.html
```

Interactive pages and widgets work offline. To preview a whole folder, use `npx @pathmd/cli serve docs`.

For repeated use, run `npm install -g @pathmd/cli`, then `pathmd serve orders.md`.

Save project settings in `pathmd.json` and personal defaults in `~/.config/pathmd/pathmd.json` (or `$XDG_CONFIG_HOME/pathmd/pathmd.json` when set to an absolute directory). Use `<!-- pathmd:diagram numbers=true -->` above a Mermaid fence and `<!-- pathmd:flow -->` before a flow's step list. Legacy `paths.json`, `~/.config/paths/paths.json` and `paths:` markers still work as fallbacks; the new names take precedence for the same scope or target.

## Optional static exports

For SVG or GitHub Markdown, install the renderer alongside pathmd in your project:

```sh
npm install -D @pathmd/cli playwright
npx playwright install chromium --only-shell
npx pathmd render orders.md --format svg -o orders.svg
npx pathmd render orders.md --format github-markdown -o walkthrough.md
```

Linux hosts also need Chromium’s system libraries. See the [authoring guide and examples](https://github.com/fseemann/pathmd#readme).
