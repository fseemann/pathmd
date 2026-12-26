# Paths

Paths turns a Mermaid flowchart and a list of calls into a diagram you can embed in Markdown. Use the same source to show the whole system or highlight a single request.

## Quick start

### Embed an SVG in Markdown

After [setup](#setup), export the [order platform](demo/orders.md) as a single image:

```sh
./index.ts render demo/orders.md --format svg -o orders.svg
```

Save `orders.svg` next to your Markdown file and reference it like any other image:

```markdown
![Order platform](./orders.svg)
```

To highlight just the checkout path, add `--flow place-order` to the render command. Readers need no JavaScript or Paths installation.

### Explore the interactive widget

To let readers switch flows and step through calls, export a self-contained HTML file:

```sh
./index.ts render demo/orders.md --format widget --theme dark --numbers --flow place-order -o widget.html
```

Open `widget.html` in a browser. Click **4** in **Place order** to see `capture`, then switch to **Cancel order** and click **4** to see `refund`. Both calls go to Payments, but the widget highlights a different arrow for each.

![Paths widget switching between checkout, cancellation and tracking, then focusing on the charge, refund and carrier lookup](docs/images/paths-widget.gif)

Use **←** and **→** to step through calls or **Esc** to see the whole path. The widget works offline. You can also [embed it in an iframe](#publishing).

### Publish a walkthrough with `github-markdown`

For a walkthrough readers can open directly on GitHub, generate a Markdown page with collapsible sections and static SVGs:

```sh
./index.ts render demo/orders.md --format github-markdown -o walkthrough.md
```

Commit `walkthrough.md` and `walkthrough-assets/` together. The page uses relative image links, so it needs no HTML widget or scripts.

### Build a searchable wiki

When several pages describe the same system, define the diagram once and link to it from each walkthrough. The [Parcel handbook](demo/wiki/) shares its [order diagram](demo/wiki/systems/orders.md) across [checkout scenarios](demo/wiki/flows/checkout.md).

```sh
./index.ts serve demo/wiki --port 0
```

Open the printed URL and search for **Checkout decisions** to compare successful and declined payments. To publish the handbook as a static site, [build the directory](#build-a-directory).

![Parcel handbook with page search, navigation and the declined-card flow selected on the Checkout decisions page](docs/images/parcel-handbook.png)

### How the Markdown works

Name each arrow in Mermaid, then use those names in a list marked with `<!-- paths:flow -->`. The list sets the order of the calls. Save this example as `tracking.md`:

````markdown
# Shipment tracking

```mermaid
flowchart LR
    Web[Storefront] request@--> API[Order API]
    API track@--> Shipping
    Shipping lookup@--> Carrier[Carrier API]
```

## Track shipment

<!-- paths:flow -->
1. `request` Open the tracking link.
2. `track` Resolve the shipment reference.
3. `lookup` Fetch the latest scan from the carrier.
````

Run `./index.ts render tracking.md --format svg -o tracking.svg` to export your diagram. See [Authoring](#authoring) for more examples and [Export options](#diagram-presentation-and-export) for styling and step selection.

## CLI usage

After [setup](#setup), run `./index.ts COMMAND [arguments] [options]` from the checkout. Use `./index.ts --help` (or `-h`) for the command list and `./index.ts render --help` for a command’s options and an example. Help needs no input and writes no files.

| Task | Example |
| --- | --- |
| [Preview a wiki](#authoring-loop) on an available port | `./index.ts serve demo/wiki --port 0` |
| Check a wiki and fail on warnings | `./index.ts validate demo/wiki --strict` |
| Find a node by its Mermaid ID | `./index.ts inspect demo/wiki --node Payments` |
| [Build a wiki](#build-a-directory) into a dedicated output directory | `./index.ts build demo/wiki --out dist/wiki` |
| [Render one document](#diagram-presentation-and-export) as interactive HTML | `./index.ts render demo/orders.md -o orders.html` |

Use `--format widget` for a single document and `--format widgets` for a directory. `build` replaces the contents of its managed output directory on rebuild, so keep it separate from your sources.

## Authoring loop

After setup, try these commands from the checkout:

```sh
./index.ts serve demo/wiki --port 3000
./index.ts validate demo/wiki --strict --format json
./index.ts inspect demo/wiki --node Payments
./index.ts inspect demo/wiki --format json > architecture.json
```

Open the printed loopback address, select a step and edit a Markdown file. Preview watches the directory, reuses unchanged Markdown and Mermaid geometry, and reloads affected pages, including consumers of shared diagrams. Navigation changes refresh the whole preview. A failed build shows errors over the last good site; fixing the source clears them. The preview stages a complete temporary site on each successful build, not partial writes to your published directory. Use `--port 0` for an available port and Ctrl+C to stop.

`validate` and `inspect` accept a file or directory. Use directory mode for links, shared diagrams and ordinary prose pages. Single-file validation checks local diagrams and requires steps for a standalone diagram. Text diagnostics go to stderr. `--format json` writes a single object to stdout with `version: 1`, `valid`, `summary` and `diagnostics`. Each finding includes a code, severity, source path, one-based line and column, message and optional correction. Errors exit 1. `--strict` also fails on warnings. `--ignore P102,P103` suppresses selected warnings or info, never errors.

| Code | Meaning |
| --- | --- |
| P001–P004 | Unknown edge, duplicate edge, invalid or duplicate flow, missing edge ID |
| P005–P008 | Invalid document, diagram rendering error, broken reference, or malformed marker/list or input error |
| P101 | Named edge unused across a definition and its explicit consumers |
| P102 | Node unreachable by directed calls from any documented first call |
| P103 | Consecutive interactions share no endpoint; asynchronous flows can legitimately do this |
| P201 | Diagram has no documented flows (info) |

`inspect` adds `architecture.documents`, `architecture.diagrams` and `architecture.dependencies`. Each diagram occurrence has an `id` and `definition` (`path#Lline`); these are source locations, not persistent identifiers. Counts include diagram occurrences. Node queries match exact local IDs and return separate `matches` per occurrence, not a merged global component. Steps retain their source locations. No rendered SVG is included.

## Code structure

- `index.ts` — executable CLI entry point.
- `src/` — compiler, viewer and library adapters.
- `tests/` — automated tests and browser harness.
- `scripts/` — playground build and end-to-end verification commands.
- `demo/orders.md` — standalone example and playground input.
- `demo/parcel.md` — larger navigation example. `bun run build` generates horizontal, vertical and isolated views under `public/parcel/`.
- `demo/wiki/` — Parcel handbook; build this directory, not the parent.
- `docs/adr/` — architecture decisions.

`src/runtime.ts` wires the CLI to the implementations in `src/adapters/`. To test a different backend, pass a `Services` object to `buildWiki` instead of changing the CLI. `tests/ports.test.ts` shows an in-memory build.

| Contract | Responsibility | Default implementation |
| --- | --- | --- |
| `DocumentStore`, `SiteWriter` | Read sources, protect inputs, stage and publish a complete site | `src/adapters/files.ts` |
| `Markdown`, `ParsedDocument` | Extract headings, marked flow lists, links and diagram slots; render with optional rewrites | `src/adapters/markdown.ts` |
| `DiagramRenderer` | Resolve named edges, render SVG and capture snapshots | `src/adapters/mermaid.ts` using Playwright |
| `ViewerAssets`, `WikiNavigation` | Supply bundled controls, styles and wiki search | `src/adapters/viewer.ts`, `src/adapters/navigation.ts` |
| `Viewer`, `ViewerHost` | Display selection state and bind browser interactions | `src/adapters/react.tsx`, `src/adapters/dom.ts` |

`src/model.ts` validates flows against one diagram at a time. `src/viewer.ts` computes selections without React or a browser. Keep parser tokens, browser handles and filesystem operations inside adapters. The CLI still renders diagrams at build time; this refactor does not implement the pending rendering ADR.

## Build a directory

After setup, run from the project root:

```sh
./index.ts validate demo/wiki
./index.ts build demo/wiki --out public/wiki
./index.ts build demo/wiki --format github-markdown --out dist/github
./index.ts build demo/wiki --format widgets --out dist/widgets
bun scripts/verify-demo.ts
```

Open `public/wiki/index.html` or serve the entire output tree. HTML builds rewrite relative Markdown links, group pages by folder and include a client-side search over all pages. The start page is `index.md`, `Home.md`, `README.md` or the first page found, in that order. GitHub Markdown builds keep source paths and create adjacent SVG asset folders. Widget builds emit HTML for diagrams only. Use separate, dedicated output folders outside the input: a successful rebuild replaces **all** contents of a Paths-managed output folder, including manual edits. Failed builds leave the previous version intact.

A directory may mix regular Markdown with Mermaid flowcharts. Use a separate fenced block for each flowchart. Marked flows belong to the preceding diagram or shared reference until the next diagram or reference. To reuse a diagram from another file, place a standalone `[System architecture](../systems/orders.md)` paragraph before the steps. The referenced file must contain one flowchart. See `demo/wiki/flows/checkout.md`. Relative page, asset and heading links are checked during compilation; external links are not fetched. Hidden files, symlinks and node_modules are skipped. Keep private material out of published source trees: the search index includes page contents. Use only trusted Markdown.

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
paths validate demo/orders.md
paths render demo/orders.md -o orders.html
paths render demo/orders.md --format widget -o widget.html
paths render demo/orders.md --format widget --flow cancel-order -o cancel.html
paths render demo/orders.md --format svg -o overview.svg
paths render demo/orders.md --format svg --flow place-order -o checkout.svg
paths render demo/orders.md --format svg --all -o diagrams/
paths render demo/orders.md --format github-markdown -o wiki.md
```

`validate` loads the Mermaid parser in headless Chromium without rendering or writing diagrams. A nonzero exit indicates failure. A checked path consists of edge references, not necessarily a continuous graph walk: a service may make multiple calls. Validation does not prove business correctness.

## Native executable

After [setup](#setup), run `bun run build:native` to create `out/paths` for the build machine’s platform. Copy the executable outside the checkout and run `paths --help`. It embeds the Bun runtime, Playwright library, Mermaid and the interactive viewer. It does not need Bun or `node_modules` at runtime.

Diagram commands still need Chromium and its system libraries. On the destination machine, install the matching headless shell with `npx playwright@1.66.1 install chromium --only-shell` as the user who will run Paths. Match the Playwright version in `bun.lock` when rebuilding.

The default build uses minification and Bun 1.5’s experimental runtime trimming. For ahead-of-time machine code, run `bun run build:native --aot` to create `out/paths-aot`. Keep function source enabled: Playwright and the preview server send functions to the browser as JavaScript.

## Diagram presentation and export

Use the same Markdown for an interactive widget and an illustrated walkthrough. Steps are one-based; their order is taken from the list, not the order of the Mermaid arrows.

```sh
paths render demo/orders.md --format widget --flow cancel-order \
  --mode progress --step 4 --numbers --theme dark --controls compact -o cancel.html
paths render demo/orders.md --format svg --flow cancel-order \
  --preset documented --theme print -o cancellation.svg
paths render demo/orders.md --format svg --all --steps --mode progress \
  --preset documented --out dist/walkthrough
```

| Flag | Behavior |
| --- | --- |
| `--mode highlight` | Default. Dim unrelated calls and nodes. |
| `--mode isolate` | Hide unrelated calls and nodes, keeping the original layout. |
| `--mode step --step N` | Show a single call. `--step N` alone also selects a call. |
| `--mode progress --step N` | Emphasize the current call and distinguish earlier calls from future ones. |
| `--numbers` | Overlay original step numbers on visible interactions. Repeated calls share a badge. |
| `--theme light\|dark\|print` | Light by default, dark for screens, monochrome for print. |
| `--controls full\|compact\|none` | Widget and HTML controls. Zoom, pan and fit operate on the viewport, not the underlying graph. |
| `--toolbar all\|none\|find,zoom,fit` | Show all toolbar tools (default), none, or a comma-separated subset in HTML and widgets. `zoom` includes both buttons. |
| `--preset diagram\|annotated\|documented` | Static images only. The default has no visible framing. Annotated adds a title and numbers. Documented adds the introductory paragraph after the use-case heading and a step legend. |

Choose `--flow SLUG` when specifying a single step. For SVGs, `--steps` with either `--all` or `--flow SLUG` writes a directory, not a single file. Each flow gets `SLUG/overview.svg` and numbered files such as `cancel-order/04-refund.svg`. `--all` includes the architecture overview as well. `manifest.json` lists the generated relative SVG paths. `--all` without `--steps` retains the original flat filenames. Use a fresh directory or consult the manifest; these exports do not delete older files.

Widget URL settings override the initial selection, for example `?flow=cancel-order&step=4&mode=progress&numbers=1&theme=dark&controls=compact`. Click a numbered badge or an edge in the selected flow to follow it. Click again to cycle repeated interactions. Escape returns to the entire path. An isolated image is a visual filter, not redaction: hidden elements remain in the file.

Use `--toolbar zoom,fit` to omit Find node or `--toolbar none` to hide the toolbar while keeping flow tabs and steps. Override the exported setting with `?toolbar=find,fit` or `?toolbar=all`. Keyboard shortcuts, panning, pinch zoom and automatic step focus still work. `--controls none` hides the toolbar as well as flow controls.

## Authoring

For a standalone document, write one Mermaid flowchart with unique, simple alphanumeric edge IDs (`A action@--> B`), no edge labels, and at least one flow. Mark each flow with a comment on its own line immediately before a top-level ordered or unordered list:

```markdown
### Track shipment

<!-- paths:flow -->
1. `request` Open tracking.
2. `lookup` Fetch the latest scan.

<!-- paths:flow "Track shipment – carrier unavailable" -->
- `request` Open tracking.
- `lookup` Report the timeout.
```

The first flow takes its name from the nearest preceding heading (any level). An explicit double-quoted name overrides the heading and works without one. Flow IDs are lowercase ASCII slugs of the name, with punctuation and spaces replaced by hyphens. They must be nonempty and unique within a diagram occurrence; `overview` is reserved.

Blank lines are fine. The next block must be one list. Unordered lists can use `-`, `*`, or `+` as the bullet marker. Each direct item starts with a backticked edge ID; step text is optional. Diagram steps are numbered from 1 by item position, regardless of the numbers written in Markdown. The same edge can appear in more than one step. Nested lists are not extra steps. The list ends the flow. Unmarked lists are ordinary Markdown, even if they contain edge IDs.

**Migration:** Add `<!-- paths:flow -->` before every former implicit step list. Replace `--usecase` with `--flow` and `?usecase=` with `?flow=`. JSON consumers should read `summary.flows`, `architecture.diagrams[].flows` and `matches[].flows` instead of the former `useCases` or `cases` fields.

## Publishing

- HTML includes the original Markdown as a download. A widget includes the diagram and all flow steps but not the surrounding wiki prose. Both work offline. `--flow` sets the initial selection, not an access restriction. Use left/right to navigate and Escape to reset the step.
- Override defaults with `widget.html?flow=cancel-order&step=4` (steps start at 1). Additional settings: `theme=dark`, `mode=compact`, `controls=false`. Embed on sites allowing iframes: `<iframe src="widget.html?flow=track-shipment" title="Tracking" width="100%" height="720" sandbox="allow-scripts"></iframe>`.
- SVG defaults to the unhighlighted overview. `--all` creates `overview.svg` plus an SVG per flow. Copy `wiki.md` **and** `wiki-assets/` together into a wiki repository. Its collapsible sections use relative image references and no scripts. Keep generated files separate from inputs. Existing output files are replaced.
- `bun run build` generates `public/index.html` and `public/playground/`. Serve the latter directory as a static site or open its index locally. The playground compares prebuilt CLI outputs, including captured validation results; it doesn't run arbitrary commands. The GitHub view is a local Markdown preview, not a live GitHub session.

`bun run verify` type-checks, rebuilds, runs CLI integration and Chromium tests, and smoke-tests the original viewer. Run `PLAYGROUND=https://your-host/path/ bun test tests/playground.test.ts` to verify a deployment. `src/adapters/browser.ts` detects the homeserver's optional rootless browser libraries.