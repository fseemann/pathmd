# Paths

Turn Markdown files into searchable wikis, interactive diagrams or static snapshots. See `orders.md` for one document and `demo/` for the Parcel handbook.

## Code structure

`runtime.ts` wires the CLI to the implementations in `adapters/`. To test a different backend, pass a `Services` object to `buildWiki` instead of changing the CLI. `ports.test.ts` shows an in-memory build.

| Contract | Responsibility | Default implementation |
| --- | --- | --- |
| `DocumentStore`, `SiteWriter` | Read sources, protect inputs, stage and publish a complete site | `adapters/files.ts` |
| `Markdown`, `ParsedDocument` | Extract headings, numbered items, links and diagram slots; render with optional rewrites | `adapters/markdown.ts` |
| `DiagramRenderer` | Resolve named edges, render SVG and capture snapshots | `adapters/mermaid.ts` using Playwright |
| `ViewerAssets`, `WikiNavigation` | Supply bundled controls, styles and wiki search | `adapters/viewer.ts`, `adapters/navigation.ts` |
| `Viewer`, `ViewerHost` | Display selection state and bind browser interactions | `adapters/react.tsx`, `adapters/dom.ts` |

`model.ts` validates scenarios against one diagram at a time. `viewer.ts` computes selections without React or a browser. Keep parser tokens, browser handles and filesystem operations inside adapters. The CLI still renders diagrams at build time; this refactor does not implement the pending rendering ADR.

## Build a directory

After setup, run from the project root:

```sh
./index.ts validate demo
./index.ts build demo --out public/wiki
./index.ts build demo --format github-markdown --out dist/github
./index.ts build demo --format widgets --out dist/widgets
bun verify-demo.ts
```

Open `public/wiki/index.html` or serve the entire output tree. HTML builds rewrite relative Markdown links, group pages by folder and include a client-side search over all pages. The start page is `index.md`, `Home.md`, `README.md` or the first page found, in that order. GitHub Markdown builds keep source paths and create adjacent SVG asset folders. Widget builds emit HTML for diagrams only. Use separate, dedicated output folders outside the input: a successful rebuild replaces **all** contents of a Paths-managed output folder, including manual edits. Failed builds leave the previous version intact.

A directory may mix regular Markdown with Mermaid flowcharts. Use a separate fenced block for each flowchart. Steps under `##` headings following a diagram belong to it until the next diagram. To reuse a diagram from another file, place a standalone `[System architecture](../systems/orders.md)` paragraph before the steps. The referenced file must contain one flowchart. See `demo/flows/checkout.md`. Relative page, asset and heading links are checked during compilation; external links are not fetched. Hidden files, symlinks and node_modules are skipped. Keep private material out of published source trees: the search index includes page contents. Use only trusted Markdown.

## Setup

With Bun 1.5+ and Chromium system libraries available:

```sh
bun install --frozen-lockfile
bunx playwright install chromium --only-shell
bun run verify
# Use the local CLI without installing a global command:
paths() { bun index.ts "$@"; }
```

Run these examples from the project directory (or use `./index.ts` instead of `paths`):

```sh
paths validate orders.md
paths render orders.md -o orders.html
paths render orders.md --format widget -o widget.html
paths render orders.md --format widget --usecase cancel-order -o cancel.html
paths render orders.md --format svg -o overview.svg
paths render orders.md --format svg --usecase place-order -o checkout.svg
paths render orders.md --format svg --all -o diagrams/
paths render orders.md --format github-markdown -o wiki.md
```

`validate` loads the Mermaid parser in headless Chromium without rendering or writing diagrams. A nonzero exit indicates failure. A checked path consists of edge references, not necessarily a continuous graph walk: a service may make multiple calls. Validation does not prove business correctness.

## Authoring

Use trusted local docs only. Write one Mermaid flowchart with unique, simple alphanumeric edge IDs (`A action@--> B`), no edge labels. Start each scenario with a unique plain `##` heading followed by a period-numbered list. Begin each item with a backticked edge ID. Ordered lists with no edge IDs are ordinary prose. Case IDs are lowercase ASCII heading slugs with punctuation and spaces replaced by hyphens; `overview` is reserved. The sample has no remote dependencies. Local media in prose are not packaged.

## Publishing

- HTML includes the original Markdown as a download. A widget includes the diagram and all case steps but not the surrounding wiki prose. Both work offline. `--usecase` sets the initial selection, not an access restriction. Use left/right to navigate and Escape to reset the step.
- Override defaults with `widget.html?usecase=cancel-order&step=4` (steps start at 1). Additional settings: `theme=dark`, `mode=compact`, `controls=false`. Embed on sites allowing iframes: `<iframe src="widget.html?usecase=track-shipment" title="Tracking" width="100%" height="720" sandbox="allow-scripts"></iframe>`.
- SVG defaults to the unhighlighted overview. `--all` creates `overview.svg` plus an SVG per scenario. Copy `wiki.md` **and** `wiki-assets/` together into a wiki repository. Its collapsible sections use relative image references and no scripts. Keep generated files separate from inputs. Existing output files are replaced.
- `bun run build` generates `public/index.html` and `public/playground/`. Serve the latter directory as a static site or open its index locally. The playground compares prebuilt CLI outputs, including captured validation results; it doesn't run arbitrary commands. The GitHub view is a local Markdown preview, not a live GitHub session.

`bun run verify` type-checks, rebuilds, runs CLI integration and Chromium tests, and smoke-tests the original viewer. Run `PLAYGROUND=https://your-host/path/ bun test playground.test.ts` to verify a deployment. `browser.ts` detects the homeserver's optional rootless browser libraries.
