# Reserve refund amounts before contacting the processor

[Returns](../systems/returns.md) decides which units qualify. [Payments](../systems/payments.md) decides how much remains refundable on each capture. This split matters when support grants a price adjustment while a warehouse clerk approves a return.

## Allocate the credit

Use the original line allocation from [Orders](../systems/orders.md), including discounts and tax. Do not recalculate at today's price. For a partial return, use the stored per-unit shares so that rounding the last unit cannot put the total over the original charge. An uncaptured authorization calls for a release rather than a refund.

Lock the capture, check the currency and subtract both settled credits and outstanding reservations. Record the allocation and an [outbox entry](outbox.md) before releasing the lock. Enforce a unique allocation per approval and capture so that a repeated approval returns the existing result.

| Example for capture `cap_51` | USD, in cents |
| --- | ---: |
| Captured | 10000 |
| Already refunded | 2500 |
| Pending processor confirmation | 4000 |
| Available for another approval | 3500 |

A request for 4000 more must wait for review. Silently reducing it to 3500 would leave the return case incorrectly marked paid.

## Resolve the reservation

- On confirmed success, convert the reservation to a settled credit in one transaction. [Notifications](../systems/notifications.md) can now send a receipt for that allocation.
- On a definitive decline, release the reservation and reopen the approval for review. Preserve the failed attempt.
- On timeout, keep the amount reserved. Query the processor using the original reference and follow [reconciliation](../operations/reconciliation.md) if the outcome stays unknown.

A refund never puts an item back on the shelf. Inventory needs a separate inspection disposition before it can count a returned unit as sellable.

[Parcel home](../index.md)
