# Who can change an order fact?

The order detail screen combines several records. A support agent can read “paid” there, but changing that label cannot move money. Parcel routes every correction to the service that can prove the underlying fact.

| Authority | Fact it records | Evidence for a correction |
| --- | --- | --- |
| [Orders](../systems/orders.md) | Accepted basket, price snapshot and cancellation request | Checkout revision and order history |
| [Payments](../systems/payments.md) | Authorizations, captures and refunds | Processor transaction reference |
| [Inventory](../systems/inventory.md) | Units held, released or consumed at a site | Reservation and warehouse movement IDs |
| [Shipping](../systems/shipping.md) | Package contents and custody | Pack record and carrier acceptance scan |
| [Returns](../systems/returns.md) | Return eligibility and inspection result | Return line and inspection record |
| [Notifications](../systems/notifications.md) | Delivery attempts by channel | Delivery key and provider receipt |

## When cancellation races pickup

Orders records the request and shows “Cancellation pending.” Shipping serializes the stop request against handoff for each package. A printed label alone does not prove custody. If the dock cannot account for a package, use the [dispatch checklist](../operations/dispatch.md) before promising cancellation.

For stopped packages, Inventory releases the corresponding holds and Payments resolves the unused authorization or [refund](refunds.md). For packages already in transit, Orders keeps the shipped quantities intact and offers a return. A split order can have both outcomes. Close the request only when every line has a recorded disposition.

## Repair a stale screen

Compare the source revision to the revision displayed for that service. If the source is correct, rebuild only the affected projection from its checkpoint. If the source is wrong, submit a correction with the expected revision and evidence ID. A conflict means someone else changed the record: read it again before deciding whether the correction still applies.

[Parcel home](../index.md)
