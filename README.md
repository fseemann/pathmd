# pathmd

[Try it live](https://fseemann.github.io/pathmd/) · [Playground](https://fseemann.github.io/pathmd/playground/) · [Examples](#examples)

pathmd turns a folder of Markdown files into a searchable wiki. Name the arrows in a Mermaid flowchart and list them in Markdown so readers can follow a request step by step.

## Quick start

[Install the local npm package](#npm-package) or [run from source](#setup). Then, in your Markdown folder, run:

```sh
pathmd serve
```

Open the printed URL and edit a page to see it reload. `pathmd serve` uses port 3000 by default. Run `pathmd` without arguments to pick an available port. To preview another folder, use `pathmd serve my-docs`.

Preview, validation and interactive HTML work without installing Chromium. Only SVG and GitHub Markdown exports need the [static renderer](#optional-static-renderer).

### Embed an SVG in Markdown

With the [static renderer](#optional-static-renderer) installed, render the [sample `tracking.md`](#write-your-first-flow) or substitute your own file:

```sh
pathmd render tracking.md --format svg -o tracking.svg
```

Put the SVG beside the README or wiki page where you want it to appear:

```markdown
![Shipment tracking](./tracking.svg)
```

By default the image shows the whole diagram. Add `--flow track-shipment` to highlight just the calls in the **Track shipment** list.

### Explore the interactive widget

To let readers step through calls, render the same file as a self-contained HTML widget:

```sh
pathmd render tracking.md --format widget --numbers -o widget.html
```

Open `widget.html` offline or [embed it in a web page](#publishing). Use **←** and **→** to follow the request and **Esc** to see the whole flow. Add more lists to the same diagram and readers can switch between flows, as in this example:

![pathmd widget switching between checkout, cancellation and tracking, then focusing on the charge, refund and carrier lookup](docs/images/paths-widget.gif)

### Publish a walkthrough with `github-markdown`

For readers browsing a repository on GitHub, generate a Markdown page with a collapsible section for each flow:

```sh
pathmd render tracking.md --format github-markdown -o walkthrough.md
```

Commit `walkthrough.md` and `walkthrough-assets/` together. The page links to the generated SVGs using relative paths and needs no scripts.

### Build a searchable wiki

Point pathmd at a folder of Markdown files to add navigation and search. You can mix ordinary pages with diagrams and [reuse one diagram across pages](#build-a-directory).

```sh
mkdir -p my-docs
cp tracking.md my-docs/
pathmd serve my-docs --port 0
```

Open the printed URL. Edit a page to see the preview reload. When you’re ready to publish, run `pathmd build my-docs --out dist/wiki`.

![Parcel handbook with page search, navigation and the declined-card flow selected on the Checkout decisions page](docs/images/parcel-handbook.png)

### Write your first flow

Save this as `tracking.md`. The names before `@` identify arrows. The list after `<!-- pathmd:flow -->` references those names and sets the step order.

````markdown
# Shipment tracking

```mermaid
flowchart LR
    Web[Storefront] request@--> API[Order API]
    API track@--> Shipping
    Shipping lookup@--> Carrier[Carrier API]
```

## Track shipment

<!-- pathmd:flow -->
1. `request` Open the tracking link.
2. `track` Resolve the shipment reference.
3. `lookup` Fetch the latest scan from the carrier.
````

Use your own node names, arrow IDs and descriptions. The heading **Track shipment** becomes `track-shipment` for `--flow`. See [Authoring](#authoring) for the full syntax.

## CLI usage

Replace `tracking.md`, `my-docs/` and the node ID `Shipping` with your own file, directory and Mermaid node ID.

Run `pathmd --help` for the command list or `pathmd render --help` for options and an example. Help needs no input and writes no files.

| Task | Example |
| --- | --- |
| [Preview a wiki](#authoring-loop) on an available port | `pathmd serve my-docs --port 0` |
| Check a wiki and fail on warnings | `pathmd validate my-docs --strict` |
| Find a node by its Mermaid ID | `pathmd inspect my-docs --node Shipping` |
| [Build a wiki](#build-a-directory) into a dedicated output directory | `pathmd build my-docs --out dist/wiki` |
| [Render one document](#diagram-presentation-and-export) as interactive HTML | `pathmd render tracking.md -o tracking.html` |

Use `--format widget` for a single document and `--format widgets` for a directory. `build` replaces the contents of its managed output directory on rebuild, so keep it separate from your sources.

## Authoring loop

Run the preview in one terminal and the remaining commands in another:

```sh
pathmd serve my-docs --port 3000
pathmd validate my-docs --strict --format json
pathmd inspect my-docs --node Shipping
pathmd inspect my-docs --format json > architecture.json
```

Open the printed loopback address, select a step and edit a Markdown file. Preview watches the directory, reuses unchanged Markdown and parsed diagrams, and reloads affected pages, including consumers of shared diagrams. Navigation changes refresh the whole preview. A failed build shows errors over the last good site; fixing the source clears them. The preview stages a complete temporary site on each successful build, not partial writes to your published directory. Use `--port 0` for an available port and Ctrl+C to stop.

### Diagram settings

Show step numbers and keep Zoom and Fit without the Find node picker:

```sh
pathmd serve my-docs --numbers --toolbar zoom,fit
pathmd build my-docs --numbers --toolbar zoom,fit -o dist/wiki
```

To make these defaults persistent, save `my-docs/pathmd.json` and omit the flags:

```json
{
  "presentation": {
    "numbers": true,
    "toolbar": ["zoom", "fit"]
  }
}
```

Directory commands read `pathmd.json` in the input root. Single-file commands, including `render`, look beside the Markdown file. Preview reloads when you add, edit or remove the file; invalid settings leave the last good preview visible.

For personal defaults across projects, save `~/.config/pathmd/pathmd.json` (or `$XDG_CONFIG_HOME/pathmd/pathmd.json` when set to an absolute directory). Both files accept the same settings, including named palettes:

```json
{
  "themes": {
    "ocean": { "extends": "dark", "background": "#102433", "active": "#64d6ff" }
  },
  "presentation": { "theme": "ocean", "numbers": true, "toolbar": ["zoom", "fit"] }
}
```

Palettes inherit from `light` (default), `dark` or `print`. Override `background`, `surface`, `text`, `line`, `active`, `fill`, `completed` and `badgeText` with `#RRGGBB` colors. Select custom names in JSON; flags, Markdown and URLs still select built-ins. A project can replace a same-named palette or select another theme without changing unrelated preferences. Personal defaults also affect builds and exports, so define shared palettes and settings in the project for consistent output on other machines.

Override just one diagram with a top-level comment immediately before its fence. This example restores Find node on a larger map without changing numbering:

````markdown
<!-- pathmd:diagram toolbar=all -->
```mermaid
flowchart LR
  Client --> Gateway --> Orders[(Orders)]
```
````

The same comment can precede a standalone `[System architecture](map.md)` reference. Each setting is resolved independently, from lowest to highest priority: **built-in default → user config → project `pathmd.json` → CLI → diagram comment → shared reference comment → URL**. For example, append `?numbers=0&toolbar=all` to a wiki page or widget URL to try a temporary override.

| Setting | Accepted values |
| --- | --- |
| `numbers` | `true` or `false`; CLI: `--numbers` or `--no-numbers` |
| `toolbar` | `all`, `none`, or a comma-separated subset of `find,zoom,fit`; JSON also accepts an array |
| `controls` | `full`, `compact`, `none` |
| `flowSelector` | `auto` (default), `scroll`, `wrap`, `select` |
| `flowSelectorThreshold` | Positive integer, default `12`. Counts flows, not Overview. |
| `theme` | `light`, `dark`, `print`, or a custom palette name in JSON |
| `mode` | `highlight`, `isolate`, `step`, `progress` |

In `auto`, tabs stay on one row and show scroll arrows only when they overflow. At the threshold, a searchable picker with previous/next buttons replaces the tabs. `scroll` keeps single-row tabs at any count, `wrap` restores multiple rows, and `select` always uses the picker. Try `?flowSelector=auto&flowSelectorThreshold=3` or put `<!-- pathmd:diagram flowSelector=wrap -->` above a diagram.

Toolbar and control settings apply only to interactive outputs. Numbers appear on selected flows, not on the overview. Step and progress modes take effect when a step is selected.

### Validation

`validate` and `inspect` accept a file or directory. Use directory mode for links, shared diagrams and ordinary prose pages. Single-file validation checks local diagrams. Text diagnostics go to stderr. `--format json` writes a single object to stdout with `version: 1`, `valid`, `summary` and `diagnostics`. Each finding includes a code, severity, source path, one-based line and column, message and optional correction. Errors exit 1. `--strict` also fails on warnings. `--ignore P102,P103` suppresses selected warnings or info, never errors.

| Code | Meaning |
| --- | --- |
| P001–P004 | Unknown edge, duplicate edge, invalid or duplicate flow, missing edge ID |
| P005–P008 | Invalid document, diagram rendering error, broken reference, or malformed marker/list or input error |
| P009 | Invalid `pathmd.json` or `pathmd:diagram` setting or placement |
| P101 | Named edge unused across a definition and its explicit consumers |
| P102 | Node unreachable by directed calls from any documented first call |
| P103 | Consecutive interactions share no endpoint; asynchronous flows can legitimately do this |
| P201 | Diagram has no documented flows (info) |

`inspect` adds `architecture.documents`, `architecture.diagrams` and `architecture.dependencies`. Each diagram occurrence has an `id` and `definition` (`path#Lline`); these are source locations, not persistent identifiers. Counts include diagram occurrences. Node queries match exact local IDs and return separate `matches` per occurrence, not a merged global component. Steps retain their source locations. No rendered SVG is included.

## Examples

| Live example | What to try | Source |
| --- | --- | --- |
| [Order widget](https://fseemann.github.io/pathmd/playground/widget.html) | Compare step 4 in **Place order** and **Cancel order**. The playground uses this same file. | [demo/orders.md](demo/orders.md) |
| [Delivery map](https://fseemann.github.io/pathmd/parcel/) | Switch layouts or isolate one flow in a large diagram. | [demo/parcel.md](demo/parcel.md) |
| [Parcel handbook](https://fseemann.github.io/pathmd/wiki/) | Search the wiki and follow links from walkthroughs to shared diagrams. | [demo/wiki/](demo/wiki/) |

## Code structure

- `index.ts` — executable CLI entry point.
- `src/` — compiler, viewer and library adapters.
- `tests/` — automated tests and browser harness.
- `scripts/` — playground build and end-to-end verification commands.
- `docs/adr/` — architecture decisions.

`src/runtime.ts` wires the CLI to the implementations in `src/adapters/`. To test a different backend, pass a `Services` object to `buildWiki` instead of changing the CLI. `tests/ports.test.ts` shows an in-memory build.

| Contract | Responsibility | Default implementation |
| --- | --- | --- |
| `DocumentStore`, `SiteWriter` | Read sources, protect inputs, stage and publish a complete site | `src/adapters/files.ts` |
| `Markdown`, `ParsedDocument` | Extract headings, marked flow lists, links and diagram slots; render with optional rewrites | `src/adapters/markdown.ts` |
| `DiagramRenderer` | Resolve named edges, render SVG and capture snapshots | `src/adapters/mermaid.ts` using Playwright |
| `ViewerAssets`, `WikiNavigation` | Supply bundled controls, styles and wiki search | `src/adapters/viewer.ts`, `src/adapters/navigation.ts` |
| `Viewer`, `ViewerHost` | Display selection state and bind browser interactions | `src/adapters/react.tsx`, `src/adapters/dom.ts` |

`src/model.ts` validates flows against one diagram at a time. `src/viewer.ts` computes selections without React or a browser. Keep parser tokens, browser handles and filesystem operations inside adapters. Interactive outputs include Mermaid for offline layout in the reader’s browser. Only static exports need a build-time browser. See [ADR 0001](docs/adr/0001-separate-compilation-from-diagram-rendering.md).

## Build a directory

After setup, run from the project root:

```sh
pathmd validate my-docs
pathmd build my-docs --out dist/wiki
pathmd build my-docs --format github-markdown --out dist/github
pathmd build my-docs --format widgets --out dist/widgets
```

Open `dist/wiki/index.html` or serve the entire output tree. HTML builds rewrite relative Markdown links, group pages by folder and include a client-side search over all pages. The start page is `index.md`, `Home.md`, `README.md` or the first page found, in that order. GitHub Markdown builds keep source paths and create adjacent SVG asset folders. Widget builds emit HTML for diagrams only. Use separate, dedicated output folders outside the input: a successful rebuild replaces **all** contents of a pathmd-managed output folder, including manual edits. Failed builds leave the previous version intact.

A directory may mix regular Markdown with Mermaid flowcharts. Use a separate fenced block for each flowchart. Marked flows belong to the preceding diagram or shared reference until the next diagram or reference. To reuse a diagram from another file, place a standalone `[System architecture](../systems/orders.md)` paragraph before the steps. The referenced file must contain one flowchart. Relative page, asset and heading links are checked during compilation; external links are not fetched. Hidden files, symlinks and node_modules are skipped. Keep private material out of published source trees: the search index includes page contents. Use only trusted Markdown.

## npm package

The package is not published to npm yet. To try it now, build the archive from a source checkout with Bun 1.5+ and Node.js 22+:

```sh
bun install --frozen-lockfile
bun run build:npm
npm pack ./out/npm
npm install -g ./pathmd-0.1.0.tgz
```

With npm’s global bin directory on your `PATH`, you can now run `pathmd serve` from any Markdown folder. For a project-local install instead, run these commands from your project, substituting the archive’s absolute path:

```sh
npm install -D /path/to/pathmd-0.1.0.tgz
npx pathmd serve
```

For a local install, prefix the examples in this guide with `npx`. After publication, you can use `npx pathmd serve` without building an archive or `npm install -g pathmd` for regular use. See the [package guide](npm/README.md).

### Optional static renderer

For SVG and GitHub Markdown, install the archive **locally** as above, then install Playwright in the same project:

```sh
npm install -D playwright
npx playwright install chromium --only-shell
npx pathmd render tracking.md --format svg -o tracking.svg
```

Use `npx pathmd` so the CLI can find the project’s Playwright installation. On supported Linux distributions, `npx playwright install-deps chromium` installs missing system libraries.

## Setup

To run from source with Bun 1.5+, define a shell function that points to the checkout. Run these commands from the repository root:

```sh
bun install --frozen-lockfile
# Only for static exports, demo builds and browser tests:
bunx playwright install chromium --only-shell
# Use the local CLI without installing a global command:
pathmd_entry="$PWD/index.ts"
pathmd() { bun "$pathmd_entry" "$@"; }
```

To check the [sample file](#write-your-first-flow) before exporting, run `pathmd validate tracking.md`. Substitute the path to your own Markdown file to check it instead.

`validate` parses Mermaid and checks references without launching Chromium or writing diagrams. Layout errors may still surface when viewing the page. A nonzero exit indicates failure. A checked path consists of edge references, not necessarily a continuous graph walk: a service may make multiple calls. Validation does not prove business correctness.

## Native executable

After [setup](#setup), run `bun run build:native` to create `out/pathmd` for the build machine’s platform. Copy the executable outside the checkout and run `pathmd --help`. It embeds the Bun runtime, Playwright library, Mermaid and the interactive viewer. It does not need Bun or `node_modules` at runtime.

Only static exports need Chromium and its system libraries. On the destination machine, install the matching headless shell with `npx playwright@1.66.1 install chromium --only-shell` as the user who will run pathmd. Match the Playwright version in `bun.lock` when rebuilding.

The default build uses minification and Bun 1.5’s experimental runtime trimming. For ahead-of-time machine code, run `bun run build:native --aot` to create `out/pathmd-aot`. Keep function source enabled: Playwright and the preview server send functions to the browser as JavaScript.

## Diagram presentation and export

Use the same Markdown for an interactive widget and an illustrated walkthrough. Steps are one-based; their order is taken from the list, not the order of the Mermaid arrows.

```sh
pathmd render tracking.md --format widget --flow track-shipment \
  --mode progress --step 2 --numbers --theme dark --controls compact -o tracking.html
pathmd render tracking.md --format svg --flow track-shipment \
  --preset documented --theme print -o tracking.svg
pathmd render tracking.md --format svg --all --steps --mode progress \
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
| `--flow-selector STYLE` | `auto`, `scroll`, `wrap` or `select` in HTML and widgets. |
| `--flow-selector-threshold N` | Switch to search at N flows in auto mode (default: 12). |
| `--toolbar all\|none\|find,zoom,fit` | Show all toolbar tools (default), none, or a comma-separated subset in HTML and widgets. `zoom` includes both buttons. |
| `--preset diagram\|annotated\|documented` | Static images only. The default has no visible framing. Annotated adds a title and numbers. Documented adds the introductory paragraph after the use-case heading and a step legend. |

Choose `--flow SLUG` when specifying a single step. For SVGs, `--steps` with either `--all` or `--flow SLUG` writes a directory, not a single file. Each flow gets `SLUG/overview.svg` and numbered files such as `track-shipment/02-track.svg`. `--all` includes the architecture overview as well. `manifest.json` lists the generated relative SVG paths. `--all` without `--steps` retains the original flat filenames. Use a fresh directory or consult the manifest; these exports do not delete older files.

Widget URL settings override the initial selection, for example `?flow=track-shipment&step=2&mode=progress&numbers=1&theme=dark&controls=compact`. Click a numbered badge or an edge in the selected flow to follow it. Click again to cycle repeated interactions. Escape returns to the entire path. An isolated image is a visual filter, not redaction: hidden elements remain in the file.

Use `--toolbar zoom,fit` to omit Find node or `--toolbar none` to hide the toolbar while keeping flow tabs and steps. Override the exported setting with `?toolbar=find,fit` or `?toolbar=all`. Keyboard shortcuts, panning, pinch zoom and automatic step focus still work. `--controls none` hides the toolbar as well as flow controls.

**Open diagram ↗** opens the widget in a new tab that fills the browser window. Click the canvas or tab into it, then use the mouse wheel to zoom around the pointer. Drag to pan and press `0` to fit. When the diagram is not focused, the wheel scrolls the page normally.

Use **Hide steps** and **Show steps** to change the space available to the diagram without losing the selected step. On desktop, drag the divider or focus it and use the left and right arrow keys. Double-click the divider to reset its width.

## Authoring

Put each diagram in its own `mermaid` fence. A diagram without a marked list renders as an overview, even when it’s the only diagram in the file. pathmd uses the bundled Mermaid 11 renderer for shapes and layout. For example, both database notations work:

```mermaid
flowchart LR
  Orders[(Orders)]:::store replicate@-->|Copy| Archive@{ shape: cyl, label: "Archive" }
  classDef store fill:#123456,stroke:#ff9900,color:#ffffff,stroke-width:3px
  class Archive store
```

Apply a CSS class with `:::store` or `class Archive store`. Use `classDef` for compatibility with other Mermaid tools. pathmd also accepts `classdef` at the start of a declaration line.

Other diagram types, such as sequence, class and ER diagrams, render as overviews. Named-edge flows, step highlighting and node search are specific to flowcharts. Rendering runs offline with Mermaid’s strict security settings: don’t rely on external assets, custom icon packs or JavaScript callbacks. Static SVG exports use native SVG text and omit embedded HTML.

A marked list belongs to the preceding chart until the next fence. Edge IDs and flow names are local to each chart, so both charts below can use `send` and `Retry`:

````markdown
```mermaid
flowchart LR
Customer send@--> Orders
```

<!-- pathmd:flow "Retry" -->
1. `send` Resubmit the order.

```mermaid
flowchart LR
Warehouse send@--> Carrier
```

<!-- pathmd:flow "Retry" -->
1. `send` Request pickup again.
````

Give each arrow used in a flow a unique ID within the chart (`A action@--> B`). Edge labels are optional (`A action@-->|Save| B`). Mark each flow with a comment on its own line immediately before a top-level ordered or unordered list:

```markdown
### Track shipment

<!-- pathmd:flow -->
1. `request` Open tracking.
2. `lookup` Fetch the latest scan.

<!-- pathmd:flow "Track shipment – carrier unavailable" -->
- `request` Open tracking.
- `lookup` Report the timeout.
```

The first flow takes its name from the nearest preceding heading (any level). An explicit double-quoted name overrides the heading and works without one. Flow IDs are lowercase ASCII slugs of the name, with punctuation and spaces replaced by hyphens. They must be nonempty and unique within a diagram occurrence; `overview` is reserved.

Blank lines are fine. The next block must be one list. Unordered lists can use `-`, `*`, or `+` as the bullet marker. Each direct item starts with a backticked edge ID; step text is optional. Diagram steps are numbered from 1 by item position, regardless of the numbers written in Markdown. The same edge can appear in more than one step. Nested lists are not extra steps. The list ends the flow. Unmarked lists are ordinary Markdown, even if they contain edge IDs.

**Migration:** Existing `paths.json`, `~/.config/paths/paths.json` and `paths:` markers still work. The `pathmd` names take precedence at the same scope or target.

Add `<!-- pathmd:flow -->` before every former implicit step list. Replace `--usecase` with `--flow` and `?usecase=` with `?flow=`. JSON consumers should read `summary.flows`, `architecture.diagrams[].flows` and `matches[].flows` instead of the former `useCases` or `cases` fields.

### Text colors and formatting

Wiki pages and standalone HTML support a small set of HTML tags inside Markdown. Use a fixed color or follow the selected pathmd palette:

```markdown
Status: <span style="color: var(--paths-active)">**Ready**</span>
<span style="color: #992222; background-color: #ffeeaa">Needs review</span>

<details>
<summary>Show notes</summary>

Press <kbd>F1</kbd> for <mark>help</mark>. H<sub>2</sub>O and x<sup>2</sup> work too.
</details>
```

Put each disclosure tag on its own top-level line, with the summary on one line as shown. A `span` accepts only `color` and `background-color` in a quoted `style`. Use named colors, hex colors or `var(--paths-KEY)` with a palette key: `active`, `completed`, `text`, `background`, `surface`, `fill`, `line` or `badgeText`. Other HTML and unsupported styles display as text. Flow labels stay plain text.

## Publishing

With multiple charts, HTML and widget exports keep all charts in one offline file. `--flow` selects every matching chart and leaves the others on Overview. SVG exports write one file per match (`map.svg`, `map-2.svg`, …). When multiple charts match, `--all` or `--steps` groups SVGs under `diagram-1/`, `diagram-2/`, … inside the output directory. For GitHub Markdown, copy all adjacent asset folders (`walkthrough-assets/`, `walkthrough-2-assets/`, …).

- HTML includes the original Markdown as a download. A widget includes the diagram and all flow steps but not the surrounding wiki prose. Both work offline. `--flow` sets the initial selection, not an access restriction. Use left/right to navigate and Escape to reset the step.
- Override defaults with `widget.html?flow=track-shipment&step=2` (steps start at 1). Additional settings: `theme=dark`, `mode=progress`, `controls=compact`. Embed on sites allowing iframes: `<iframe src="widget.html?flow=track-shipment" title="Tracking" width="100%" height="720" sandbox="allow-scripts"></iframe>`.
- SVG defaults to the unhighlighted overview. `--all` creates `overview.svg` plus an SVG per flow. Copy `walkthrough.md` **and** `walkthrough-assets/` together into a wiki repository. Its collapsible sections use relative image references and no scripts. Keep generated files separate from inputs. Existing output files are replaced.
- `bun run build` generates `public/index.html` and `public/playground/`. Serve the latter directory as a static site or open its index locally. The playground compares prebuilt CLI outputs, including captured validation results; it doesn't run arbitrary commands. The GitHub view is a local Markdown preview, not a live GitHub session.

`bun run verify` type-checks, rebuilds, runs CLI integration and Chromium tests, and smoke-tests the original viewer. Run `PLAYGROUND=https://your-host/path/ bun test tests/playground.test.ts` to verify a deployment. `src/adapters/browser.ts` detects the homeserver's optional rootless browser libraries.
