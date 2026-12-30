---
status: accepted
---

# ADR 0001: Separate Markdown compilation from diagram rendering

## Context

pathmd originally rendered Mermaid to SVG at build time, even for HTML widgets. An iframe only embeds the resulting HTML document. It does not require the build machine to run Chromium. The browser dependency comes from computing the diagram layout and measuring text before writing the document.

The intended release artifact is the pathmd CLI. The demo wiki, playground, full interactive viewer and browser test tooling are not release artifacts. Contributors should still be able to read and edit the Markdown without pathmd.

## Decision

Treat pathmd as a Markdown compiler. Choose when to render based on what the output must contain:

| Output | Proposed behavior |
| --- | --- |
| Widget or interactive wiki | Emit Mermaid source and use-case data. The reader's browser renders the diagram once and highlights paths without changing the layout. No build-time browser required. |
| Reference validation | Check named edges and use-case references without a browser. Distinguish this from verifying that Mermaid can render the diagram. |
| Static SVG | Invoke an optional renderer at build time to produce a complete, script-free image with native SVG labels. |
| GitHub Markdown | Use the static renderer for the overview and highlighted SVGs. Keep links relative so the files can be copied into a wiki together. |

Use Playwright for browser tests and the optional static renderer. The npm package declares it as an optional peer; only snapshots load it. Keep the existing native executable self-contained by embedding the library, not the browser. If a static renderer is unavailable, explain how to configure one without blocking widget generation or reference validation.

## Consequences

Widget generation would no longer require a browser installation in CI. Readers would instead pay the layout cost when opening a widget. Rendering failures could surface later, and browser fonts or Mermaid versions could affect layout. Static exports would still need a rendering backend.

## Alternatives and open questions

- Retain build-time rendering for all formats to catch rendering failures earlier and keep layout consistent.
- Decide whether to inline browser assets for offline use or share versioned assets across pages to reduce duplication. Avoid requiring a public CDN for private wikis.
- Compare an external Mermaid CLI, headless Chromium and a native renderer for static output. Check label fidelity and layout consistency against the interactive version.
- Evaluate executable size separately. Changing the CLI language or runtime is not part of this proposal.

## Acceptance criteria

Build a widget and validate references on a machine without Chromium or Playwright. Verify the widget in a browser, including path selection and step navigation. With a static backend configured, verify that SVG and GitHub Markdown exports preserve node labels, highlighted edges and relative asset links.
