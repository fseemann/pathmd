# Paths

Turn one Markdown document into a diagram you can explore, static architecture snapshots, or a portable wiki page. See `orders.md` for the authoring convention.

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
