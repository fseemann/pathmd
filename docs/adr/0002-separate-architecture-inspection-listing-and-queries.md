---
status: pending
---

# ADR 0002: Separate architecture inspection, listing and queries

## Context

pathmd already supports `inspect` for a Markdown file or wiki directory, including `--format json` and `--node ID`. The architecture model records diagram occurrences, their source definitions, named edges, use cases and document dependencies. Finding every use case that traverses a particular edge currently requires filtering the exported model.

Defer expanding the analysis CLI. The immediate priority is generating embeddable HTML widgets and static SVGs. Neither export should depend on this proposal, and this decision does not change the rendering strategy discussed in [ADR 0001](0001-separate-compilation-from-diagram-rendering.md).

## Proposed decision

Give each command one question to answer:

| Command | Question | Result |
| --- | --- | --- |
| `inspect INPUT` | What does this architecture contain? | Overview or complete model |
| `list KIND INPUT` | Which elements exist? | One collection of diagrams, nodes, edges, use cases or dependencies |
| `query INPUT FILTERS` | Which interactions and use cases would a change affect? | Matching relationships with their diagram and source locations |

Keep `inspect --node` working for existing consumers. Implement listing and querying as projections of the same architecture model, not as separate Markdown parsers. Require no new authoring syntax or persistent index.

### Proposed usage

```sh
pathmd inspect demo/wiki --format json

pathmd list diagrams demo/wiki
pathmd list nodes demo/wiki
pathmd list edges demo/wiki
pathmd list usecases demo/wiki
pathmd list dependencies demo/wiki

pathmd query demo/wiki --node Payments
pathmd query demo/wiki --edge authorizeCard
pathmd query demo/wiki --usecase handle-a-declined-card
pathmd query demo/wiki --from Orders --to Payments
pathmd query demo/wiki --node Payments --direction incoming
pathmd query demo/wiki --node Payments --direction outgoing --format json
```

Match node and edge IDs and use-case slugs exactly within each diagram. Identical IDs in independent diagrams are not evidence that they represent the same component. When a shared definition is embedded on multiple pages, retain both the definition and the occurrence so callers can distinguish the declaring diagram from the page documenting a use case.

Treat `--from` and `--to` as directed endpoints of a single interaction, not a transitive path search. Apply direction relative to `--node`. Report a use case as affected only when one of its steps references a matching interaction in that diagram.

Support readable text and versioned JSON on all three commands. Keep `inspect` JSON backward compatible. Return deterministic results, distinguish a successful empty match from an invalid query, and keep human diagnostics out of JSON stdout.

## Consequences and alternatives

Dedicated commands make common questions easier to ask and script, but add filter semantics and output schemas to maintain. For now, consumers can filter `inspect --format json` themselves. Adding every filter to `inspect` would avoid new commands but blur whether it returns the full model or a subset.

## Open questions

- Should `list` default to definitions or occurrences, and how should callers request the other view?
- How should callers narrow a query to one diagram without treating line numbers as stable identifiers?
- Should queries include unnamed Mermaid connections that cannot be referenced by use-case steps?

## Acceptance criteria if adopted

Test text and JSON output against the demo wiki and fixtures with shared diagrams, repeated local IDs and duplicate use-case slugs. Verify incoming and outgoing matches, directed endpoint order, empty results and invalid filter combinations. Confirm existing inspection output, widget generation and SVG exports remain compatible.
