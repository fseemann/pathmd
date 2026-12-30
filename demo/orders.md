# Order platform

The storefront uses one API for checkout, cancellations and shipment tracking. Select a flow to follow its calls across the platform.

```mermaid
flowchart LR
    Web[Storefront] request@--> Gateway[Order API]
    Gateway route@--> Core[Orders]
    Core reserve@--> Stock[Inventory]
    Core release@--> Stock
    Core capture@--> Pay[Payments]
    Core refund@--> Pay
    Core save@--> DB[(Order store)]
    Gateway track@--> Fulfillment[Shipping]
    Fulfillment lookup@--> Carrier[Carrier API]
```

## Place order

Checkout succeeds when stock is reserved, payment is captured and the order is committed.

<!-- pathmd:flow -->
1. `request` Submit the cart with an idempotency key.
2. `route` Authenticate the shopper and forward the command.
3. `reserve` Hold the requested quantities against the order ID.
4. `capture` Charge the confirmed total once.
5. `save` Write the paid order and its payment reference.

## Cancel order

A shopper can cancel a paid order before it leaves the warehouse.

<!-- pathmd:flow -->
1. `request` Send the order ID and cancellation reason.
2. `route` Verify ownership and check the dispatch cutoff.
3. `release` Return the reserved items to available stock.
4. `refund` Reverse the original charge using its payment reference.
5. `save` Record the cancellation and refund receipt.

## Track shipment

After dispatch, the shipping service can answer tracking requests without calling Orders.

<!-- pathmd:flow -->
- `request` Open the tracking link from the order history.
- `track` Verify access and resolve the shipment reference.
- `lookup` Fetch the last scan and delivery estimate from the carrier.

## Ownership and failure handling

**Orders** owns the order lifecycle. Inventory and Payments own their own records; the order store is not a shared database. Arrows represent requests, not responses. The diagram omits warehouse dispatch and background reconciliation.

**Retries.** A payment timeout is not a decline. Orders checks the provider using the original idempotency key before retrying. On a confirmed decline it releases the stock reservation. A failed refund stays pending until reconciliation succeeds.
