# Parcel handbook

Follow an order from checkout to a doorstep, or trace a return back to the original payment. This fictional platform is a working example of a wiki built with pathmd.

## Start with a customer journey

Choose a path in the diagram. Select a numbered step to isolate one call, or open the diagram in its own tab to navigate with the arrow keys.

```mermaid
flowchart LR
    Shop[Storefront] submit@--> Orders[Orders]
    Orders hold@--> Stock[Inventory]
    Orders charge@--> Pay[Payments]
    Orders send@--> Shipping[Shipping]
    Shipping alert@--> Notify[Notifications]
    Shop returnItem@--> Returns[Returns]
    Returns credit@--> Pay
    Returns restock@--> Stock
```

## Buy and deliver

<!-- pathmd:flow -->
1. `submit` Accept the basket and give the shopper an order number.
2. `hold` Reserve the units before charging the customer.
3. `charge` Record the payment reference on the order.
4. `send` Hand the parcel to the warehouse for dispatch.
5. `alert` Send a tracking link after the carrier accepts the parcel.

## Return a parcel

<!-- pathmd:flow -->
1. `returnItem` Check which lines are eligible for a return.
2. `credit` Refund the inspected items against the original charge.
3. `restock` Return only sellable units to available stock.

## Explore the platform

| Service boundary | Walkthrough | Operational question |
| --- | --- | --- |
| [Orders](systems/orders.md) | [Checkout](flows/checkout.md) | [What if the shopper submits twice?](decisions/idempotency.md) |
| [Payments](systems/payments.md) | [Refunds](flows/refund.md) | [What if the provider disagrees?](operations/reconciliation.md) |
| [Inventory](systems/inventory.md) | [Reservations](flows/reservation.md) | [Why does stock drift?](operations/stock-drift.md) |
| [Shipping](systems/shipping.md) | [Tracking](flows/tracking.md) | [Can we still stop dispatch?](operations/dispatch.md) |
| [Notifications](systems/notifications.md) | [Receipts](flows/receipt.md) | [Why are messages late?](operations/backlog.md) |
| [Returns](systems/returns.md) | [Returns processing](flows/return.md) | [Who authorizes a refund?](decisions/refunds.md) |

## Read the source

Each walkthrough links to its service diagram with a normal Markdown link. The ordered steps refer to named arrows, not to their position in the diagram. Change the diagram once and rebuild to update every walkthrough that uses it.
