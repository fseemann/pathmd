# Resolve packages stuck at dispatch

Use this checklist when a carrier pickup closes with labeled packages still awaiting handoff. Work by package ID, not order ID. One carton may be on the truck while another waits for a replacement item.

## Before the truck leaves

- [ ] Ask the dock lead to set aside disputed cartons and stop automatic label reprints for those IDs.
- [ ] Compare the pack scan, active label revision and pickup manifest in [Shipping](../systems/shipping.md). Check for a cancellation request in [Orders](../systems/orders.md).
- [ ] Confirm packed quantities against [Inventory](../systems/inventory.md) holds. Escalate missing units through the [stock count procedure](stock-drift.md).
- [ ] Record the carrier, pickup ID, dock and cutoff time. Keep label images out of the incident thread.

## Decide who has custody

| Evidence | Next move |
| --- | --- |
| Carton on dock, valid label, no stop request | Scan it onto the correct manifest and obtain acceptance at transfer. |
| Carton on dock, cancellation pending | Remove it from the manifest, void the label and confirm the stop before releasing the hold. |
| Carrier confirms pickup, local state stale | Recover the [acceptance webhook](webhooks.md) or import the verified scan through Shipping. Preserve the original scan ID. |
| Carton missing and carrier has no scan | Open a trace with the dock lead and carrier. Block replacement dispatch until the fulfillment lead reviews duplicate shipment risk. |

A manifest entry alone records intent. Do not mark the package shipped to clear the queue. If cancellation arrived after confirmed transfer, follow the [custody decision](../decisions/ownership.md) and route the affected lines to [Returns](../systems/returns.md).

## Close the pickup

Match each manifest entry to confirmed custody, a documented removal or an open trace with a named owner and next check time. Verify one stock consumption per accepted package line and one [shipment notice](../systems/notifications.md) per accepted package. Hand unresolved traces to the next shift before lifting any dispatch blocks.

[Parcel home](../index.md)
