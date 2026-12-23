# Investigate stock drift at one warehouse

Use this runbook when a picker reports an empty bin for a reserved item or [Inventory](../systems/inventory.md) shows negative availability. Suspend new allocations for the affected SKU and site. Keep existing holds until the warehouse can account for the units.

## Compare at a common cutoff

Record the SKU, unit of measure, site and last warehouse movement sequence. Ask the shift lead to pause movements for the count or log every move during it. A case of twelve scanned as one unit can look like missing stock.

Count sellable bins and staged picks separately. In this ledger, staged units remain on hand and reserved until handoff. Quarantined returns do not count as sellable. Compare physical sellable units, including staged picks, with ledger on-hand before subtracting active holds and safety stock to derive availability.

| Evidence | Correction |
| --- | --- |
| Handoff scan exists, reservation still active | Confirm package contents with [Shipping](../systems/shipping.md) and replay the missing consumption against the original movement ID. |
| Expired hold, no pick or handoff | Confirm [Orders](../systems/orders.md) has no active fulfillment claim. Release the hold through Inventory with its expected version. |
| Returned unit on shelf without inspection | Move it to quarantine and request disposition from [Returns](../systems/returns.md). |
| Physical shortage after all movements match | Obtain an independent recount and shift lead approval for a signed quantity adjustment. |

## Reopen the site allocation

Replay outstanding movements through the recorded sequence, then include any moves logged during the count. Recheck the balance and confirm each open pick still has a hold. If there are too few units for confirmed orders, keep allocation paused and ask fulfillment to source replacements.

Record the count sheet ID, adjustment reference and before/after quantities. Recheck after the next [dispatch](dispatch.md). Repeated drift at the same sequence warrants a [consumer investigation](backlog.md), not another adjustment.

[Parcel home](../index.md)
